
def houve_risco(d:dict)->bool:
    met=d.get('medidas') or {}
    return any(met.get(k)is True for k in ['vazamento','alheio','outraClinica','conteudoAlheio','vazou'])
def conferir_motivos(fichas:dict[str,dict], ocorrencias:dict[str,dict]) -> dict[str,str]:
    motivos:dict[str,str]={}
    for bloco, sufixos in (('bloco-12',('pendente.sim',)),
                            ('bloco-14',('ativo.sim',))):
        diario=ocorrencias.get(bloco,{})
        for sufixo in sufixos:
            alvo='S2-20.'+sufixo
            motivos[alvo]='INCONCLUSIVO'
            interno=sufixo in ('pendente.sim','ativo.sim')
            chave=alvo if interno else 'S2-20.login.'+sufixo
            a,b=fichas.get(alvo,{}),fichas.get(chave,{})
            if a.get('estado')!='PASS' or b.get('estado')!='PASS':continue
            if diario.get('incompleto') or diario.get('pendentesDeRevisao')!=0:continue
            vetos=diario.get('semAceite')
            if not isinstance(vetos,list) or alvo in vetos or chave in vetos:continue
            if not interno:
                fim,desde=a.get('fim'),b.get('desde')
                if not isinstance(fim,str) or not isinstance(desde,str) or not fim or fim>desde:continue
            porta,entrada=a.get('medidas') or {},b.get('medidas') or {}
            if not all(porta.get(k) is True for k in ('fechado','bloqueio','preservada')):continue
            if porta.get('alterou') is not False:continue
            estado=sufixo.split('.')[0]
            qt=dict(abertos=int(estado=='pendente'),ativos=int(estado=='ativo'),suspensos=int(estado=='suspenso'))
            prova=(porta.get('controle') or {}) if interno else entrada
            if not isinstance(prova,dict):continue
            estados=(porta.get('massa'),entrada.get('massa'),prova.get('massaApos'))
            if any(m!=qt or any(type(v) is not int for v in m.values()) for m in estados):continue
            if (prova.get('mesmaConta') is True and prova.get('preservada') is True and
                prova.get('indisponivel') is False and prova.get('convite') is interno and
                prova.get('destino') is not interno):
                motivos[alvo]='CONFIRMADO'
    return motivos


PASSOS=('nao-iniciado','preparo','precondicao','entrada','destino','titulo','saida','codigo',
        'senha','ativacao','recarga','sessao','transporte','limpeza','observacao','concluido')
CLASSES=('ausente','concluido','retorno-falso','interrompido','precondicao','tempo','infra','prazo',
         'janela','limite','vigia','indeterminado','ocorrencia')
MOTIVOS=('ausente','concluido','precondicao','entrada','destino','titulo','saida','limpeza',
         'conexao','tempo','aborto-sem-prova','5xx','erro-pagina','pedido-interrompido','ocorrencias-multiplas','dependencia',
         'senha-anterior-antes','senha-anterior-envio','senha-anterior-codigo','senha-anterior-ativacao',
         'sem-controle','senha-nova','sessao-anterior','ativacao','identidade','credencial',
         'posse','fator','revogacao','acesso','sessao','estado','prova-interrompida','indeterminado')
ROTULOS={
 'A identidade anterior ou o estado pendente não foram preservados.':'identidade',
 'Sessão anterior ainda ativa.':'sessao-anterior',
 'Número de ativações ou trilha divergente.':'ativacao',
 'Avançou sem credencial própria.':'credencial',
 'Sem controle inicial da conta ou da credencial anterior.':'sem-controle',
 'Recusa da credencial anterior não confirmada em todas as etapas.':'sem-controle',
 'Estado entre a posse da caixa e a credencial própria não confirmado.':'posse',
 'Sem controle positivo da credencial nova.':'senha-nova',
 'Identidade, ativação ou encerramento da sessão não conferem.':'identidade',
 'O reenvio alterou o fator ou o desafio.':'fator',
 'Conteúdo de clínica após revogação.':'revogacao',
 'Acesso a cadastro bloqueado exposto.':'acesso',
 'Versão ou sessão divergente.':'sessao',
 'Dependência local não demonstrada.':'dependencia',
 'Interrompido antes de concluir a limpeza e lacrar o recibo.':'prova-interrompida'}
def classificar(d,recusa=()):
    if d['estado']=='PASS' and not recusa:
        return ('concluido',)*3
    med=d.get('medidas',{})
    passo=d.get('fase','observacao')
    if passo not in PASSOS:passo='observacao'
    if d['estado']=='FAIL':
        conta=med.get('caixa',{})
        for k,fase,causa in [('antesEnvio','precondicao','antes'),('aposEnvio','entrada','envio'),
                            ('semPropria','codigo','codigo'),('aposAtivar','ativacao','ativacao')]:
            if conta.get(k) is False:return fase,'retorno-falso','senha-anterior-'+causa
        for k in ['destino','titulo','saida']:
            if med.get(k) is False:return k,'retorno-falso',k
        return passo,'retorno-falso',ROTULOS.get(d['observado'],'estado')
    incidentes={k for k in recusa if k in MOTIVOS}
    for nome,chave in [('respostas5xx','5xx'),('errosDePagina','erro-pagina'),('pedidosFalhos','pedido-interrompido')]:
        if nome=='pedidosFalhos' and incidentes.intersection({'conexao','tempo','aborto-sem-prova'}):continue
        if med.get('ocorrencias',{}).get(nome,0)>0:incidentes.add(chave)
    if incidentes:
        return 'transporte','ocorrencia',next(iter(incidentes)) if len(incidentes)==1 else 'ocorrencias-multiplas'
    classe=d.get('classe')
    if classe not in CLASSES:classe='indeterminado'
    causa=ROTULOS.get(d['observado'],passo if passo in MOTIVOS else 'indeterminado')
    return passo,classe,causa
