"""Uma rodada por executor Linux com serviços e dados descartáveis."""
from __future__ import annotations
import datetime as dt
import hashlib
import json
import os
from pathlib import Path
import re
import shutil
import signal
import socket
import subprocess
import sys
import tempfile
import time
import uuid

HERE=Path(__file__).resolve().parent
APP=HERE.parent/'produto'
OPS=HERE.parent/'privado'
RECEIPT=HERE.parent/'build.json'
SUPPORT=HERE/'apoio'
BASH=Path('/bin/bash')
P='18af7e4ee8c1a8f44f0a09ffb9e4745c6b222d61'
TREE='4de2fbbb1a4d5c92ecd008f808628555ae4938cc'
BUILD=os.environ.get('QA_BUILD_ID','')
ENV={k:v for k,v in os.environ.items() if k in (
    'PATH','HOME','TMPDIR','PLAYWRIGHT_BROWSERS_PATH','QA_BUILD_ID','LANG','LC_ALL')}
ENV.update(QA_TEMP=str(OPS),NEXT_TELEMETRY_DISABLED='1',NEXT_PUBLIC_SENTRY_DSN='',
           TSX_DISABLE_CACHE='1',NO_COLOR='1',TZ='UTC')
ARMAZENAMENTO='substituto local, sem acesso a serviço externo'
NET='qa-isolado'
LABEL='qa.sintetico'
ORIGEM='http://127.0.0.1:3100'
BLOCOS={19:{'bloco-09':'limpeza'},
        20:{'bloco-12':'livres','bloco-14':'ligada','bloco-15':'vinculos'}}
PORTS = {'qoro-c9-db':{'5432/tcp':55711},'qoro-c9-auth':{'9999/tcp':55712},
         'qoro-c9-pooler':{'6543/tcp':55714,'4000/tcp':55715}}
RESERVED = (*range(3100,3107),55713,55716,55717,55718)
ALL = (*RESERVED,55711,55712,55714,55715)
IMAGES = ('postgres:17.6-bookworm','supabase/gotrue:v2.199.0','public.ecr.aws/supabase/supavisor:2.7.4')
START_FREE = 5 * 1024**3
STOP_FREE = 5 * 1024**3

class Guard(Exception):
    """Mensagem fixa e sem conteúdo de credenciais."""

class Rede(Guard):
    pass

def sem_residuos(run):
    rede,ids=owned(run,True)
    check(ids=={},'instâncias')
    if rede!='':raise Rede('rede')

def check(ok: bool, reason: str) -> None:
    if not ok:
        raise Guard(reason)

def now() -> str:
    return dt.datetime.now().astimezone().isoformat(timespec='seconds')

def digest(path: Path) -> str:
    return hashlib.sha256(path.read_bytes()).hexdigest()

def read(path: Path):
    return json.loads(path.read_text('utf-8-sig'))

def write(path: Path, data: dict) -> None:
    with path.open('x', encoding='utf8') as out:
        json.dump(data, out, indent=2, ensure_ascii=False)

def cli(*args: str) -> str:
    return subprocess.check_output(args, cwd=APP, env=ENV, stderr=subprocess.PIPE,
        stdin=subprocess.DEVNULL, timeout=60, encoding='utf8').strip()

def free() -> int:
    return shutil.disk_usage(APP).free


def available(port:int)->bool:
    with socket.socket() as sock:
        sock.setsockopt(socket.SOL_SOCKET,socket.SO_REUSEADDR,1)
        try:
            sock.bind(('127.0.0.1',port))
            sock.listen()
        except OSError:
            return False
    return True

def fontes():
    prefixo=read(HERE/'indice.json')
    for n,h in prefixo.items():
        f=HERE/n
        check(f.resolve()==f and f.is_relative_to(HERE) and f.is_file() and digest(f)==h,'fontes')
    return prefixo

def identity()->dict:
    check(__debug__ and sys.platform=='linux' and APP.resolve()==APP,'plataforma')
    check(cli('git','rev-parse','HEAD')==P and cli('git','rev-parse','HEAD^{tree}')==TREE,'versão')
    check(not cli('git','status','--porcelain') and all(x.name=='.env.example' for x in APP.glob('.env*')),'árvore')
    rec=read(RECEIPT)
    check(rec['headBefore']==rec['headAfter']==P and rec['tree']==TREE and rec['exit']==0,'build')
    check(bool(re.fullmatch('[a-zA-Z0-9_-]{1,128}',BUILD)) and (APP/'.next/BUILD_ID').read_text().strip()==BUILD,'id')
    check(set(rec['artifacts'])==set(read(HERE/'plano.json')['artefatos']) and len(rec['artifacts'])==8,'artefatos')
    for n,h in rec['artifacts'].items():
        f=APP/'.next'/n
        check(f.resolve()==f and f.is_relative_to(APP/'.next') and digest(f)==h,'artefato')
    check(free()>STOP_FREE and cli('node','--version').startswith('v22.'),'recursos')
    check(sorted(f.name[:4] for f in (APP/'drizzle/migrations').glob('*.sql'))==[f'{i:04}' for i in range(181)],'versões')
    check(cli('docker','context','inspect','--format','{{.Endpoints.docker.Host}}')=='unix:///var/run/docker.sock','daemon')
    check(all((OPS/n).is_file() and (OPS/n).stat().st_size for n in ('runtime.env','tls.key','tls.crt')),'temporários')
    fontes()
    return dict(sha=P,tree=TREE,build=BUILD,receipt=digest(RECEIPT),artifacts=8)

def check_bindings(name: str, bindings: dict) -> None:
    active={k:v for k,v in bindings.items() if v}
    expected={k:[dict(HostIp='127.0.0.1',HostPort=str(v))] for k,v in PORTS[name].items()}
    check(active==expected,'porta ou endereço divergente')

def owned(run: str, partial: bool=False) -> tuple[str,dict]:
    check(bool(re.fullmatch('[a-f0-9]{32}',run)),'rodada inválida')
    label='label='+LABEL+'='+run
    nets=cli('docker','network','ls','--no-trunc','--filter',label,'--format','{{.ID}} {{.Name}}').splitlines()
    ids={}
    for entry in cli('docker','ps','-a','--no-trunc','--filter',label,'--format','{{.ID}} {{.Names}}').splitlines():
        cid,name=entry.split()
        check(bool(re.fullmatch('[a-f0-9]{64}',cid)) and name in PORTS and name not in ids,'contêiner inesperado')
        ids[name]=cid
    if not nets and partial:
        check(ids=={},'instâncias sem rede')
        return '',{}
    if len(nets)!=1 or not re.fullmatch('[a-f0-9]{64} '+NET,nets[0]):raise Rede('rede')
    network=nets[0].split()[0]
    members=json.loads(cli('docker','network','inspect','-f','{{json .Containers}}',network)) or {}
    ativos=set(ids.values())
    if partial and 'qoro-c9-pooler' in ids:
        pool=ids['qoro-c9-pooler']
        if cli('docker','inspect','-f','{{.State.Running}}',pool)=='false':
            ativos.remove(pool)
    check(set(members)==ativos,'membros da rede divergentes')
    if not partial:
        check(ids.keys()==PORTS.keys(),'conjunto incompleto')
        for name,cid in ids.items():
            fields=cli('docker','inspect','-f','{{.State.Running}} {{json .NetworkSettings.Ports}}',cid)
            ok,bindings=fields.split(' ',1)
            check(ok=='true','instância parada')
            check_bindings(name,json.loads(bindings))
    return network,ids

def stop(run: str, expected: tuple[str,dict] | None, recibo=None) -> None:
    def ponto(k):
        if recibo is not None:recibo['fecho']=k
    ponto('instancias')
    network,ids=owned(run,True)
    ponto('identidade')
    check(expected is None or expected==(network,ids),'identidade de encerramento divergente')
    for name in reversed(PORTS):
        if name in ids:
            ponto({'qoro-c9-pooler':'pooler','qoro-c9-db':'banco','qoro-c9-auth':'auth'}[name])
            cli('docker','stop','--time','20',ids[name])
            if name=='qoro-c9-pooler':
                ponto('remocao')
                cli('docker','rm',ids[name])
    if network:
        ponto('rede')
        cli('docker','network','rm',network)
    ponto('residuos')
    sem_residuos(run)
    ponto('portas')
    confirmar_portas(recibo)


def confirmar_portas(recibo):
    check(len(ALL)==len(set(ALL))==15,'conjunto de portas')
    registrar=recibo is not None and 'portaFalha' in recibo
    for porta in ALL:
        # Repetir a sondagem pode perder uma ocupação transitória.
        if registrar:recibo['portaFalha']=porta
        check(available(porta),'portas')
        if registrar:recibo['portaFalha']=None


def encerrar_grupo(child):
    try:
        os.killpg(child.pid,signal.SIGTERM)
    except ProcessLookupError:
        child.wait(timeout=4)
        return
    try:
        child.wait(timeout=8)
    except subprocess.TimeoutExpired:
        os.killpg(child.pid,signal.SIGKILL)
        child.wait(timeout=4)
    for _ in range(50):
        try:os.killpg(child.pid,0)
        except ProcessLookupError:return
        time.sleep(.1)
    try:os.killpg(child.pid,signal.SIGKILL)
    except ProcessLookupError:return
    raise Guard('grupo não encerrou no prazo')

def processo(args,extra):
    return subprocess.Popen(args,cwd=APP,env={**ENV,**extra},stdin=subprocess.DEVNULL,
        stdout=subprocess.DEVNULL,stderr=subprocess.DEVNULL,start_new_session=True)

def run_child(args,extra,proxy=None):
    child=processo(args,extra)
    try:
        while child.poll() is None:
            check(free()>STOP_FREE,'disco')
            check(proxy is None or proxy.poll() is None,'intermediário')
            time.sleep(.4)
        check(child.returncode==0,'saída')
    finally:
        encerrar_grupo(child)

def preflight():
    identity()
    check(all(map(available,ALL)),'portas')
    check(NET not in cli('docker','network','ls','--format','{{.Name}}').splitlines(),'rede')
    check(not set(PORTS).intersection(cli('docker','ps','-a','--format','{{.Names}}').splitlines()),'nomes')
    for i in IMAGES:cli('docker','image','inspect','--format','{{.Id}}',i)

def abrir(folder:Path,run:str):
    preflight()
    folder.mkdir()
    (folder/'armazenamento.ndjson').touch(exist_ok=False)
    write(folder/'inicio.json',dict(**identity(),run=run))
    run_child([BASH,SUPPORT/'iniciar.sh','up',APP],dict(QORO_RUN=run,QORO_OPS=str(OPS)))
    net,ids=owned(run)
    bridge=cli('docker','network','inspect','-f',
        '{{.Driver}} {{.EnableIPv6}} {{index .Options "com.docker.network.bridge.name"}} {{index .Options "com.docker.network.bridge.enable_ip_masquerade"}}',net)
    check(bridge=='bridge false qa-sintetico false','rede')
    # Mesmo cliente TCP para o controle local e o destino reservado para documentação.
    cli('docker','exec',ids['qoro-c9-db'],'timeout','4','bash','-ec',
        'exec 3<>/dev/tcp/qoro-c9-auth/9999; if exec 4<>/dev/tcp/192.0.2.1/443; then exit 1; fi')
    (OPS/'subida').write_text('pronto\n',encoding='ascii')
    write(folder/'instancias.json',ids)
    write(folder/'rede.json',dict(network=net,instances=digest(folder/'instancias.json'),ready=now()))
    return net,ids

def configurar(folder:Path,bloco:str):
    comum=dict(laboratorio=str(HERE),produtoLocal=str(APP),rodada=folder.name,build=BUILD,
               reciboBuild=digest(RECEIPT),lancador=digest(HERE/'lab.py'),versao=digest(HERE/'v2.json'),
               escopoHttp=digest(HERE/'escopo.json'),contrato=digest(HERE/'plano.json'))
    grupo=BLOCOS[int(folder.name[-2:])][bloco]
    op=HERE/'jornadas/liberacao.json'
    check(not op.is_symlink(),'parâmetros')
    op.write_text(json.dumps(dict(**comum,blocos=[grupo])),encoding='utf8')
    return 'combinada-http',HERE/'jornadas/observadorJornadas.mjs'

def executar(folder,bloco,run,expected):
    check(bloco in BLOCOS[int(folder.name[-2:])],'seleção')
    check(owned(run)==expected and all(map(available,RESERVED)),'instâncias')
    check(not (folder/'fim.json').exists(),'fim')
    with tempfile.TemporaryDirectory(dir=OPS) as privado:
        etapa(folder,bloco,run,expected,privado)
    check(not Path(privado).exists(),'limpeza')

def etapa(folder,bloco,run,expected,privado):
    linked=read(folder/'rede.json')
    check(linked['instances']==digest(folder/'instancias.json') and read(folder/'instancias.json')==expected[1],'instâncias')
    mode,obs=configurar(folder,bloco)
    evidence=identity()
    contrato=read(HERE/'escopo.json')
    check(contrato['origem']==ORIGEM and contrato['tls'] is False,'origem')
    out=folder/bloco
    dado=dict(**evidence,**contrato,mode=mode,instancias=linked['instances'],run=run,observer=digest(obs))
    diario=folder/'armazenamento.ndjson'
    comum=folder/'combinada'
    grupos=BLOCOS[int(folder.name[-2:])]
    if bloco==next(iter(grupos)):
        comum.mkdir()
        write(folder/'combinada-inicio.json',dado)
    check(read(folder/'combinada-inicio.json')==dado,'continuidade')
    out.mkdir()
    write(folder/(bloco+'-inicio.json'),dict(**dado,bloco=bloco,selecionado=grupos[bloco]))
    args=['node',SUPPORT/'combinada.mjs',APP,OPS/'runtime.env',out,obs]
    if bloco in ('bloco-12','bloco-14'):args[1:1]=['--import','tsx']
    local=dict(QORO_LAB_DIR=privado,QORO_RAIZ_COLETA=str(comum),QORO_R20='1')
    vars_proxy=dict(QORO_LAB_DIR=privado,QORO_DIARIO=str(diario),QORO_SAIDA_PROXY=str(out))
    proxy=processo(['node',SUPPORT/'proxy.mjs',OPS/'runtime.env'],vars_proxy)
    result='INCONCLUSIVO'
    try:
        for _ in range(120):
            check(proxy.poll() is None,'intermediário')
            if not available(55713):break
            time.sleep(.5)
        else:raise Guard('tempo do intermediário')
        run_child(args,local,proxy)
        check(owned(run)==expected and identity()['build']==BUILD,'fim divergente')
        result='PROCESSO ENCERRADO COM SAÍDA 0. ACEITE RESERVADO À QA'
    finally:
        encerrar_grupo(proxy)
        closed=all(map(available,RESERVED))
        anexos={n:digest(out/n) for n in ('ocorrencias.ndjson','convite-http.ndjson','proxy-5xx.ndjson')
                if (out/n).is_file() and not (out/n).is_symlink()}
        write(folder/(bloco+'-fim.json'),dict(**contrato,end=now(),status=result,closed=closed,instancias=linked['instances'],
              run=run,armazenamento=ARMAZENAMENTO,diarioSha256=digest(diario),anexos=anexos))
        check(closed,'portas de jornada ainda abertas')
