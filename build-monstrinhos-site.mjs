// Site do staging: fonte única em monstrinhos/ (nome da pasta e do comando preservados para reaproveitar o serviço).
import { rm, mkdir, cp, readFile, writeFile } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';
import path from 'node:path';
import { execFileSync } from 'node:child_process';
import { assertNoPublicSecrets } from './scripts/check-public-secrets.mjs';
import { assertNoAssetOverwrites } from './scripts/check-asset-overwrites.mjs';
const root = path.dirname(fileURLToPath(import.meta.url));
const origem = path.join(root, 'monstrinhos');
const dist = path.join(root, 'dist');
const {versao} = JSON.parse(await readFile(path.join(origem,'versao.json'),'utf8'));
if (!/^\d+\.\d{2}\.\d+$/.test(versao)) throw new Error('Versão inválida');
// dono, 17/12/2026: o aviso de atualização do jogo só aparece quando o número de versão sobe.
// Já aconteceu duas vezes de mexer no jogo e esquecer de subir a versão, e o aviso simplesmente
// não aparecia para ninguém. A partir de agora o build recusa se o número não mudou desde o
// último commit (comparando com a versão que já está no histórico do git).
try {
 const anterior = execFileSync('git', ['show', 'HEAD~1:monstrinhos/versao.json'], { cwd: root, encoding: 'utf8' });
 const versaoAnterior = JSON.parse(anterior).versao;
 if (versaoAnterior === versao) {
  throw new Error('monstrinhos/versao.json: a versão ('+versao+') é igual à do último commit. Suba o número (ex.: '+versao+' -> próximo patch) antes de buildar, senão o aviso de atualização não aparece para os jogadores.');
 }
} catch (e) {
 if (e instanceof Error && e.message.includes('é igual à do último commit')) throw e;
 // sem commit anterior (repositório novo) ou git indisponível: segue sem bloquear.
}
// regra 15 da Bíblia do Idle War (pedido do dono, 19/12/2026): assets/idlewar/ não tem trava de cache,
// então trocar uma arte já publicada sobrescrevendo o mesmo nome de arquivo pode deixar a versão antiga
// presa em cache por um tempo. O build recusa se achar algum arquivo já publicado com o conteúdo trocado
// mantendo o mesmo nome — suba com nome novo em vez de regravar o antigo.
await assertNoAssetOverwrites(root, 'assets/idlewar');
const html = (await readFile(path.join(origem,'index.html'),'utf8')).replaceAll('__IDLEWAR_VERSION__',versao);
if (!html.includes('name="game-version" content="'+versao+'"')) throw new Error('Fonte do site inválida: falta a meta game-version');
await rm(dist,{recursive:true,force:true});
await mkdir(dist,{recursive:true});
await writeFile(path.join(dist,'index.html'),html);
await cp(path.join(origem,'versao.json'),path.join(dist,'versao.json'));
await cp(path.join(root,'game-update-notice.js'),path.join(dist,'game-update-notice.js'));
// jogo novo (17/12/2026): regras.js + jogo.js, e só as artes leves de assets/idlewar (geradas por scripts/artes/prepara_web.py)
for (const f of ['regras.js','jogo.js','comandante-animacao.js']) await cp(path.join(origem,f),path.join(dist,f));
await cp(path.join(root,'assets','idlewar'),path.join(dist,'assets','idlewar'),{recursive:true});
// Painel ADM (dono, 23/12/2026): página estática separada do jogo, não participa do versionamento do jogo.
await cp(path.join(root,'admin.html'),path.join(dist,'admin.html'));
// O Idle War é publicado somente na raiz; aliases antigos de outras rotas não entram no deploy.
await assertNoPublicSecrets(dist);
console.log('Site '+versao+': build pronto em dist/.');
