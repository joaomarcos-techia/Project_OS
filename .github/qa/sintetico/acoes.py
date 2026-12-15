"""Tabela mínima do build local. O manifesto inteiro só existe em memória."""
import hashlib
import json
from pathlib import Path
import re
from lab import check, digest, P, TREE

MANIFESTO = 'server/server-reference-manifest.json'
SHELL = 'src/app/(app)/(shell)/'
PARCEIRO = 'src/app/(app)/parceiro/convite/actions.ts#'
ALVOS = {
    'login': 'src/app/(app)/login/actions.ts#loginAction',
    'financeiro': SHELL+'financeiro/lancamento-actions.ts#createLancamentoFormAction',
    'handoff': SHELL+'_painel/handoff-actions.ts#fetchOpenHandoffs',
    'docs': SHELL+'_painel/onboarding-actions.ts#submitOnboardingAction',
    'convite': PARCEIRO+'readPartnerInviteAction',
    'inscrever': PARCEIRO+'enrollPartnerMfaAction',
    'verificar': PARCEIRO+'verifyPartnerMfaAction',
    'aceitar': PARCEIRO+'acceptPartnerInviteAction',
    'atividade': 'src/app/(app)/_lib/session-activity-actions.ts#registerSessionActivityAction',
}
ID = r'[0-9a-f]{42}'

def unicos(pares):
    obj = dict(pares)
    check(len(obj) == len(pares), 'campo duplicado')
    return obj

def soma(tabela):
    b = json.dumps(tabela, sort_keys=True, separators=(',', ':'), ensure_ascii=True).encode()
    return hashlib.sha256(b).hexdigest()

def conferir(prova):
    check(type(prova) is dict and set(prova)=={'manifesto','sha256','tabela'}, 'tabela')
    tabela = prova['tabela']
    check(type(tabela) is list and len(tabela)==len(ALVOS), 'operações')
    por_id = {}
    for item, (op, alvo) in zip(tabela, ALVOS.items()):
        check(type(item) is dict and set(item)=={'id','operacao','alvo'} and
              item['operacao']==op and item['alvo']==alvo and re.fullmatch(ID,item['id'])
              and item['id'] not in por_id, 'identidade da ação')
        por_id[item['id']] = op
    check(re.fullmatch('[a-f0-9]{64}',prova['manifesto']) and prova['sha256']==soma(tabela),'somas')
    return por_id

def origens(pasta):
    # O P8 tem src/app. No Linux o webpack relata o caminho a partir de src.
    # No Windows só o volume e o diretório desta cópia podem preceder o alvo.
    pares = {}
    for alvo in ALVOS.values():
        arquivo, export = alvo.split('#')
        pares[arquivo, export] = alvo
        pares[arquivo.removeprefix('src/'), export] = alvo
        if pasta.drive:
            local = pasta/arquivo
            for nome in (str(local), local.as_posix()):
                pares[nome, export] = alvo
                pares['../'+nome, export] = alvo
    return pares

def derivar(app, esperado):
    pasta = Path(app).resolve()
    arquivo = pasta/'.next'/MANIFESTO
    check(arquivo.resolve()==arquivo and arquivo.is_file(),'manifesto')
    dados = arquivo.read_bytes()
    check(hashlib.sha256(dados).hexdigest()==esperado, 'manifesto divergente')
    try:
        node = json.loads(dados, object_pairs_hook=unicos)['node']
    except (ValueError, KeyError, TypeError, RecursionError):
        raise ValueError('manifesto inválido') from None
    check(type(node) is dict, 'seção')
    pares = origens(pasta)
    ids = {}
    for chave, valor in node.items():
        check(type(valor) is dict and re.fullmatch(ID,chave), 'id')
        nome = valor.get('filename')
        export = valor.get('exportedName')
        if not isinstance(nome,str) or not isinstance(export,str):
            continue
        alvo = pares.get((nome, export))
        if alvo is None:
            continue
        check(alvo not in ids, 'ação ambígua')
        ids[alvo] = chave
    check(len(ids)==len(ALVOS),'ação ausente')
    tabela = [dict(id=ids[alvo],operacao=op,alvo=alvo) for op,alvo in ALVOS.items()]
    prova = dict(manifesto=esperado,sha256=soma(tabela),tabela=tabela)
    conferir(prova)
    return prova

def da_rodada(raiz):
    rec = json.loads((raiz/'build.json').read_bytes(),object_pairs_hook=unicos)
    app = raiz/'produto'
    check(rec['headBefore']==rec['headAfter']==P and rec['tree']==TREE and rec['exit']==0,'base')
    check(digest(app/'.next/BUILD_ID')==rec['artifacts']['BUILD_ID'],'build')
    prova = derivar(app,rec['artifacts'][MANIFESTO])
    check(prova['sha256']==rec['tabelaAcoes'],'tabela do preparo')
    return prova
