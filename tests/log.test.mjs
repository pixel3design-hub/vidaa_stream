// Il livello deve filtrare davvero, e un valore sconosciuto non deve zittire tutto.
import { test } from 'node:test';
import assert from 'node:assert/strict';

async function carica(valore) {
  const vecchio = process.env.DEBUG;
  if (valore === undefined) delete process.env.DEBUG;
  else process.env.DEBUG = valore;
  // il modulo legge l'ambiente al caricamento: import fresco con query string
  const m = await import(`../log.mjs?debug=${valore}`);
  process.env.DEBUG = vecchio;
  return m;
}

function cattura() {
  const righe = [];
  const originali = { log: console.log, warn: console.warn, error: console.error };
  for (const k of Object.keys(originali)) console[k] = (...a) => righe.push(a.join(' '));
  return { righe, ripristina: () => Object.assign(console, originali) };
}

test('default: warn mostra warn ed error, non info', async () => {
  const m = await carica(undefined);
  assert.equal(m.livelloNome, 'warn');
  const c = cattura();
  m.log.info('a');
  m.log.warn('b');
  m.log.error('c');
  c.ripristina();
  assert.equal(c.righe.length, 2);
  assert.match(c.righe[0], /\[warn\] b/);
  assert.match(c.righe[1], /\[error\] c/);
});

test('DEBUG=info mostra anche info', async () => {
  const m = await carica('info');
  const c = cattura();
  m.log.info('x');
  c.ripristina();
  assert.equal(c.righe.length, 1);
  assert.match(c.righe[0], /\[info\] x/);
});

test('DEBUG=error mostra solo gli errori', async () => {
  const m = await carica('error');
  const c = cattura();
  m.log.info('x');
  m.log.warn('y');
  m.log.error('z');
  c.ripristina();
  assert.equal(c.righe.length, 1);
  assert.match(c.righe[0], /\[error\] z/);
});

test('DEBUG=none zittisce tutto', async () => {
  const m = await carica('none');
  const c = cattura();
  m.log.info('x');
  m.log.warn('y');
  m.log.error('z');
  c.ripristina();
  assert.equal(c.righe.length, 0);
});

test('valore inventato ricade su warn', async () => {
  const m = await carica('verboso');
  assert.equal(m.livelloNome, 'warn');
  assert.equal(m.livello, 2);
});

test('maiuscole accettate', async () => {
  const m = await carica('INFO');
  assert.equal(m.livelloNome, 'info');
});
