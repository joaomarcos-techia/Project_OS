

import { createHmac } from 'node:crypto';
import { readFileSync } from 'node:fs';
import http from 'node:http';

const env = Object.fromEntries(
  readFileSync(process.argv[2], 'utf8')
    .split('\n')
    .filter((line) => line.includes('='))
    .map((line) => [line.slice(0, line.indexOf('=')), line.slice(line.indexOf('=') + 1).trim()]),
);
const b64 = (value) => Buffer.from(JSON.stringify(value)).toString('base64url');
const now = Math.floor(Date.now() / 1000);
const head = `${b64({ alg: 'HS256', typ: 'JWT' })}.${b64({ role: 'service_role', iss: 'c9-local', iat: now, exp: now + 600 })}`;
const api = `${head}.${createHmac('sha256', env.C9_API_JWT_SECRET).update(head).digest('base64url')}`;

const response = await fetch('http://127.0.0.1:55715/api/tenants/c9local', {
  method: 'PUT',
  headers: { authorization: `Bearer ${api}`, 'content-type': 'application/json' },
  body: JSON.stringify({
    tenant: {
      db_host: 'qoro-c9-db',
      db_port: 5432,
      db_database: 'postgres',
      ip_version: 'auto',
      require_user: false,

      auth_query:
        'SELECT rolname, rolpassword FROM pg_authid WHERE rolname=$1 AND rolcanlogin AND (rolvaliduntil IS NULL OR rolvaliduntil > now());',
      upstream_ssl: false,
      enforce_ssl: false,
      default_pool_size: 15,
      default_max_clients: 200,
      users: [
        {
          db_user: 'postgres',
          db_password: env.C9_DB_PASSWORD,
          pool_size: 15,
          mode_type: 'transaction',
          is_manager: true,
        },
      ],
    },
  }),
});
console.log('tenant', response.status);
if (!response.ok) {
  console.log((await response.text()).slice(0, 400));
  process.exit(1);
}

import { controle } from '../janelas.mjs';
import { ler } from '../arquivos.mjs';
import {proxy5xx} from '../observacoes.mjs';
const decidir=controle(process.env.QORO_LAB_DIR);
const diario=process.env.QORO_DIARIO;
const interromper=(reply,status)=>reply.writeHead(status, {'content-type':'application/json'})
  .end('{"msg":"indisponibilidade do laboratório"}');
http.createServer((request, reply) => {
    const enviar=reply.writeHead;
    reply.writeHead=function(status,...args){
      proxy5xx(process.env.QORO_SAIDA_PROXY,process.env.QORO_LAB_DIR,'servicos',request.method,request.url,status);
      return enviar.call(this,status,...args);
    };
    if (request.url.startsWith('/storage/')) {
      request.resume();
      const r=ler(process.env.QORO_LAB_DIR,diario,env.C9_JWT_SECRET,request.method,request.url,request.headers);
      if(r.status!==200) return interromper(reply,r.status);
      reply.writeHead(200,{'content-type':r.tipo??'application/octet-stream','cache-control':'no-store'});
      return reply.end(r.bytes);
    }
    const route=request.url.replace(/^\/auth\/v1/, '') || '/';
    const d=decidir(request.method,route);
    if(d.falha){ request.resume(); return interromper(reply,d.falha); }
    const upstream = http.request(
      { host: '127.0.0.1', port: 55712, method: request.method, path: route, headers: request.headers },
      (answer) => {
        if(d.recebida?.(answer.statusCode)){ answer.resume(); return interromper(reply,502); }
        reply.writeHead(answer.statusCode, answer.headers);
        answer.pipe(reply);
      },
    );
    upstream.on('error', () => reply.headersSent?reply.destroy():reply.writeHead(502).end());
    request.pipe(upstream);
  })
  .listen(55713, '127.0.0.1', () => console.log('auth em http://127.0.0.1:55713/auth/v1'));
