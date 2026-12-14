"""Validação local da revisão e dos comprovantes públicos, sem acesso a serviços."""
from __future__ import annotations
import json
import os
from pathlib import Path
import re
import subprocess
import sys
from lab import HERE,P,TREE,check,read,fontes,digest
from recibo import verificar

def git(*args):
    return subprocess.check_output(['git',*args],text=True,stderr=subprocess.DEVNULL,timeout=30).strip()

def identidade():
    plano=read(HERE/'plano.json')
    q=os.environ['GITHUB_SHA']
    check(__debug__ and os.environ['GITHUB_EVENT_NAME']=='push' and os.environ['GITHUB_REPOSITORY']=='joaomarcos-techia/Project_OS'
          and os.environ['GITHUB_REF']=='refs/heads/'+plano['ramo'] and re.fullmatch('[a-f0-9]{40}',q),'origem')
    check(git('rev-parse','HEAD')==q and git('rev-list','--parents','-1','HEAD').split()==[q,P],'pai')
    check(git('rev-parse',P+'^{tree}')==TREE and not git('status','--porcelain'),'produto')
    check(plano['produto']==P and plano['arvore']==TREE and plano['ramo']=='qoro-qa/e0-04-r19-r20-c','plano')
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
def receber(n:int,arquivo:Path):
    ok=verificar(arquivo,n)
    destino=Path(os.environ['RUNNER_TEMP'])/('recibo-'+str(n)+'.json')
    with destino.open('xb') as saida:saida.write(arquivo.read_bytes())
    check(verificar(destino,n)==ok,'registro')
    if ok:
        with open(os.environ['GITHUB_OUTPUT'],'a',encoding='ascii') as out:
            print('soma='+digest(destino),file=out)
            print('total='+str(len(read(destino)['casos'])),file=out)
            print('revisao='+os.environ['GITHUB_SHA'],file=out)
            print('tentativa='+os.environ['GITHUB_RUN_ID']+'.'+os.environ['GITHUB_RUN_ATTEMPT'],file=out)
    check(ok,'resultado')

def fechar():
    e=os.environ
    check(e['BASE']=='success','base')
    for n,total in [(19,'9'),(20,'8')]:
        check(e['FIM'+str(n)]=='success' and e['REV'+str(n)]==e['GITHUB_SHA']
              and e['TENT'+str(n)]==e['GITHUB_RUN_ID']+'.'+e['GITHUB_RUN_ATTEMPT']
              and e['TOTAL'+str(n)]==total and re.fullmatch('[a-f0-9]{64}',e['SOMA'+str(n)]),'fecho')
    check(e['SOMA19']!=e['SOMA20'],'registros iguais')

if __name__=='__main__':
    if sys.argv[1]=='base':identidade()
    elif sys.argv[1]=='fecho':fechar()
    elif sys.argv[1]=='recibo':receber(int(sys.argv[2]),Path(sys.argv[3]))
    else:raise ValueError('modo')
