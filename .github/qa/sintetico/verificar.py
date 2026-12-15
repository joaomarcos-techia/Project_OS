"""Validação local da revisão e dos comprovantes públicos, sem acesso a serviços."""
from __future__ import annotations
import json
import os
from pathlib import Path
import re
import subprocess
import sys
from lab import HERE,P,TREE,check,read,fontes,digest

def git(*args):
    return subprocess.check_output(['git',*args],text=True,stderr=subprocess.DEVNULL,timeout=30).strip()

def identidade():
    plano=read(HERE/'plano.json')
    q=os.environ['GITHUB_SHA']
    check(__debug__ and os.environ['GITHUB_EVENT_NAME']=='push' and os.environ['GITHUB_REPOSITORY']=='joaomarcos-techia/Project_OS'
          and os.environ['GITHUB_REF']=='refs/heads/'+plano['ramo'] and re.fullmatch('[a-f0-9]{40}',q),'origem')
    check(git('rev-parse','HEAD')==q and git('rev-list','--parents','-1','HEAD').split()==[q,P],'pai')
    check(git('rev-parse',P+'^{tree}')==TREE and not git('status','--porcelain'),'produto')
    check(plano['produto']==P and plano['arvore']==TREE and plano['ramo']=='qoro-qa/e0-03-07-18af7e4e-i','plano')
    fontes_qa=fontes()
    prefixo='.github/qa/sintetico/'
    esperados={prefixo+n for n in fontes_qa}|{prefixo+'indice.json','.github/workflows/qa-lab.yml','vercel.json'}
    mudados=git('diff','--no-renames','--name-only',P,q).splitlines()
    check(len(mudados)==len(esperados) and set(mudados)==esperados,'arquivos')
    for f in mudados:
        check(Path(f).is_file() and not Path(f).is_symlink() and git('ls-files','-s','--',f).startswith('100644 '),'tipo')
    check(read(Path('vercel.json'))['git']['deploymentEnabled']=={'qoro-qa/**':False},'publicação')
    check(git('hash-object','vercel.json')==BLOQUEIO,'configuração')
    check(os.environ.get('NEXT_PUBLIC_SENTRY_DSN')=='' and 'SENTRY_AUTH_TOKEN' not in os.environ,'telemetria')

BLOQUEIO='bccc82878d18c15c2965718ebf9167390b570a1b'
# Saídas parciais usam os mesmos campos e tipos dos casos concluídos.
import math
import lab
import acoes
import pedidos
from lab import Guard
from coordenar import MODOS, FASES, ESTADOS

def publico(v,modelo):
    if isinstance(modelo,dict):
        check(type(v) is dict and v.keys()<=modelo.keys(),'campos')
        for nome,d in v.items():publico(d,modelo[nome])
    elif isinstance(modelo,list):
        check(type(v) is list,'lista')
        for d in v:publico(d,modelo[0])
    elif isinstance(modelo,tuple):
        check(v in modelo,'opção')
    elif modelo is int or modelo is bool:
        check(type(v) is modelo,'tipo')
    elif modelo is float:
        check(type(v) in (float,int) and math.isfinite(v),'medida')
    elif isinstance(modelo,str):
        check(type(v) is str and re.fullmatch(modelo,v,re.ASCII),'formato')
    else:
        check(modelo(v),'campo')

ids=[r['id'] for r in read(HERE/'clinica/matriz-G.json')]
sha256='[a-f0-9]{64}'
sha1='[a-f0-9]{40}'
hora=r'20\d\d-\d\d-\d\dT\d\d:\d\d:\d\d[.]\d{3}Z'
def http(v):
    return v is None or (type(v) is int and 0<=v<=599)

def contagem(v):
    return type(v) is int and 0<=v<=1_000_000

def porta(v):
    return v is None or (type(v) is int and v in lab.ALL)

def status(v):
    return v is None or (type(v) is int and 100<=v<=599)

# A mesma lista fechada de observacoes.mjs. Nenhuma URL nem segmento livre.
segmentos=set(('api signup draft checkout password pilot plan recovery runtime-fingerprint sessions verificacao '
    'parceiro convite login mfa cadastro continuar auth v1 user verify token otp admin users resend magiclink '
    'factors challenge logout recover dashboard reset-password confirm _next static chunks css media storage object '
    'clinical-pdfs tiss-files authenticated documentos prescricoes arquivo pdf configuracoes clinicas equipe '
    'sessoes seguranca conta financeiro prontuarios convenios atendimento pagamentos pacientes agenda relatorios '
    'feedback assinaturas planos contrato onboarding validar status iniciar reenviar cancelar :item').split())

def caminho(v):
    if type(v) is not str or not v.startswith('/') or '//' in v:return False
    partes=v.split('/')[1:]
    return v=='/outra' or (len(partes)<=11 and all(s in segmentos or (not s and i==len(partes)-1)
                                                   for i,s in enumerate(partes)))

recusas=('cancelada','paralela','erro','ambigua')
vinculos=('ausente','repetido','divergente','unico','sem-leitor')
motivos=('auxiliar-saida','falha','status','servidor','sem-leitura','vazia','efeito-unico',
         'sem-efeito','get-completo','fora-escopo','post-E','post-S','post-pendente',*recusas,*vinculos[:3])
fechos=('instancias','identidade','pooler','remocao','auth','banco','rede','residuos','portas',
        'confirmar-instancias','confirmar-portas','concluido')
marcas={'leituras':'leituras','telas':'mfa','papeis':'encerramento'}
transporte=dict(metodo=('GET','POST','DELETE','OPTIONS','HEAD','PUT','PATCH','OUTRO'),
    falha=('abortado','tempo','conexao','outra'),cabecalho=status,saindo=bool,auxiliar=bool,dispensado=bool,
    ordem=contagem,pedido=contagem,correlacao=contagem,pagina=contagem,documento=contagem,instancia=contagem,
    faixa=('ausente','curta','media','longa'),rota=caminho,documentoFalha=contagem,
    faseInicio=FASES,faseFalha=FASES,inicioMs=lambda n:type(n) is int and 0<=n<=2040000,
    navegacaoMs=lambda n:type(n) is int and 0<=n<=2040000,
    recurso=('fetch','xhr','document','script','stylesheet','outro'),vinculo=vinculos,
    servidor=('ausente','inicio','fim','corte'),leitura=('ausente','inicio','fim',*recusas),
    bytes=lambda n:type(n) is int and 0<=n<=2**31-1,statusServidor=status,statusLeitor=status,
    efeito=('sem-prova','leitura','financeiro-unico','login','docs','inscrever','verificar','aceitar'),entrega=bool,motivo=motivos,comprovado=bool)
eventos=dict(pedidosFalhos=contagem,pendentes=contagem,transporte=[transporte],respostas5xx=contagem,
             errosDePagina=contagem,limite=contagem,cortesSemEvento=contagem,leiturasSemEvento=contagem)
def tempo(v):
    return type(v) is int and 0<=v<=2040000

eventos.update(pedidos.modelo(contagem,tempo,status,transporte))
erros=('nenhum','intermediario','execucao','instancias','build','encerrar-proxy','prazo','recibo',
       'respostas5xx','errosDePagina','limite','cortesSemEvento','leiturasSemEvento','provas','transporte')
parte=dict(ok=bool,execucao=bool,fase=FASES,eventos=eventos,erroEtapa=erros)
linha=dict(id=tuple(ids),estado=ESTADOS,alheio=bool,http=http,estavel=bool,sessao=bool,quadro=bool,
           assinado=bool,leituras=int,proprias=int,somaPdf=bool,httpPdf=http,marcaPdf=bool)
csrf=dict(estado=ESTADOS,origem=ESTADOS,controle=ESTADOS,duplicidade=ESTADOS,http=http,httpControle=http,
          mesma=bool,efeitoUnico=bool,sobreposicao=bool,semEfeito=bool,reenvios=[http],
          legitimo=dict.fromkeys(pedidos.VALORES,contagem),final=dict.fromkeys(pedidos.VALORES,contagem))
qa=dict(estado=ESTADOS,fase=('identidade','leituras','origem','fim'),linhas=[linha],csrf=csrf)
telas=dict(ajuda=int,larguras=int,assinatura=int,retomada=int,afirmacoes=int)
pedido=dict(rota=('lista','detalhe'),status=http,parceiro=int,aplicacao=int,auth=int)
pool=dict(modo=('correta','ausente','vazia','incorreta'),partidaRecusada=bool,completo=bool,pedidos=[pedido])
papeis=dict(modos=[pool],loginIndividual=bool,semPrivilegio=bool,identidadeRecomposta=bool,
            isolamento=bool,revogacao=bool,limpezaAuth=bool)

meta=dict(sha=(P,),run=('pura',),seedHash=sha256,migrationTree=sha1,migrations=int,executorHash=sha256,
    amostras=[dict(cpu=float,ram=int)],node=r'v22[.]\d{1,3}[.]\d{1,3}',pg=r'17[.]\d{1,3}',
    planCache=('auto',),seqscan=('on',),timeZone=('America/Sao_Paulo',),equipe=('authenticated',),
    parceiro=('individual',),factor=float,window=[('2026-11-01','2026-12-01')],massa=[[int]],contagens=[int],
    respostas=[int],sql=[sha256],teamSession=dict(role=('authenticated',),timezone=('America/Sao_Paulo',),rls=('on',)))
stats=dict.fromkeys('n min p50 p95 p99 max iqr'.split(),float)
def parcelas(v):
    return v is None or (type(v) is dict and set(v)=={'perfil','acessos','financeiro'}
        and all(type(t) in (int,float) and math.isfinite(t) for t in v.values()))
amostra=dict(ordinal=int,ok=bool,ram=int,i=int,aquecimento=bool,inicio=hora,ms=float,partes=parcelas,
             sondaCpuMs=float,sondaBancoMs=float,ocupacaoDoComputador=float)
serie=dict(warmupsMs=[float],samplesMs=[float],stats=stats,detalhe=[amostra])
dupla=dict(CV=serie,CT=serie)
nomes=('financeiro_mes','painel_banco','acessos','perfil_de_equipe')
parceiro=dict.fromkeys(nomes,serie)
prazo=r'\d{1,7}(?:ms|s|min)?'
conexao=dict(loginDaConta=bool,semBypass=bool,limite=int,statement=prazo,lock=prazo,idle=prazo,transacao=prazo)
atividade=dict(agora=r'20\d\d-\d\d-\d\d[T ]\d\d:\d\d:\d\d(?:[.]\d{1,6})?(?:Z|[+-]\d\d(?::\d\d)?)',checkpoints=int,autovacuum=int)
tabelas=('clinics','clinic_partner_links','partner_logins','platform_settings','profiles',
         'payment_transactions','lancamentos','pg_authid','pg_type')
def indice(v):
    return v is None or (type(v) is str and v.startswith(tuple(n+'_' for n in tabelas))
           and re.fullmatch('[a-z][a-z0-9_]{0,62}',v))
no=dict(rel=tabelas,tipo=('Seq Scan','Index Scan','Index Only Scan','Bitmap Heap Scan','Tid Scan','Tid Range Scan'),
        indice=indice,linhas=int,filtradas=int,repeticoes=int)
plano=dict(massa=('pura','vinculos','distribuida','semIndice'),clinica=('CV','CT'),rotulo=nomes,
           frio=bool,nos=[no],ok=bool)
comparacao=dict(clinica=('CV','CT'),serie=nomes,p95=float,teto=float,ok=bool)
desempenho=dict(meta=meta,frozenAt=hora,frozenHash=sha256,teamSeries=dupla,ceilings=dict(CV=float,CT=float),
    partnerStart=hora,partnerSeries=dict(CV=parceiro,CT=parceiro),equipeDepois=dupla,
    connectionEvidence=dict(CV=conexao,CT=conexao),atividadeAntes=atividade,atividadeDepois=atividade,
    comparacoes=[comparacao],ampliada=dict(pagamentos=int,vinculos=int,clinicas=int),planos=[plano],recusa=bool,ok=bool)
comum=dict(produto=(P,),arvore=(TREE,),fluxo=sha1,execucao=int,tentativa=int,fontes=sha256,
           limpeza=bool,ok=bool,fase=FASES,segundos=int)
com_build=dict(comum,acoes=lambda x:bool(acoes.conferir(x)),auth=('2.199.0',),build=sha256,fecho=fechos,portaFalha=porta,
               falhaFecho=('nenhuma','rede','prazo','porta','comando','identidade','instancias','controle'),
               instancias=contagem,rede=('ausente',),portas=contagem,segundos=contagem)
vinculo_financeiro=dict.fromkeys(('pedido','correlacao','pagina','documento','instancia'),contagem)
modelos={
    'leituras':dict(com_build,modo=('leituras',),itens=dict(leituras=dict(parte,qa=qa,financeiro=vinculo_financeiro),telas=dict(parte,provas=telas))),
    'papeis':dict(com_build,modo=('papeis',),itens=dict(papeis=dict(parte,provas=papeis))),
    'desempenho':dict(comum,modo=('desempenho',),itens=desempenho),
}

def tempos(itens):
    x=itens
    meta=x['meta']
    check(meta['sha']==P and meta['executorHash']==digest(HERE/'medir.mjs')
          and meta['seedHash']==digest(HERE/'ms-evol-2.sql') and meta['migrations']==181,'versão')
    check(len(meta['amostras'])==12 and min(a['ram'] for a in meta['amostras'])>=1.5*1024**3
          and sum(a['cpu'] for a in meta['amostras'])/12<=.7,'capacidade')
    check(x['ok'] is True and x['recusa'] is True and len(x['planos'])==21
          and all(z['ok'] is True for z in x['planos'][:-1]) and x['planos'][-1]['ok'] is False,'planos')
    check(x['ampliada']==dict(vinculos=2002,clinicas=2002,pagamentos=112001),'massa')
    ordem=[]
    def validar(serie):
        d=serie['detalhe']
        ordem.extend(l['ordinal'] for l in d)
        check(len(d)==35 and all(l['ok'] is True and l['aquecimento']==(i<5) and l['ms']>0
              for i,l in enumerate(d)),'amostras')
        check(serie['warmupsMs']+serie['samplesMs']==[l['ms'] for l in d] and
              len(serie['samplesMs'])==30 and serie['stats']['p95']==sorted(serie['samplesMs'])[28],'tempos')
        return serie['stats']['p95']
    for c in ('CV','CT'):
        check(x['ceilings'][c]==1.5*validar(x['teamSeries'][c]),'teto')
    check(x['frozenAt']<=x['partnerStart'] and len(x['comparacoes'])==4 and
          all(i['ok'] is True for i in x['comparacoes']),'ordem')
    for nome in ('financeiro_mes','painel_banco','acessos','perfil_de_equipe'):
        for c in ('CV','CT'):
            serie=x['partnerSeries'][c][nome]
            valor=validar(serie)
            if nome in ('financeiro_mes','painel_banco'):check(valor<=x['ceilings'][c],'limite')
            if nome=='painel_banco':check(all(set(v['partes'])=={'perfil','acessos','financeiro'} for v in serie['detalhe']),'parcelas')
    for c in ('CV','CT'):validar(x['equipeDepois'][c])
    check(ordem==list(range(1,421)),'correlação')

def motivo(t):
    if t['dispensado']:return 'auxiliar-saida'
    if t['falha']!='abortado':return 'falha'
    if t['vinculo']!='unico':return t['vinculo']
    if t['cabecalho']!=200:return 'status'
    if t['servidor']!='fim':return 'servidor'
    if t['leitura']!='fim':return t['leitura'] if t['leitura'] in recusas else 'sem-leitura'
    if not t['bytes']:return 'vazia'
    if t['metodo']=='GET' and t['auxiliar']:return 'get-completo'
    return 'fora-escopo'


def conferir_eventos(nome,parte,tabela):
    e=parte['eventos']
    check(e.keys()==eventos.keys() and e['pedidosFalhos']==len(e['transporte']),'pedidos')
    if 'financeiro' in parte:
        f=parte['financeiro']
        check(f.keys()==vinculo_financeiro.keys() and all(f.values()),'prova financeira')
    for k in ('posts','saidas'):
        check(all(d.keys()==eventos[k][0].keys() for d in e[k]),'campos completos')
    numeros_post={p['pedido'] for p in e['posts'] if p['pedido']>0}
    correlacoes={}
    for p in e['posts']:
        c=p['correlacao']
        if c:
            if c in correlacoes:
                check(correlacoes[c]['vinculo']==p['vinculo']=='repetido','correlação reutilizada')
            correlacoes[c]=p
    for t in e['transporte']:
        if t['metodo']=='POST':continue
        check(t['pedido'] not in numeros_post,'número de outro pedido')
        if t['correlacao'] in correlacoes:
            check(t['vinculo']==correlacoes[t['correlacao']]['vinculo']=='repetido','correlação de outro pedido')
    pedidos.avaliar(nome,parte,tabela)
    efeitos=0
    vistos={'correlacao':{},'pedido':{}}
    for i,t in enumerate(e['transporte'],1):
        check(t.keys()==transporte.keys() and t['ordem']==i,'ordem')
        for k,indices in vistos.items():
            n=t[k]
            if not n:continue
            if n in indices:check(t['vinculo']==indices[n]=='repetido','reuso')
            indices[n]=t['vinculo']
        check(t['documentoFalha']>=t['documento'],'documento')
        if t['pedido']:
            if t['documentoFalha']==t['documento']:check(t['navegacaoMs']>=t['inicioMs'],'tempo')
            else:check(t['saindo'],'navegação')
        h=t['cabecalho']
        auxiliar=(t['metodo']=='GET' and t['auxiliar'] and t['falha']=='abortado'
                  and t['saindo'] and (h is None or 200<=h<400))
        check(t['dispensado']==auxiliar,'auxiliar')
        if t['vinculo']=='unico':
            check(all(t[k]>0 for k in ('pedido','correlacao','pagina','documento','instancia'))
                  and t['faixa']!='ausente' and t['recurso']=='fetch' and t['metodo'] in ('GET','POST')
                  and t['servidor']!='ausente' and t['leitura']!='ausente'
                  and t['statusLeitor']==h and h is not None,'vínculo')
            if t['servidor'] in ('fim','corte'):check(t['statusServidor']==h,'servidor')
            else:check(t['statusServidor'] is None,'servidor')
        if t['leitura']=='fim':check(t['statusLeitor'] is not None,'leitor')
        if t['servidor']=='fim':check(t['statusServidor'] is not None,'servidor')
        entregue=t['vinculo']=='unico' and t['servidor']=='fim' and t['leitura']=='fim' and t['bytes']>0
        check(t['entrega']==entregue,'entrega')
        if t['metodo']!='POST':check(t['efeito']=='sem-prova','efeito')
        if t['efeito']=='financeiro-unico' and t['comprovado']:
            efeitos+=1
            check(parte.get('financeiro')=={k:t[k] for k in vinculo_financeiro},'vínculo financeiro')
            d=parte['qa']['csrf']
            check(nome=='leituras' and efeitos==1 and t['metodo']=='POST' and t['rota']=='/financeiro'
                  and t['vinculo']=='unico' and h==d['httpControle']==200
                  and all(d[k]=='PASS' for k in ('estado','origem','controle','duplicidade'))
                  and d['mesma'] and d['semEfeito'] and d['efeitoUnico'],'efeito')
        if t['metodo']=='POST':
            check(not t['dispensado'] and (not t['comprovado'] or t['motivo']=='post-S' or entregue),'post')
            continue
        esperado=motivo(t)
        comprovado=esperado=='get-completo'
        check(t['motivo']==esperado and t['comprovado']==comprovado and (not comprovado or entregue),'motivo')

    if parte['ok']:
        check(parte['execucao'] and parte['fase']==marcas[nome] and
              all(e[k]==0 for k in ('pendentes','respostas5xx','errosDePagina','limite',
                                    'cortesSemEvento','leiturasSemEvento')),'ocorrências')


def conferir_fecho(x):
    check(x['fecho'] in fechos and 'portaFalha' in x,'fecho')
    if x['portaFalha'] is not None:check(x['fecho'] in ('portas','confirmar-portas'),'porta')
    check(x['limpeza']==(x['fecho']=='concluido') and x['limpeza']==(x['falhaFecho']=='nenhuma'),'limpeza')
    if x['falhaFecho']=='identidade':check(x['fecho']=='identidade','identidade')
    if x['falhaFecho']=='instancias':check(x['fecho'] in ('instancias','residuos','confirmar-instancias'),'instâncias')
    if x['falhaFecho']=='rede':check(x['fecho'] in ('instancias','residuos','confirmar-instancias','rede'),'rede')
    if x['falhaFecho']=='porta':check(x['portaFalha'] is not None,'porta')
    if x['portaFalha'] is not None:check(x['falhaFecho'] in ('porta','prazo'),'porta')
    if x['fecho'] in ('confirmar-portas','concluido'):
        check(x['rede']=='ausente' and x['instancias']==0,'resíduos')
    else:check('rede' not in x and 'instancias' not in x,'resíduos')
    if x['limpeza']:check(x['portas']==len(lab.ALL)==15 and x['portaFalha'] is None,'portas')
    else:check('portas' not in x,'portas')


def campos_unicos(pares):
    obj=dict(pares)
    check(len(obj)==len(pares),'campo repetido')
    return obj


def conferir(x,modo):
    publico(x,modelos[modo])
    check(modo in MODOS and x['modo']==modo and x['produto']==P and x['arvore']==TREE
          and x['fluxo']==os.environ['GITHUB_SHA'] and x['execucao']==int(os.environ['GITHUB_RUN_ID'])
          and x['tentativa']==int(os.environ['GITHUB_RUN_ATTEMPT']) and x['fontes']==digest(HERE/'indice.json')
          and x['fase'] in FASES and type(x['ok']) is bool and type(x['limpeza']) is bool,'identidade')
    if modo!='desempenho':
        conferir_fecho(x)
        tabela=acoes.conferir(x['acoes']) if x['itens'] else {}
        for nome,parte in x['itens'].items():
            check(parte['ok']==(parte['erroEtapa']=='nenhum'),'etapa')
            if 'eventos' in parte:conferir_eventos(nome,parte,tabela)
            else:check(parte['ok'] is False,'eventos')
    if x['ok'] is not True:return False
    check(x['limpeza'] and x['fase']=='fecho','encerramento')
    itens=x['itens']
    if modo=='desempenho':
        tempos(itens)
        return True
    check(x['auth']=='2.199.0' and re.fullmatch('[0-9a-f]{64}',x['build']),'pilha')
    check(set(itens)==({'papeis'} if modo=='papeis' else {'leituras','telas'}),'trabalhos')
    check(all(parte['ok'] for parte in itens.values()),'itens')
    if modo=='leituras':
        qa=itens['leituras']['qa']
        check(qa['fase']=='fim' and qa['estado']=='PASS' and [r['id'] for r in qa['linhas']]==ids
              and all(r['estado']=='PASS' for r in qa['linhas']),'leituras')
        csrf=qa['csrf']
        check(all(csrf[k]=='PASS' for k in ('estado','origem','controle','duplicidade')) and
              csrf['mesma'] is True and csrf['efeitoUnico'] is True,'origem')
        telas=itens['telas']['provas']
        check([telas[k] for k in ('ajuda','larguras','assinatura','retomada')]==[2,2,3,2]
              and telas['afirmacoes']>=12,'telas')
    else:
        p=itens['papeis']['provas']
        check(all(p[k] is True for k in ('loginIndividual','semPrivilegio','identidadeRecomposta',
              'isolamento','revogacao','limpezaAuth')),'permissões')
        check([r['modo'] for r in p['modos']]==['correta','ausente','vazia','incorreta'],'ordem')
        for r in p['modos']:
            if r['modo']=='incorreta':
                check(r['partidaRecusada'] is True and r['completo'] is False and r['pedidos']==[],'partida')
            else:
                check(r['completo'] is True and [v['rota'] for v in r['pedidos']]==['lista','detalhe']
                      and all(v['aplicacao']==0 and (v['parceiro']>0 if r['modo']=='correta' else v['parceiro']==0)
                              for v in r['pedidos']),'isolamento')
    return True

def receber(modo,arquivo):
    check(modo in (*MODOS,'r19'),'modo')
    destino=Path(os.environ['RUNNER_TEMP'])/'resultado-qa.json'
    try:
        check(arquivo.is_file() and arquivo.resolve()==arquivo and arquivo.stat().st_size<1048576,'recibo')
        x=json.loads(arquivo.read_text('utf-8-sig'),object_pairs_hook=campos_unicos)
        check(type(x) is dict,'raiz do recibo')
        if modo=='r19':
            import recibo
            dados=json.dumps(x,sort_keys=True,ensure_ascii=True,allow_nan=False,separators=(',',':')).encode()+b'\n'
            check(len(dados)<32768 and dados==arquivo.read_bytes(),'representação')
            ok=recibo.conferir(x,19)
        else:
            if modo in ('leituras','papeis') and ('acoes' in x or x.get('itens') or x.get('ok')):
                check(x['acoes']==acoes.da_rodada(arquivo.parent),'manifesto da rodada')
                check(x['build']==digest(arquivo.parent/'produto/.next/BUILD_ID'),'build da rodada')
            ok=conferir(x,modo)
            dados=(json.dumps(x,ensure_ascii=True,allow_nan=False,separators=(',',':'))+'\n').encode()
    except (Guard,OSError,ValueError,TypeError,KeyError,IndexError,OverflowError,RecursionError,AssertionError):
        # O conteúdo recusado nunca integra o artefato, nem na saída de erro.
        with destino.open('xb') as f:
            f.write((json.dumps(dict(modo=modo,etapa='recibo',codigo=24))+'\n').encode())
        raise SystemExit(24) from None
    with destino.open('xb') as f:
        f.write(dados)
    check(read(destino)==x and ok,'resultado')

if __name__=='__main__':
    if sys.argv[1]=='base':
        identidade()
    elif sys.argv[1]=='recibo':receber(sys.argv[2],Path(sys.argv[3]))
    else:raise ValueError('modo')
