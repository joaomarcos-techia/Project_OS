"""Somente ordinais, classificações fechadas e somas atravessam o limite do trabalho."""
from __future__ import annotations
import hashlib
import json
import os
from pathlib import Path
import re
import sys
from motivos import PASSOS, CLASSES, MOTIVOS
from lab import P, TREE, check, digest, HERE

ESTADOS=('PASS','FAIL','INCONCLUSIVO','NÃO EXECUTADO')
ETAPAS=('preparo','build','subida','bloco-05','bloco-09','bloco-12','bloco-14','bloco-15','fecho')
QUANTIDADES={19:9,20:8}
CONTROLES={19:('ambiente','ocorrencias'),20:('ambiente','motivos','ocorrencias')}
def numero(s):
    check(type(s) is str and re.fullmatch('[1-9][0-9]{0,19}',s),'número')
    return int(s)

def zero(n:int)->dict:
    return dict(versao=2,rodada=n,produto=P,arvore=TREE,fluxo=os.environ['GITHUB_SHA'],
                execucao=numero(os.environ['GITHUB_RUN_ID']),tentativa=numero(os.environ['GITHUB_RUN_ATTEMPT']),
                fontes=digest(HERE/'indice.json'),build=None,ambiente=['24.04',22,17],etapa='preparo',codigo=1,
                segundos=0,limpeza=False,portas=0,instancias=None,
                casos=[dict(ordem=k+1,estado=ESTADOS[-1],soma=None,passo='nao-iniciado',classe='ausente',motivo='ausente') for k in range(QUANTIDADES[n])],
                controles=dict.fromkeys(CONTROLES[n],False))

def registrar(r:dict,pos:int,estado:str,soma:str,detalhes):
    check(0<=pos<len(r['casos']) and estado in ESTADOS,'caso')
    item=r['casos'][pos]
    check(item['soma'] is None and item['ordem']==pos+1,'repetido')
    passo,classe,motivo=detalhes
    item.update(estado=estado,soma=soma,passo=passo,classe=classe,motivo=motivo)

def conferir(r:dict,n:int)->bool:
    padrao=zero(n)
    check(type(r) is dict and set(r)==set(padrao),'campos')
    for chave in ('versao','rodada','produto','arvore','fluxo','execucao','tentativa','fontes','ambiente'):
        check(json.dumps(r[chave])==json.dumps(padrao[chave]),'identidade')
    check(re.fullmatch('[a-f0-9]{40}',r['fluxo']) and r['etapa'] in ETAPAS,'fluxo')
    for k,limite in [('codigo',255),('segundos',7200),('portas',15)]:
        check(type(r[k]) is int and 0<=r[k]<=limite,'contagem')
    check(type(r['limpeza']) is bool and (r['instancias'] is None or
          (type(r['instancias']) is int and 0<=r['instancias']<=3)),'limpeza')
    check(r['limpeza']==(r['portas']==15 and r['instancias']==0),'recursos')
    ctrl=r['controles']
    check(type(ctrl) is dict and set(ctrl)==set(CONTROLES[n]) and all(type(x) is bool for x in ctrl.values()),'controle')
    check(type(r['casos']) is list and len(r['casos'])==QUANTIDADES[n],'total')
    def soma(s):
        return type(s) is str and bool(re.fullmatch('[a-f0-9]{64}',s))
    check(r['build'] is None or soma(r['build']),'build')
    for i,item in enumerate(r['casos'],1):
        check(type(item) is dict and set(item)=={'ordem','estado','soma','passo','classe','motivo'} and type(item['ordem']) is int
              and item['ordem']==i and item['estado'] in ESTADOS,'ordem')
        pendente=item['estado']==ESTADOS[-1]
        check(item['soma'] is None if pendente else soma(item['soma']),'soma')
        check(item['passo'] in PASSOS and item['classe'] in CLASSES and item['motivo'] in MOTIVOS,'classe')
        for k in ('passo','classe','motivo'):
            check((item[k]=='concluido')==(item['estado']=='PASS') and (item[k] in ('nao-iniciado','ausente'))==pendente,'causa')
    ok=(r['etapa']=='fecho' and soma(r['build']) and r['limpeza'] and all(ctrl.values())
        and all(c['estado']=='PASS' for c in r['casos']))
    check(r['codigo']!=0 or ok,'aceite')
    return ok and r['codigo']==0

def emitir(r:dict,n:int,path:Path):
    ok=conferir(r,n)
    with path.open('xb') as f:
        f.write(json.dumps(r,sort_keys=True,ensure_ascii=True,separators=(',',':')).encode()+b'\n')
    return ok

def verificar(path:Path,n:int):
    check(path.is_file() and path.resolve()==path and path.stat().st_size<32768,'arquivo')
    data=path.read_bytes()
    obj=json.loads(data)
    check(data==json.dumps(obj,sort_keys=True,ensure_ascii=True,separators=(',',':')).encode()+b'\n','representação')
    return conferir(obj,n)
