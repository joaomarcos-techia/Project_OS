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
from motivos import conferir_motivos, houve_risco, classificar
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
        assert x['nome']==f.name and f.resolve()==f and not f.is_symlink()
        rows[k]={**d,'_soma':x['sha256']}
    return rows


def http(r,folder,run,ids):
    blocos=lab.BLOCOS[r['rodada']]
    ordem.extend(i for grupo in blocos.values() for i in grupos[grupo])
    esperados.update(['P01',*ordem])
    check(len(esperados)==len(ordem)+1==recibo.QUANTIDADES[r['rodada']]+1,'escopo HTTP')
    ih=dig(folder/'instancias.json')
    cfg['reciboBuild']=dig(lab.RECEIPT)
    fichas={}
    ocorrencias={}
    for nome,grupo in blocos.items():
        r['etapa']=nome
        bloco=grupos[grupo]+(['P01'] if not fichas else [])
        try:
            lab.executar(folder,nome,run,ids)
        finally:
            # Inclusive se o processo saiu em erro, reter as fichas íntegras disponíveis.
            atual=recibos(ih)
            check(set(fichas)<=set(atual)<=set(fichas)|set(bloco)
                  and all(atual[k]==v for k,v in fichas.items()),'continuidade')
            for k in bloco:
                if k in atual and k!='P01':
                    d=atual[k]
                    recibo.registrar(r,ordem.index(k),d['estado'],d['_soma'],classificar(d))
                    teste=d.get('medidas',{}).get('verificacoes')
                    if d['estado']=='INCONCLUSIVO' and teste is True:
                        r['casos'][ordem.index(k)]['verificacoes']='PASS'
            fichas=atual
        check(set(bloco)<=set(atual) and atual['P01']['estado']=='PASS','pré-condição')
        check(not any(houve_risco(atual[k]) or atual[k].get('limpeza') is False for k in bloco),'segurança')
        oc=json.loads(lab.cli('node',HERE/'ler-bloco.mjs',folder,nome))
        incidentes=oc.pop('incidentes')
        for k,contagem in oc.pop('transporte').items():
            check(k in bloco and k!='P01','ordem')
            r['casos'][ordem.index(k)]['transporte']=contagem
        check(set(incidentes)<=set(bloco),'caso de outro bloco')
        for k in bloco:
            if k!='P01' and r['casos'][ordem.index(k)]['transporte'] is None:
                r['casos'][ordem.index(k)]['transporte']=recibo.medido()
        for k,tipos in incidentes.items():
            if k=='P01':raise lab.Guard('pré-condição')
            d=atual[k]
            if d['estado']!='FAIL':
                item=r['casos'][ordem.index(k)]
                passo,classe,motivo=classificar(d,tipos)
                item.update(estado='INCONCLUSIVO',passo=passo,classe=classe,motivo=motivo)
        ocorrencias[nome]=oc
        check(lab.owned(run)==ids and lab.identity()['build']==build,'identidade')
    check(set(fichas)==esperados,'casos')
    r['controles']['ambiente']=True
    r['controles']['ocorrencias']=all(oc==dict(semAceite=[],previstos=int(nome=='bloco-09'),pendentesDeRevisao=0)
                                      for nome,oc in ocorrencias.items())
    if r['rodada']==20:
        motivos=conferir_motivos(fichas,ocorrencias)
        r['controles']['motivos']=set(motivos)=={'S2-20.pendente.sim','S2-20.ativo.sim'} and set(motivos.values())=={'CONFIRMADO'}
    check(all(r['controles'].values()) and all(d['estado']=='PASS' for d in r['casos']),'resultado')

def expirou(*_):
    raise TimeoutError('prazo')

def rodar(n:int):
    check(n==19,'rodada')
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
            lab.stop(run,ids,r)
            r['fecho']='confirmar-instancias'
            check(lab.owned(run,True)==('',{}),'instâncias')
            r['fecho']='confirmar-portas'
            check(len(lab.ALL)==15 and all(map(lab.available,lab.ALL)),'portas')
            r['fecho']='concluido'
            r.update(limpeza=True,portas=15,instancias=0,codigo=0 if fim else 1)
        finally:
            signal.alarm(0)
            lock.close()
            r['segundos']=int(time.monotonic()-inicio)
            recibo.emitir(r,n,HERE.parent/'saida.json')
    return 0

if __name__=='__main__':sys.exit(rodar(int(sys.argv[1])))
