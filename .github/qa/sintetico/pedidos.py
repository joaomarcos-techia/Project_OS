"""Regra única para o coordenador e para a reconferência do recibo público."""
from collections import Counter, defaultdict
import acoes
from lab import check

LEITURAS = ('handoff','convite')
# Alvos de entrega.mjs após a redução feita por caminho() em observacoes.mjs.
ROTAS = {
    'login':'/login', 'painel':'/dashboard', 'financeiro':'/financeiro', 'convite':'/parceiro/convite',
    'docs':'/:item', 'guia':'/:item/agenda', 'assinatura':'/configuracoes/:item',
}
PERFIS = {
    'leituras': ('A','B'),
    'telas': ('gestor-computador','gestor-celular','medico-computador','medico-celular',
              'assinatura-titular','assinatura-medico','retomada-1','retomada-2'),
    'papeis': ('contador','outro'),
}
OPERACOES = {
    'login': ('login',), 'docs': ('docs',), 'financeiro': ('financeiro',),
    'abrir': ('convite',), 'reabrir': ('convite',), 'login-convite': ('login','convite'),
    'inscrever': ('inscrever',), 'verificar': ('verificar','convite'),
    'aceitar': ('aceitar','convite'), 'interromper': ('aceitar','convite'),
}
RESULTADOS = ('E','S','normal','REVIEW','fora-lista','atividade','identidade','lab','porta',
              'vinculo','status','servidor','leitor','falha','fase','contagem','janela','efeito','escopo')
VALORES = dict(linhas=1,pendentes=1,centavos=12345,pagamentos=0,chaves=1,auditorias=1,fila=1)
TOTAIS = ('clinicas','perfis','vinculos','pendentes','ativos','fatores','sessoes','altas',
          'verificados','abertos','desafios','confirmados','logins','papeis')
CHAVES = ('pedido','correlacao','pagina','documento','instancia')
VINCULO = (*CHAVES,'faseInicio','inicioMs','recurso','vinculo','servidor','leitura','statusServidor',
           'statusLeitor','bytes','cabecalho','falha')

def roteiro(nome):
    passos = []
    def adicionar(pagina,fase,*tipos):
        passos.extend((pagina,fase,t) for t in tipos)
    def primeiro(pagina,fase,final):
        adicionar(pagina,fase,'abrir','login-convite','inscrever','verificar',final)
    if nome=='leituras':
        adicionar(1,'entrada','login')
        adicionar(2,'entrada','login')
        adicionar(1,'leituras','financeiro')
    elif nome=='telas':
        for pagina in range(1,5):adicionar(pagina,'ajuda','login','docs')
        for pagina in (5,6):adicionar(pagina,'assinatura','login')
        primeiro(7,'interrupcao','interromper')
        adicionar(8,'login','login')
        adicionar(8,'mfa','abrir','reabrir','verificar','aceitar')
    else:
        check(nome=='papeis','item')
        primeiro(1,'modos','aceitar')
        primeiro(2,'isolamento','aceitar')
    return passos

def modelo(contagem,tempo,http,transporte):
    total = dict.fromkeys(TOTAIS,contagem)
    total['marca'] = bool
    parceiro = dict(inicial=total,final=total,identico=bool,preservados=bool,novosAbertos=contagem,
                    removidos=contagem,promocao=bool,desafioDoFator=bool,marcaDoPapel=bool)
    login = dict(novas=contagem,tentativas=contagem,sucessos=contagem,mesmaTentativa=bool,
                 anteriores=bool,cookie=bool,conversas=bool,destino=('painel','convite','outro'))
    docs = dict(antes=contagem,depois=contagem,visitadaAntes=bool,visitadaDepois=bool,igual=bool)
    janela = dict(ordem=contagem,pagina=contagem,tipo=tuple(OPERACOES),inicio=tempo,fim=tempo,concluida=bool,
                  resposta=http,mesmoPedido=bool,leituraEstavel=bool,login=login,docs=docs,parceiro=parceiro)
    saida = dict(pagina=contagem,documento=contagem,tipo=('goto','reload','clique','continuar','fechar'),
                 ms=tempo,janela=contagem,estavel=bool,confirmada=bool)
    acao = '(?:'+acoes.ID+'|ausente|desconhecida)'
    post = {k:transporte[k] for k in VINCULO}
    post.update(perfil=(*sum(PERFIS.values(),()),'outra'),operacao=(*acoes.ALVOS,'desconhecida'),
                acaoNavegador=acao,acaoServidor=acao,docs=bool,shell=bool,shellMs=tempo,janela=contagem,ms=tempo,
                alvo=('login','painel','financeiro','convite','docs','guia','assinatura','proxy','externo','outra'),
                falha=('nenhuma',*transporte['falha']),abortadoLab=bool,terminou=bool,
                falhaMs=lambda v:v is None or tempo(v),canceladaMs=lambda v:v is None or tempo(v),
                resultado=RESULTADOS,efeito=('sem-prova','leitura','financeiro-unico','login','docs','inscrever','verificar','aceitar'))
    return dict(posts=[post],janelas=[janela],saidas=[saida],portaProibida=contagem,roteiro=bool)

def efeito_parceiro(tipo,f,retomada):
    a,b = f['inicial'],f['final']
    if not f['preservados'] or any(
        m['vinculos']!=1 or m['perfis'] or m['clinicas']<1 or m['pendentes']+m['ativos']!=1
        or m['verificados']+m['abertos']!=m['fatores'] or m['altas']>m['sessoes']
        or m['confirmados']>m['desafios'] for m in (a,b)):
        return False
    if a['ativos']!=int(retomada) or a['marca'] or a['logins']:return False
    def delta(**mudancas):
        return all(b[k]==a[k]+mudancas.get(k,0) for k in TOTAIS)
    if tipo not in ('aceitar','interromper') and b['marca']:return False
    if tipo!='inscrever' and f['novosAbertos']:return False
    if tipo not in ('inscrever','verificar') and f['removidos']:return False
    if tipo in ('abrir','reabrir'):return f['identico'] and a==b
    if f['identico']:return False
    if tipo in ('login','login-convite'):return delta(sessoes=1)
    if tipo=='inscrever':
        r=f['removidos']
        return (not a['verificados'] and f['novosAbertos']==1 and r<=a['abertos']
                and delta(abertos=1-r,fatores=1-r))
    if tipo=='verificar':
        n=int(not retomada)
        return (a['verificados']==int(retomada) and b['verificados']==1 and f['promocao']
                and f['desafioDoFator'] and f['removidos']==n
                and delta(abertos=-n,verificados=n,desafios=1,confirmados=1,altas=1))
    if a['verificados']!=1 or a['altas']!=1 or b['ativos']!=1:return False
    if tipo=='interromper':
        return not b['marca'] and not f['marcaDoPapel'] and delta(pendentes=-1,ativos=1)
    n=int(not retomada)
    return (tipo=='aceitar' and b['marca'] and f['marcaDoPapel']
            and delta(pendentes=-n,ativos=n,logins=1,papeis=1))

def efeito(j,grupo,parte):
    tipo = j['tipo']
    perfil = grupo[0]['perfil']
    parceiro = perfil in ('retomada-1','retomada-2','contador','outro')
    if not j['concluida']:return False
    if tipo.startswith('login'):
        esperado = dict(novas=1,tentativas=1,sucessos=1,mesmaTentativa=True,anteriores=True,
                        cookie=True,conversas=not parceiro,destino='convite' if parceiro else 'painel')
        if j.get('login')!=esperado:return False
    if tipo=='docs':
        d=j['docs']
        if not grupo[0]['docs'] or not d['visitadaDepois']:return False
        if perfil.endswith('-computador'):
            # O INSERT do P8 começa na versão 1. A mutação seguinte soma 1.
            return not d['visitadaAntes'] and not d['igual'] and d['depois']==max(1,d['antes'])+1
        return d['visitadaAntes'] and d['igual'] and d['antes']==d['depois']>=2
    if tipo=='financeiro':
        q=parte.get('qa',{}).get('csrf',{})
        return (parte.get('financeiro')=={k:grupo[0][k] for k in CHAVES}
                and type(q.get('http')) is int and q['http'] in (400,403,500)
                and q.get('httpControle')==grupo[0]['cabecalho']
                and all(q.get(k)=='PASS' for k in ('estado','controle','duplicidade','origem'))
                and all(q.get(k) is True for k in ('mesma','efeitoUnico','semEfeito','sobreposicao'))
                and q.get('legitimo')==q.get('final')==VALORES
                and len(q.get('reenvios',[]))==2 and all(h in (200,303) for h in q['reenvios']))
    if parceiro and not efeito_parceiro(tipo,j['parceiro'],perfil=='retomada-2'):return False
    return True

def saida(p,saidas):
    if p['operacao'] not in LEITURAS or p['leitura'] not in ('ausente','inicio','cancelada'):return False
    if p['bytes'] or p['falhaMs'] is None:return False
    candidatas=[s for s in saidas if s['pagina']==p['pagina'] and s['documento']==p['documento']
                and p['ms']<s['ms']<=p['falhaMs']]
    if len(candidatas)!=1 or not candidatas[0]['confirmada']:return False
    s=candidatas[0]
    if p['leitura']=='cancelada' and (p['canceladaMs'] is None or p['canceladaMs']<=s['ms']):return False
    if p['operacao']=='convite':
        return s['janela']==p['janela'] and s['estavel']
    return True

def transporte(p,saidas):
    if p['falha'] not in ('nenhuma','abortado'):return 'falha'
    abortado=p['falha']=='abortado'
    if p['terminou']==abortado:return 'falha'
    if p['vinculo'] not in ('unico','sem-leitor') or not all(p[k] for k in CHAVES) or p['recurso']!='fetch':
        return 'vinculo'
    h=p['cabecalho']
    if h!=200 and (abortado or h!=303 or p['operacao'] not in ('login','financeiro')):return 'status'
    if p['servidor'] not in ('fim','corte') or p['statusServidor']!=h:return 'servidor'
    if p['leitura']=='ausente':
        if p['vinculo']!='sem-leitor' or p['statusLeitor'] is not None:return 'vinculo'
    elif p['vinculo']!='unico' or p['statusLeitor']!=h:return 'vinculo'
    if p['leitura']=='fim' and p['bytes']>0 and p['servidor']=='fim':
        return 'E' if abortado else 'normal'
    if abortado and saida(p,saidas):return 'S'
    return 'leitor' if p['servidor']=='fim' else 'servidor'

def handoff(nome,p,ordinal):
    pagina,alvo,fase=p['pagina'],p['alvo'],p['faseInicio']
    if nome=='leituras':
        valido=(fase in ('entrada','massa','leituras') and
                (alvo=='painel' or (pagina==1 and fase=='leituras' and alvo=='financeiro')))
    elif nome=='telas' and pagina<=6:
        valido=(fase=='ajuda' and alvo in ('painel','docs','guia')) if pagina<=4 else (
            fase=='assinatura' and alvo in ('painel','assinatura'))
    else:valido=False
    if not valido or not p['shell']:return 'fase'
    if p['shellMs']>p['inicioMs'] or ordinal>2+p['shellMs']//20000:return 'contagem'
    return None

def avaliar(nome,parte,tabela,*,gravar=False):
    """Confere cada observação, inclusive em falhas. Nunca aceita só o rótulo do coletor."""
    e=parte['eventos']
    posts,janelas,saidas=e['posts'],e['janelas'],e['saidas']
    previstos=roteiro(nome)
    perfis=PERFIS[nome]
    completo=len(janelas)==len(previstos)
    grupos=defaultdict(list)
    consultas=Counter()
    erros={}
    permitidas={j['pagina'] for j in janelas if j.get('login',{}).get('conversas') is True}
    ordem=instante=0
    falhas={t['pedido']:t for t in e['transporte'] if t['metodo']=='POST'}
    vistos=set()
    for p in posts:
        n,op,pagina=p['pedido'],p['operacao'],p['pagina']
        check(n>ordem and p['ms']>=instante and p['inicioMs']<=p['ms'],'ordem post')
        ordem,instante=n,p['ms']
        for campo in ('acaoNavegador','acaoServidor'):
            check(p[campo] in tabela or p[campo] in ('ausente','desconhecida'),'ação pública')
        check(op==tabela.get(p['acaoNavegador'],'desconhecida'),'operação')
        check((p['falha']!='nenhuma')==(n in falhas)==(p['falhaMs'] is not None),'evento')
        check((p['leitura']=='cancelada')==(p['canceladaMs'] is not None),'cancelamento')
        if n in falhas:
            check(p['falhaMs']>=p['ms'] and all(p[k]==falhas[n][k] for k in VINCULO),'transporte post')
            vistos.add(n)
        if op!='handoff':grupos[p['janela']].append(p)
        if p['abortadoLab']:erros[n]='lab'
        elif p['alvo']=='proxy':erros[n]='porta'
        elif op=='desconhecida':erros[n]='REVIEW' if p['falha']=='nenhuma' else 'fora-lista'
        elif op=='atividade':erros[n]='atividade'
        elif p['acaoServidor']!=p['acaoNavegador']:erros[n]='identidade'
        elif n in falhas and falhas[n]['rota']!=ROTAS.get(p['alvo']):erros[n]='vinculo'
        elif not 1<=pagina<=len(perfis) or perfis[pagina-1]!=p['perfil']:erros[n]='fase'
        elif op=='handoff':
            k=(pagina,p['documento'])
            consultas[k]+=1
            problema=handoff(nome,p,consultas[k])
            if problema or pagina not in permitidas:erros[n]=problema or 'fase'
        elif not 1<=p['janela']<=len(janelas):erros[n]='janela'
    check(vistos==set(falhas),'inventário')
    anterior=0
    finais={}
    documentos={}
    for i,j in enumerate(janelas,1):
        grupo=grupos[i]
        tipo=j['tipo']
        check(j['ordem']==i and anterior<=j['inicio']<=j['fim'],'serialização')
        anterior=j['fim']
        previsto=previstos[i-1] if i<=len(previstos) else None
        falha=None
        if not previsto or (j['pagina'],tipo)!=(previsto[0],previsto[2]):falha='fase'
        elif tuple(p['operacao'] for p in grupo)!=OPERACOES[tipo]:falha='contagem'
        elif any(p['pagina']!=j['pagina'] or p['faseInicio']!=previsto[1] or
                 not j['inicio']<=p['ms']<=j['fim'] or p['alvo']!=(
                     p['operacao'] if p['operacao'] in ('docs','login','financeiro') else 'convite')
                 for p in grupo):falha='fase'
        elif not j['concluida'] or any(p['pedido'] in erros for p in grupo):falha='janela'
        elif grupo[-1]['operacao'] in ('docs','inscrever','convite') and j.get('resposta')!=200:falha='status'
        elif grupo[-1]['operacao']=='convite' and not (j.get('mesmoPedido') and j.get('leituraEstavel')):falha='escopo'
        elif not efeito(j,grupo,parte):falha='efeito'
        elif tipo=='docs':
            perfil=grupo[0]['perfil'].split('-')[0]
            if perfil in documentos and documentos[perfil]!=j['docs']['antes']:falha='escopo'
            documentos[perfil]=j['docs']['depois']
        elif 'parceiro' in j:
            foto=j['parceiro']
            if j['pagina'] in finais and foto['inicial']!=finais[j['pagina']]:falha='escopo'
            finais[j['pagina']]=foto['final']
        if falha:
            completo=False
            for p in grupo:erros.setdefault(p['pedido'],falha)
    for s in saidas:
        check(s['janela']<=len(janelas) and 1<=s['pagina']<=len(perfis),'saída')
        if s['janela']:
            j=janelas[s['janela']-1]
            check(j['pagina']==s['pagina'] and j['fim']<=s['ms'] and 'convite' in OPERACOES[j['tipo']],'saída')
        else:check(not s['estavel'],'escopo')
    def conferir(obj,k,v):
        if gravar:obj[k]=v
        else:check(obj[k]==v,'resultado por pedido')
    conferir(e,'roteiro',completo)
    pendentes=int(not completo)+int(bool(e['portaProibida']))
    for p in posts:
        n=p['pedido']
        r=erros.get(n) or transporte(p,saidas)
        efeito_observado='sem-prova'
        if n not in erros:
            op=p['operacao']
            efeito_observado='leitura' if op in LEITURAS else ('financeiro-unico' if op=='financeiro' else op)
        conferir(p,'efeito',efeito_observado)
        conferir(p,'resultado',r)
        if n in falhas:
            t=falhas[n]
            conferir(t,'efeito',efeito_observado)
            conferir(t,'comprovado',r in ('E','S'))
            conferir(t,'motivo','post-'+r if r in ('E','S') else 'post-pendente')
        elif r!='normal':pendentes+=1
    pendentes+=sum(not t['dispensado'] and not t['comprovado'] for t in e['transporte'])
    conferir(e,'pendentes',pendentes)
    return pendentes
