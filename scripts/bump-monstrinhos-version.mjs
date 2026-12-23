#!/usr/bin/env node
/* Avança a versão do site (ex.: 0.00.2 → 0.00.3), mantendo o nome do projeto gravado em versao.json. */
import { readFile, writeFile } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';
import { resolve } from 'node:path';

const raiz=resolve(fileURLToPath(new URL('..',import.meta.url)));
const arquivo=resolve(raiz,'monstrinhos/versao.json');
if(process.argv.length>2)throw new Error('Use sem argumentos: o script soma uma versão.');
const dados=JSON.parse(await readFile(arquivo,'utf8')),atual=dados.versao;
const m=/^(\d+)\.(\d{2})\.(\d+)$/.exec(atual);
if(!m)throw new Error('Versão inválida em monstrinhos/versao.json: '+atual);
let [maior,menor,correcao]=m.slice(1).map(Number);
if(correcao<9)correcao++;else{menor++;correcao=0;}
const proxima=`${maior}.${String(menor).padStart(2,'0')}.${correcao}`;
await writeFile(arquivo,JSON.stringify({versao:proxima,projeto:dados.projeto})+'\n');
console.log(`Versão: ${atual} → ${proxima}`);
