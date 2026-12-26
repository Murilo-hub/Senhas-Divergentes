// Abre o painel num navegador, carrega a base fictícia e passa por todas as abas.
// Uso: cd tests && npm ci && npx playwright install chromium && npm test
// Não acessa a internet nem o banco do time: todo endereço externo é bloqueado.
import { createServer } from 'node:http';
import { readFile } from 'node:fs/promises';
import { extname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import assert from 'node:assert/strict';
import { chromium } from 'playwright';

const raiz = fileURLToPath(new URL('..', import.meta.url));
const TIPOS = { '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css', '.png': 'image/png' };
const servidor = createServer(async (req, res) => {
  const arq = req.url === '/' ? 'index.html' : req.url.slice(1);
  try{ const corpo = await readFile(join(raiz, arq)); res.writeHead(200, { 'Content-Type': TIPOS[extname(arq)] || 'text/plain' }).end(corpo); }
  catch{ res.writeHead(404).end(); }
});
await new Promise(ok => servidor.listen(0, '127.0.0.1', ok));
const endereco = `http://127.0.0.1:${servidor.address().port}/`;

const navegador = await chromium.launch();
try{
  const pagina = await navegador.newPage({ locale: 'pt-BR', timezoneId: 'America/Sao_Paulo' });
  const erros = [];
  pagina.on('pageerror', e => erros.push(e.message));
  await pagina.route(url => !url.href.startsWith(endereco), rota => rota.abort());
  await pagina.clock.setFixedTime(new Date('2026-12-10T15:00:00-03:00')); // a base de exemplo vai até este dia
  await pagina.goto(endereco);
  await pagina.locator('#estadoVazio').waitFor({ state: 'visible' });

  await pagina.setInputFiles('#arq', join(raiz, 'exemplos/base-exemplo.csv'));
  await pagina.waitForFunction(() => document.getElementById('aviso').textContent.includes('NFs com divergência'));
  const aviso = await pagina.locator('#aviso').textContent();
  assert.match(aviso, /48 NFs com divergência/);
  assert.match(aviso, /6 em aberto, 38 resolvidas, 4 recusadas/);

  for(const aba of ['painel', 'base', 'categorias', 'ia', 'ajuda']){
    await pagina.click(`.tab[data-aba="${aba}"]`);
    assert.ok(await pagina.locator('#aba-' + aba).isVisible(), `a aba ${aba} não abriu`);
  }

  await pagina.click('.tab[data-aba="base"]');
  assert.equal(await pagina.locator('#corpo tr').count(), 48);
  await pagina.selectOption('#fSit', 'abertas');
  await pagina.waitForFunction(() => document.querySelectorAll('#corpo tr').length === 6);

  await pagina.click('.tab[data-aba="ia"]');
  await pagina.fill('#aiQ', 'Qual o motivo da divergência da senha 900147?');
  await pagina.click('#aiGo');
  assert.match(await pagina.locator('#aiOut').textContent(), /900147/);

  assert.deepEqual(erros, [], 'erros de JavaScript na página');
  console.log('Painel abriu, leu a base de exemplo e passou por todas as abas.');
} finally { await navegador.close(); servidor.close(); }
