"""Somente os contadores e resultados fechados saem do laboratório."""
import json, os, signal, subprocess, sys, time, uuid
from pathlib import Path
import lab
import acoes
import pedidos
from lab import APP, BUILD, HERE, OPS, SUPPORT, check, digest, read, write

MODOS=('leituras','papeis','desempenho')
FASES=('inicio','subida','ambiente','entrada','massa','leituras','origem','contador','encerramento',
       'modos','papel','isolamento','revogacao','reconciliacao','ajuda','assinatura','interrupcao',
       'login','mfa','recursos','banco','equipe','parceiro','planos','controle','fecho')
ESTADOS=('PASS','FAIL','INCONCLUSIVO','NÃO EXECUTADO')

def estado(s):
    check(s in ESTADOS,'estado')
    return s

def publicar(out):
    arq=out/'resultado-qa.json'
    if not arq.exists():return {}
    x=read(arq)
    check(x['sha']==lab.P and x['fase'] in ('identidade','leituras','origem','fim'),'kit')
    d=x['csrf']
    a={'estado':estado(d['estado'])}
    for k in ['origem','controle','duplicidade']:
        if k in d:a[k]=estado(d[k])
    for k in ['http','httpControle','mesma','efeitoUnico','sobreposicao','semEfeito']:
        if k in d:
            check(type(d[k]) in (bool,int),'financeiro')
            a[k]=d[k]
    for k in ('legitimo','final'):
        if k in d:
            check(d[k].keys()==pedidos.VALORES.keys() and all(type(t) is int for t in d[k].values()),'contagens')
            a[k]=d[k]
    if 'reenvios' in d:
        check(len(d['reenvios'])==2 and all(type(t) is int and 100<=t<=599 for t in d['reenvios']),'reenvios')
        a['reenvios']=d['reenvios']
    ids=[l['id'] for l in read(HERE/'clinica/matriz-G.json')]
    linhas=[]
    for i,l in enumerate(x['linhas']):
        check(l['id']==ids[i],'ordem')
        r={'id':ids[i],'estado':estado(l['estado'])}
        for k in ['alheio','http','estavel','sessao','quadro','assinado','leituras','proprias','somaPdf','httpPdf','marcaPdf']:
            if type(l.get(k)) in (bool,int):r[k]=l[k]
        linhas.append(r)
    if x['estado']=='PASS':
        check(x['fase']=='fim' and len(linhas)==20 and all(r['estado']=='PASS' for r in linhas)
              and all(a[k]=='PASS' for k in ('estado','controle','duplicidade','origem'))
              and a['mesma'] is True and a['efeitoUnico'] is True,'completo')
    return dict(estado=estado(x['estado']),fase=x['fase'],linhas=linhas,csrf=a)

def etapa(out,modo):
    if (out/'etapa').is_file():
        nome=(out/'etapa').read_text('utf8')
        if nome in FASES:return nome
    return 'inicio'

def observar(pasta,nome,run,ids,rel):
    out=pasta/('c9' if nome=='papeis' else nome)
    out.mkdir(mode=0o700)
    if nome=='papeis':
        obs=HERE/'c9/observadorC9.mjs'
        write(HERE/'c9/escopo-c9.json',dict(produto=lab.P,build=BUILD,reciboBuild=digest(lab.RECEIPT),
              laboratorio=str(HERE),indiceLab=digest(HERE/'indice.json'),rodada=pasta.name,produtoLocal=str(APP)))
        write(pasta/'c9-inicio.json',dict(**lab.identity(),run=run,observer=digest(obs),
              instancias=digest(pasta/'instancias.json'),origem=lab.ORIGEM,tls=False,mode='c9'))
    diario=pasta/'armazenamento.ndjson'
    env=dict(QORO_LAB_DIR=str(OPS),TSX_TSCONFIG_PATH=str(APP/'tsconfig.scripts.json'))
    parte=rel['itens'][nome]=dict(ok=False,execucao=False,erroEtapa='intermediario')
    proxy=lab.processo(['node',SUPPORT/'proxy.mjs',OPS/'runtime.env'],
                      dict(**env,QORO_DIARIO=str(diario),QORO_SAIDA_PROXY=str(out)))
    try:
        for _ in range(120):
            check(proxy.poll() is None,'intermediário')
            if not lab.available(55713):break
            time.sleep(.5)
        else:raise lab.Guard('serviços')
        args=['node','--import','./scripts/security/server-only-hook.mjs','--import','tsx',HERE/(nome+'.mjs')]
        if nome=='papeis':args.append(APP)
        args.extend([OPS/'runtime.env',out])
        if nome=='papeis':args.append(obs)
        parte['erroEtapa']='execucao'
        lab.run_child(args,dict(**env,QORO_PROVA_ENTREGA='1'),proxy)
        parte['erroEtapa']='instancias'
        check(lab.owned(run)==ids,'instâncias')
        parte['erroEtapa']='build'
        check(lab.identity()['build']==BUILD,'build')
        parte.update(execucao=True,erroEtapa='encerrar-proxy')
    except TimeoutError:
        parte['erroEtapa']='prazo'
        raise
    finally:
        parte['fase']=etapa(out,nome)
        try:
            lab.encerrar_grupo(proxy)
            if parte['execucao']:parte['erroEtapa']='recibo'
        finally:
            if (out/'eventos.json').exists():parte['eventos']=read(out/'eventos.json')
            if nome=='leituras':
                parte['qa']=publicar(out)
                if (out/'efeito.json').is_file():parte['financeiro']=read(out/'efeito.json')
            elif (out/'provas.json').is_file():parte['provas']=read(out/'provas.json')
            if 'eventos' in parte:
                pedidos.avaliar(nome,parte,acoes.conferir(rel['acoes']),gravar=True)
    e=parte['eventos']
    for k in ('respostas5xx','errosDePagina','limite','cortesSemEvento','leiturasSemEvento'):
        parte['erroEtapa']=k
        check(not e[k],'ocorrências')
    parte['erroEtapa']='intermediario'
    check(not (out/'proxy-5xx.ndjson').exists(),'intermediário')
    parte['erroEtapa']='provas'
    if nome=='leituras':check(parte['qa']['estado']=='PASS','kit')
    elif nome=='telas':check(parte['provas']['afirmacoes']>=12,'telas')
    else:check(len(parte['provas']['modos'])==4 and parte['provas']['limpezaAuth'] is True,'modos')
    parte['ok']=e['pendentes']==0
    parte['erroEtapa']='nenhum' if parte['ok'] else 'transporte'

def confirmar_limpeza(run,ids,rel):
    rel.update(fecho='instancias',portaFalha=None)
    try:
        lab.stop(run,ids,rel)
        rel['fecho']='confirmar-instancias'
        lab.sem_residuos(run)
        rel.update(instancias=0,rede='ausente',fecho='confirmar-portas')
        lab.confirmar_portas(rel)
    except Exception as erro:
        if isinstance(erro,lab.Rede):classe='rede'
        elif isinstance(erro,TimeoutError):classe='prazo'
        elif rel['portaFalha'] is not None:classe='porta'
        elif isinstance(erro,(subprocess.SubprocessError,OSError)):classe='comando'
        elif rel['fecho']=='identidade':classe='identidade'
        elif rel['fecho'] in ('instancias','confirmar-instancias','residuos'):classe='instancias'
        else:classe='controle'
        rel['falhaFecho']=classe
        raise
    rel.update(portas=15,fecho='concluido',falhaFecho='nenhuma')


def executar(modo):
    check(modo in MODOS and sys.platform=='linux','trabalho')
    inicio=time.monotonic()
    def prazo(*_):raise TimeoutError()
    for sig in [signal.SIGTERM,signal.SIGINT,signal.SIGALRM]:signal.signal(sig,prazo)
    signal.alarm(1800)
    rel=dict(produto=lab.P,arvore=lab.TREE,fluxo=os.environ['GITHUB_SHA'],execucao=int(os.environ['GITHUB_RUN_ID']),
             tentativa=int(os.environ['GITHUB_RUN_ATTEMPT']),modo=modo,fontes=digest(HERE/'indice.json'),
             itens={},limpeza=False,ok=False,fase='inicio')
    pasta=HERE/('rodada-20' if modo=='papeis' else 'medicao')
    run=uuid.uuid4().hex
    ids=None
    try:
        lab.fontes()
        if modo=='desempenho':
            pasta.mkdir()
            rel['fase']='recursos'
            lab.run_child(['node','--conditions=react-server','--import','tsx',HERE/'medir.mjs',pasta,'pura','55831'],
              dict(TSX_TSCONFIG_PATH=str(APP/'tsconfig.scripts.json'),TMPDIR=str(OPS),SECURITY_PG_BIN='/usr/lib/postgresql/17/bin'))
        else:
            rel.update(build=digest(APP/'.next/BUILD_ID'),auth='2.199.0',fase='subida')
            rel['acoes']=acoes.da_rodada(HERE.parent)
            write(OPS/'acoes.json',rel['acoes'])
            ids=lab.abrir(pasta,run)
            (pasta/'clinical-pdfs.ndjson').touch(exist_ok=False)
            rel['fase']='ambiente'
            for nome in (['leituras','telas'] if modo=='leituras' else ['papeis']):
                try:
                    observar(pasta,nome,run,ids,rel)
                except lab.Guard:
                    # A parte reprovada continua com ok=False. Só prosseguir no mesmo ambiente íntegro.
                    if nome!='leituras' or nome not in rel['itens']:raise
                    check(lab.owned(run)==ids and lab.identity()['build']==BUILD
                          and all(map(lab.available,lab.RESERVED)),'continuidade')
            check(all(i['ok'] for i in rel['itens'].values()),'transporte')
        rel['fase']='fecho'
    finally:
        signal.alarm(240)
        try:
            if modo=='desempenho':
                if rel['fase']!='fecho':rel['fase']=etapa(pasta,modo)
                for nome in ['resultado','tempos','tetos']:
                    arquivo=pasta/('pura-'+nome+'.json')
                    if arquivo.is_file():
                        rel['itens']=read(arquivo)
                        if nome!='tetos':
                            check(rel['itens']['frozenHash']==digest(pasta/'pura-tetos.json'),'selo')
                            for k,val in read(pasta/'pura-tetos.json').items():
                                check(val==rel['itens'][k],'referência')
                        break
                check(lab.available(55831) and not list(OPS.glob('qoro-scratch-schema-*')),'limpeza')
            else:
                confirmar_limpeza(run,ids,rel)
            rel['limpeza']=True
            rel['ok']=rel['fase']=='fecho'
        finally:
            signal.alarm(0)
            rel['segundos']=int(time.monotonic()-inicio)
            write(HERE.parent/'saida.json',rel)

if __name__=='__main__':executar(sys.argv[1])
