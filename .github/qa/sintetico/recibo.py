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
QUANTIDADES={19:6}
CONTROLES={19:('ambiente','ocorrencias'),20:('ambiente','motivos','ocorrencias')}
CLASSES_JS=('Error', 'SyntaxError', 'TypeError', 'EvalError', 'ReferenceError', 'RangeError', 'URIError', 'AggregateError', 'AbortError', 'TimeoutError', 'DOMException', 'SecurityError', 'NetworkError')
SEGMENTOS=set('api signup draft checkout password pilot plan recovery runtime-fingerprint sessions verificacao parceiro convite login mfa cadastro continuar auth v1 user verify token otp admin users resend magiclink factors challenge logout recover dashboard reset-password confirm _next static chunks css media storage object clinical-pdfs tiss-files authenticated documentos prescricoes arquivo pdf configuracoes clinicas equipe sessoes seguranca conta financeiro prontuarios convenios atendimento pagamentos pacientes agenda relatorios feedback assinaturas planos contrato onboarding validar status iniciar reenviar cancelar outra :item'.split())|{''}
def numero(s):
    check(type(s) is str and re.fullmatch('[1-9][0-9]{0,19}',s),'número')
    return int(s)

FECHOS=('nao-iniciado','instancias','identidade','pooler','remocao','auth','banco','rede',
        'residuos','portas','confirmar-instancias','confirmar-portas','concluido')
def medido():
    return dict(pedidos=[],auxiliar=0,pendentes=0,respostas5xx=0,errosDePagina=0,detalhes=[])

def zero(n:int)->dict:
    return dict(versao=4,fecho='nao-iniciado',rodada=n,produto=P,arvore=TREE,fluxo=os.environ['GITHUB_SHA'],
                execucao=numero(os.environ['GITHUB_RUN_ID']),tentativa=numero(os.environ['GITHUB_RUN_ATTEMPT']),
                fontes=digest(HERE/'indice.json'),build=None,ambiente=['24.04',22,17],etapa='preparo',codigo=1,
                segundos=0,limpeza=False,portas=0,instancias=None,
                casos=[dict(ordem=k+4,estado=ESTADOS[-1],verificacoes=ESTADOS[-1],soma=None,transporte=None,passo='nao-iniciado',classe='ausente',motivo='ausente') for k in range(QUANTIDADES[n])],
                controles=dict.fromkeys(CONTROLES[n],False))

def registrar(r:dict,pos:int,estado:str,soma:str,detalhes):
    check(0<=pos<len(r['casos']) and estado in ESTADOS,'caso')
    item=r['casos'][pos]
    check(item['soma'] is None and item['ordem']==pos+4,'repetido')
    passo,classe,motivo=detalhes
    item.update(estado=estado,verificacoes=estado,soma=soma,passo=passo,classe=classe,motivo=motivo)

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
    check(r['fecho'] in FECHOS and r['limpeza']==(r['fecho']=='concluido'),'fecho')
    ctrl=r['controles']
    check(type(ctrl) is dict and set(ctrl)==set(CONTROLES[n]) and all(type(x) is bool for x in ctrl.values()),'controle')
    check(type(r['casos']) is list and len(r['casos'])==QUANTIDADES[n],'total')
    def soma(s):
        return type(s) is str and bool(re.fullmatch('[a-f0-9]{64}',s))
    check(r['build'] is None or soma(r['build']),'build')
    for i,item in enumerate(r['casos'],4):
        check(type(item) is dict and set(item)=={'ordem','estado','verificacoes','soma','passo','classe','motivo','transporte'} and type(item['ordem']) is int
              and item['ordem']==i and item['estado'] in ESTADOS,'ordem')
        c=item['transporte']
        if c is None:
            check(item['estado']!='PASS' and not ctrl['ocorrencias'],'transporte não medido')
            c=medido()
        check(type(c) is dict and set(c)==set(medido())
              and all(type(c[k]) is int and 0<=c[k]<100000 for k in c if k not in ('detalhes','pedidos')),'contagens')
        check(item['verificacoes']==item['estado'] or
              (item['verificacoes']=='PASS' and item['estado']=='INCONCLUSIVO'),'verificações')
        check(type(c['pedidos']) is list and len(c['pedidos'])==c['pendentes']+c['auxiliar'],'pedidos')
        for d in c['pedidos']:
            check(type(d) is dict and set(d)=={'falha','metodo','caminho','cabecalho','saindo','dispensado'}
                  and d['falha'] in ('abortado','conexao','tempo','outra') and type(d['saindo']) is bool
                  and d['metodo'] in ('GET','POST','PUT','PATCH','DELETE','OPTIONS','HEAD','OUTRO'),'pedido')
            rota=d['caminho'].split('/')
            check(rota[0]=='' and 2<=len(rota)<=12 and set(rota)<=SEGMENTOS,'rota')
            h=d['cabecalho']
            check(h is None or (type(h) is int and 100<=h<=599),'cabeçalho')
            check(type(d['dispensado']) is bool and (not d['dispensado'] or
                  (d['falha']=='abortado' and d['metodo']=='GET' and d['saindo'] and
                   (h is None or 200<=h<400))),'dispensa')
        check(sum(d['dispensado'] for d in c['pedidos'])==c['auxiliar'],'auxiliares')
        check(type(c['detalhes']) is list,'detalhes')
        totais={'errosDePagina':0,'respostas5xx':0}
        for d in c['detalhes']:
            check(type(d) is dict and set(d)=={'classe','status','caminho','total'}
                  and type(d['total']) is int and d['total']>0,'detalhe')
            rota=d['caminho'].split('/')
            check(rota[0]=='' and 2<=len(rota)<=12 and set(rota)<=SEGMENTOS,'rota')
            if d['status'] is None:
                check(d['classe'] in CLASSES_JS,'erro')
                totais['errosDePagina']+=d['total']
            else:
                check(type(d['status']) is int and 500<=d['status']<=599 and d['classe'] is None,'servidor')
                totais['respostas5xx']+=d['total']
        check(all(c[k]==v for k,v in totais.items()),'total')
        check(item['estado']!='PASS' or not (c['pendentes'] or c['detalhes']),'pendentes')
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
    for item in r['casos']:
        if item['transporte'] is None and item['estado']=='PASS':
            item.update(estado='INCONCLUSIVO',passo='transporte',classe='interrompido',motivo='prova-interrompida')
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
