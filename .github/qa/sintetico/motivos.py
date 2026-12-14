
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
