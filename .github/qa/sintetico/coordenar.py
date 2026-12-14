"""Ordem, reconciliação dos controles e limpeza. Não publica as observações brutas."""
from __future__ import annotations
import hashlib
import json
import os
from pathlib import Path
import signal
import sys
import time
import uuid
import lab
from lab import P as sha, TREE as tree, BUILD as build, HERE, check, digest as dig, read as obj
from motivos import conferir_motivos, houve_risco
import recibo

copia=HERE/'jornadas'
grupos=obj(copia/'escopo.json')['grupos']
ordem=[]
esperados=set()
cfg={}
def read(f):return f.read_text('utf8')
def assinatura():
    nomes=[n+'.mjs' for n in ('apoio-qa','cadastro','controle','jornadas','observadorJornadas','provas','regras','variantes')]
    fontes={n:dig(copia/n) for n in [*nomes,'escopo.json']}
    conf=[fontes,dig(HERE/'v2.json'),dig(HERE/'lab.py'),dig(HERE/'escopo.json')]
    return hashlib.sha256(json.dumps(conf,separators=(',',':')).encode()).hexdigest()

def recibos(ih:str) -> dict[str,dict]:
    ls=list((copia/'coleta').glob('*/andamento.ndjson'))
    assert len(ls)<=1
    rows={}
    if not ls:return rows
    j=ls[0]
    assert j.read_bytes().endswith(b'\n')
    for line in read(j).splitlines():
        x=json.loads(line)
        if x['estado']!='recibo':continue
        k=x['id']
        assert k not in rows and k in esperados
        assert x['nome'] in [k+'.json',k+'.interrompido.json']
        f=j.parent/x['nome']
        assert dig(f)==x['sha256']
        d=obj(f)
        ctx=d['contexto']
        assert d['id']==k and ctx['produto']==sha and ctx['arvore']==tree and ctx['build']==build and ctx['base']==ih
        assert ctx['reciboBuild']==cfg['reciboBuild'] and ctx['origem']=='http://127.0.0.1:3100'
        assert ctx['fontes']==assinatura()
        assert d['estado']in ['PASS','FAIL','INCONCLUSIVO']
        rows[k]=d
    return rows


def http(r,folder,run,ids):
    blocos=lab.BLOCOS[r['rodada']]
    ordem.extend(i for grupo in blocos.values() for i in grupos[grupo])
    esperados.update(['P01',*ordem])
    check(len(esperados)==len(ordem)+1==recibo.QUANTIDADES[r['rodada']]+1,'escopo HTTP')
    ih=dig(folder/'instancias.json')
    cfg['reciboBuild']=dig(lab.RECEIPT)
    vistos=set()
    ocorrencias={}
    fichas={}
    for nome,grupo in blocos.items():
        r['etapa']=nome
        lab.executar(folder,nome,run,ids)
        atual=recibos(ih)
        bloco=grupos[grupo]+(['P01'] if not vistos else [])
        check(set(atual)==vistos|set(bloco) and all(atual[k]==fichas[k] for k in vistos),'continuidade')
        vistos.update(bloco)
        fichas=atual
        pasta,=(copia/'coleta').glob('*/andamento.ndjson')
        for k in bloco:
            if k!='P01':
                recibo.registrar(r,ordem.index(k),atual[k]['estado'],dig(pasta.parent/(k+'.json')))
            check(not houve_risco(atual[k]) and atual[k]['estado']=='PASS','resultado')
        oc=json.loads(lab.cli('node',HERE/'ler-bloco.mjs',folder,nome))
        check(oc==dict(semAceite=[],previstos=int(nome=='bloco-09'),pendentesDeRevisao=0),'ocorrências')
        ocorrencias[nome]=oc
    check(vistos==esperados,'casos')
    if r['rodada']==20:
        motivos=conferir_motivos(fichas,ocorrencias)
        check(set(motivos)=={'S2-20.pendente.sim','S2-20.ativo.sim'} and set(motivos.values())=={'CONFIRMADO'},'motivos')
        r['controles']['motivos']=True
    r['controles'].update(ambiente=True,ocorrencias=True)

def expirou(*_):
    raise TimeoutError('prazo')

def rodar(n:int):
    import fcntl
    inicio=time.monotonic()
    r=recibo.zero(n)
    r['etapa']='subida'
    r['build']=dig(lab.RECEIPT)
    folder=HERE/('rodada-'+str(n))
    run=uuid.uuid4().hex
    ids=None
    fim=False
    lock=(lab.OPS/'trava').open('xb')
    fcntl.flock(lock,fcntl.LOCK_EX|fcntl.LOCK_NB)
    signal.signal(signal.SIGTERM,expirou)
    signal.signal(signal.SIGINT,expirou)
    signal.signal(signal.SIGALRM,expirou)
    signal.alarm(1800)
    try:
        ids=lab.abrir(folder,run)
        http(r,folder,run,ids)
        lab.identity()
        r['etapa']='fecho'
        fim=True
    finally:
        signal.alarm(240)
        try:
            lab.stop(run,ids)
            check(lab.owned(run,True)==('',{}) and len(lab.ALL)==15 and all(map(lab.available,lab.ALL)),'fim')
            r.update(limpeza=True,portas=15,instancias=0,codigo=0 if fim else 1)
        finally:
            signal.alarm(0)
            lock.close()
            r['segundos']=int(time.monotonic()-inicio)
            recibo.emitir(r,n,HERE.parent/'saida.json')
    return 0

if __name__=='__main__':sys.exit(rodar(int(sys.argv[1])))
