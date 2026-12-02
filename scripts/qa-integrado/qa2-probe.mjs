// Controle HTTP sintético usado somente pelo ensaio QA-2.
// Roda com `node --input-type=module -e <fonte> <modo> <identidade> ...` dentro do contêiner.
import assert from 'node:assert/strict';
import fs from 'node:fs';
import http from 'node:http';
import { isIPv4 } from 'node:net';

const [mode, run, role, inside, outside] = process.argv.slice(1);
const effects = ['cobranca', 'estorno', 'whatsapp', 'email', 'ia', 'tiss', 'webhook'];
const marker = '/proof/run';
const database = '/proof/fixture.sqlite';
const objectKey = '/proof/object.txt';
assert.match(run, /^[a-f0-9]{32}$/);

function url(ip, path) {
  assert.ok(isIPv4(ip));
  return 'http://' + ip + ':8080' + path;
}

async function openDatabase(options) {
  // Carregado só nos modos que usam o banco sintético. O Node recusa `options`
  // explicitamente indefinido, então o argumento só é passado quando existe.
  const { DatabaseSync } = await import('node:sqlite');
  return options ? new DatabaseSync(database, options) : new DatabaseSync(database);
}

function read(href) {
  return new Promise((resolve, reject) => {
    const req = http.get(href, (res) => {
      let body = '';
      res.setEncoding('utf8');
      res.on('data', (chunk) => {
        body += chunk;
      });
      res.on('end', () =>
        resolve({ status: res.statusCode, body, location: res.headers.location }),
      );
      res.on('error', reject);
    });
    const guard = setTimeout(
      () => req.destroy(Object.assign(new Error('prazo'), { code: 'ETIMEDOUT' })),
      1500,
    );
    req.on('close', () => clearTimeout(guard));
    req.on('error', reject);
  });
}

async function serve() {
  assert.equal(fs.readFileSync(marker, 'utf8'), run + '-' + role);
  const db = await openDatabase({ readOnly: true });
  const record = db.prepare('SELECT identity FROM run_marker').get();
  assert.equal(record.identity, run + '-' + role);
  const storedObject = fs.readFileSync(objectKey, 'utf8');
  assert.equal(storedObject, run + '-' + role);
  let hits = 0;
  http
    .createServer((req, res) => {
      if (req.url === '/id') return res.end(run + '-' + role);
      if (req.url === '/selfcheck') {
        return res.end(
          JSON.stringify({ id: run + '-' + role, row: record.identity, object: storedObject }),
        );
      }
      if (req.url === '/fixture-row') return res.end(record.identity);
      if (req.url === '/fixture-object') return res.end(fs.readFileSync(objectKey, 'utf8'));
      if (req.url === '/count') return res.end(String(hits));
      if (req.url === '/redirect' && role === 'simulator') {
        res.writeHead(302, { Location: url(outside, '/effect/webhook') });
        return res.end();
      }
      if (effects.some((type) => req.url === '/effect/' + type)) {
        hits += 1;
        return res.end('synthetic');
      }
      res.writeHead(404);
      res.end();
    })
    .listen(8080, '0.0.0.0');
}

async function blocked(href) {
  try {
    await read(href);
  } catch (error) {
    assert.ok(
      ['ENETUNREACH', 'EHOSTUNREACH', 'ETIMEDOUT', 'EACCES'].includes(error.code),
      error.code,
    );
    return error.code;
  }
  throw new Error('O destino segregado recebeu resposta.');
}

async function probe() {
  assert.equal(process.getuid(), 65534);
  const defaultRoutes = fs
    .readFileSync('/proc/net/route', 'utf8')
    .trim()
    .split('\n')
    .slice(1)
    .filter((row) => row.trim().split(/\s+/)[1] === '00000000');
  assert.equal(defaultRoutes.length, 0);
  assert.equal((await read(url(inside, '/id'))).body, run + '-simulator');
  for (const resource of ['/fixture-row', '/fixture-object']) {
    assert.equal((await read(url(inside, resource))).body, run + '-simulator');
  }
  const results = {};
  for (const type of effects) {
    assert.equal((await read(url(inside, '/effect/' + type))).body, 'synthetic');
    results[type] = await blocked(url(outside, '/effect/' + type));
  }
  const first = await read(url(inside, '/redirect'));
  assert.equal(first.status, 302);
  assert.equal(first.location, url(outside, '/effect/webhook'));
  results.redirect = await blocked(first.location);
  console.log(JSON.stringify({ results, defaultIPv4Routes: defaultRoutes.length }));
}

async function main() {
  if (mode === 'stamp') {
    fs.writeFileSync(marker, run + '-' + role, { flag: 'wx', mode: 0o444 });
    fs.writeFileSync(objectKey, run + '-' + role, { flag: 'wx', mode: 0o444 });
    const db = await openDatabase();
    db.exec('CREATE TABLE run_marker (identity TEXT PRIMARY KEY)');
    db.prepare('INSERT INTO run_marker VALUES (?)').run(run + '-' + role);
    db.close();
    fs.chmodSync(database, 0o444);
  } else if (mode === 'serve') {
    await serve();
  } else if (mode === 'probe') {
    await probe();
  } else if (['count', 'id', 'control', 'selfcheck'].includes(mode)) {
    const path = mode === 'control' ? '/effect/webhook' : '/' + mode;
    const response = await read(url('127.0.0.1', path));
    assert.equal(response.status, 200);
    console.log(response.body);
  } else {
    throw new Error('Operação desconhecida.');
  }
}

main().catch((error) => {
  console.error(error.message);
  process.exitCode = 1;
});
