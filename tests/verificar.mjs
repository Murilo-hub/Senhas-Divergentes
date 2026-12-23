// Conferência rápida, sem instalar nada: node tests/verificar.mjs
// Pega o erro que já derrubou o site: o script.js usar um elemento que saiu do index.html.
import { readFileSync, existsSync } from 'node:fs';
import { execFileSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';

const raiz = fileURLToPath(new URL('..', import.meta.url));
const ler = f => readFileSync(raiz + f, 'utf8');
const html = ler('index.html'), js = ler('script.js'), css = ler('style.css');
const erros = [];
const todos = (texto, re) => [...texto.matchAll(re)].map(m => m[1]);

try{ execFileSync(process.execPath, ['--check', raiz + 'script.js'], { stdio: 'pipe' }); }
catch(e){ erros.push('script.js com erro de sintaxe:\n' + e.stderr); }

const idsHtml = todos(html, /\bid="([^"]+)"/g);
const conhecidos = new Set([...idsHtml, ...todos(js, /\bid=\\?["']([\w-]+)/g)]); // do index.html ou criados pelo próprio script
for(const id of new Set(todos(js, /\$\('([\w-]+)'\)/g)))
  if(!conhecidos.has(id)) erros.push(`script.js usa $('${id}'), mas não existe id="${id}" no index.html`);
for(const id of new Set(idsHtml.filter((x, i) => idsHtml.indexOf(x) !== i))) erros.push(`id="${id}" repetido no index.html`);

const semComentarios = css.replace(/\/\*[\s\S]*?\*\//g, '');
const abre = semComentarios.split('{').length, fecha = semComentarios.split('}').length;
if(abre !== fecha) erros.push(`style.css com chaves desbalanceadas: ${abre - 1} "{" e ${fecha - 1} "}"`);

for(const [nome, texto] of Object.entries({ 'index.html': html, 'script.js': js, 'style.css': css }))
  if(/^(<{7}|>{7}) /m.test(texto)) erros.push(`${nome} tem marcas de conflito do git (<<<<<<< ou >>>>>>>)`);
for(const arq of todos(html, /(?:src|href)="(?!https?:|#|data:)([^"]+)"/g))
  if(!existsSync(raiz + arq)) erros.push(`index.html aponta para ${arq}, que não existe`);
if(/sb_secret_\w+/.test(js + html)) erros.push('chave secreta do Supabase no código: troque a chave no Supabase e tire daqui');

if(erros.length){ console.error('Problemas encontrados:\n- ' + erros.join('\n- ')); process.exit(1); }
console.log('Tudo certo com index.html, script.js e style.css.');
