"""Aquisição e compilação em diretório exclusivo da execução."""
from __future__ import annotations
import acoes
import base64
import hashlib
import hmac
import json
import os
from pathlib import Path
import secrets
import subprocess
import time
from urllib.parse import urlunsplit
from lab import APP, ENV, HERE, OPS, P, TREE, IMAGES, RECEIPT, STOP_FREE, check, cli, digest, free, read, write

def gravar_servicos(pasta:Path,dados:dict[str,str]):
    def arquivo(nome,**env):
        with (pasta/(nome+'.env')).open('x',encoding='ascii') as f:
            for k,v in env.items():
                check(v and not any(c in v for c in '\r\n\x00'),'parâmetro')
                f.write(k+'='+v+'\n')
    def local(protocolo,papel,chave,banco,extra=''):
        credencial=papel+':'+dados[chave]
        return urlunsplit((protocolo,credencial+'@qoro-c9-db:5432','/'+banco,extra,''))
    arquivo('banco',POSTGRES_PASSWORD=dados['C9_DB_PASSWORD'])
    arquivo('auth',GOTRUE_DB_DATABASE_URL=local('postgres','supabase_auth_admin','C9_AUTH_ADMIN_PASSWORD','postgres','search_path=auth'),
            GOTRUE_JWT_SECRET=dados['C9_JWT_SECRET'])
    arquivo('pool',DATABASE_URL=local('ecto','postgres','C9_DB_PASSWORD','_supavisor'),
            SECRET_KEY_BASE=dados['C9_SECRET_KEY_BASE'],VAULT_ENC_KEY=dados['C9_VAULT_ENC_KEY'],
            API_JWT_SECRET=dados['C9_API_JWT_SECRET'],METRICS_JWT_SECRET=dados['C9_API_JWT_SECRET'])

def parametros()->dict[str,str]:
    for d in (OPS,OPS/'caixa'):
        d.mkdir(mode=0o700)
    dados={'C9_'+k:secrets.token_hex(32) for k in ('DB_PASSWORD','RUNTIME_PASSWORD','AUTH_ADMIN_PASSWORD',
        'JWT_SECRET','PARTNER_LOGIN_SECRET','SECRET_KEY_BASE','API_JWT_SECRET')}
    dados['C9_VAULT_ENC_KEY']=secrets.token_hex(16)
    for k in ('CRYPTO_KEY','CRYPTO_SALT'):
        dados['C9_'+k]=base64.b64encode(secrets.token_bytes(32)).decode()
    gravar_servicos(OPS,dados)
    (OPS/'runtime.env').write_text(''.join(k+'='+v+'\n' for k,v in dados.items()),encoding='ascii')
    subprocess.run(['openssl','req','-nodes','-newkey','rsa:2048','-x509','-days','1','-subj','/CN=localhost',
                    '-addext','subjectAltName=IP:127.0.0.1,DNS:localhost','-keyout','tls.key','-out','tls.crt'],
                   cwd=OPS,env=ENV,check=True,timeout=20)
    # Os arquivos são montados individualmente no intermediário, fora do diretório privado.
    for f in ('tls.key','tls.crt'):(OPS/f).chmod(0o644)
    return dados

def anonimo(chave:str)->str:
    def b(v):return base64.urlsafe_b64encode(v).decode().rstrip('=')
    def codificar(v):return b(json.dumps(v,separators=(',',':')).encode())
    agora=int(time.time())
    valor=codificar(dict(alg='HS256',typ='JWT'))+'.'+codificar(dict(role='anon',iss='c9-local',iat=agora,exp=agora+172800))
    return valor+'.'+b(hmac.digest(chave.encode(),valor.encode(),'sha256'))

def adquirir():
    check(os.umask(0o077)==0o077,'proteção')
    check(cli('git','rev-parse','HEAD')==P and cli('git','rev-parse','HEAD^{tree}')==TREE,'base')
    check(free()>STOP_FREE and not cli('git','status','--porcelain'),'árvore')
    for imagem in IMAGES:
        subprocess.run(['docker','pull',imagem],cwd=APP,check=True,timeout=240,env=ENV)
    dados=parametros()
    env=dict(ENV,CI='true',NODE_OPTIONS='--max-old-space-size=4096',
             NEXT_PUBLIC_SUPABASE_URL='http://127.0.0.1:55713',
             NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY=anonimo(dados['C9_JWT_SECRET']),
             DATABASE_URL='postgresql://postgres@127.0.0.1:55711/postgres')
    check(read(APP/'package.json')['scripts']['build']=='next build --webpack','build')
    antes=cli('git','rev-parse','HEAD')
    subprocess.run(['pnpm','build'],cwd=APP,env=env,check=True,timeout=1800)
    depois=cli('git','rev-parse','HEAD')
    check(antes==depois==P and not cli('git','status','--porcelain'),'build')
    arquivos={n:digest(APP/'.next'/n) for n in read(HERE/'plano.json')['artefatos']}
    tabela=acoes.derivar(APP,arquivos[acoes.MANIFESTO])
    write(RECEIPT,dict(headBefore=antes,headAfter=depois,tree=TREE,exit=0,artifacts=arquivos,
                       tabelaAcoes=tabela['sha256']))
if __name__=='__main__':adquirir()
