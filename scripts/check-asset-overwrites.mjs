// Copyright (c) 2026 Game Crypto. Todos os direitos reservados.
// Regra da Bíblia do Idle War (item 15, pedido do dono, 19/12/2026): nunca substituir o arquivo de uma
// arte já publicada mantendo o mesmo nome — assets/idlewar/ não tem trava de cache (de propósito, para
// carregar rápido), então sobrescrever o mesmo nome pode deixar a arte antiga presa em cache por um
// tempo, mesmo com o jogo atualizado. Este script confere, antes de cada build/publicação, se algum
// arquivo já publicado em assets/idlewar/ teve o CONTEÚDO trocado mantendo o MESMO NOME (comparando o
// hash do blob do último commit com o arquivo atual) — se achar, a publicação deve parar e o arquivo
// deve subir com um nome novo em vez de regravar o antigo.
import { execFileSync } from 'node:child_process';
import { resolve, relative } from 'node:path';
import { pathToFileURL } from 'node:url';

export async function assertNoAssetOverwrites(root = resolve('.'), pasta = 'assets/idlewar') {
  let listagem;
  try {
    listagem = execFileSync('git', ['ls-tree', '-r', 'HEAD', '--', pasta], { cwd: root, encoding: 'utf8' });
  } catch {
    // sem commit ainda (repositório novo) ou git indisponível: nada publicado antes, nada para comparar.
    return { filesChecked: 0, overwritten: [] };
  }
  const overwritten = [];
  let filesChecked = 0;
  for (const linha of listagem.split('\n')) {
    if (!linha.trim()) continue;
    // formato: "<modo> blob <sha>\t<caminho>"
    const [info, caminho] = linha.split('\t');
    const shaAntigo = info.split(' ')[2];
    if (!caminho || !shaAntigo) continue;
    filesChecked++;
    let shaAtual;
    try {
      shaAtual = execFileSync('git', ['hash-object', caminho], { cwd: root, encoding: 'utf8' }).trim();
    } catch {
      // arquivo foi apagado no working tree: não é uma troca de conteúdo, é remoção — não é o caso que a regra cobre.
      continue;
    }
    if (shaAtual !== shaAntigo) overwritten.push(relative(root, resolve(root, caminho)));
  }
  if (overwritten.length) {
    throw new Error(
      'Arte(s) publicada(s) sobrescrita(s) com o MESMO nome de arquivo (regra 15 da Bíblia do Idle War):\n'
      + overwritten.map(f => ' - ' + f).join('\n')
      + '\nSuba essa arte com um nome de arquivo novo (ex.: sufixo -v2) e atualize as referências no código, em vez de regravar o arquivo antigo — ele não tem trava de cache e pode ficar preso no navegador/Cloudflare dos jogadores.'
    );
  }
  return { filesChecked, overwritten };
}

if (process.argv[1] && import.meta.url === pathToFileURL(resolve(process.argv[1])).href) {
  const root = resolve(process.argv[2] || '.');
  const resultado = await assertNoAssetOverwrites(root);
  process.stdout.write(`Checagem de arte sobrescrita passou (${resultado.filesChecked} arquivo(s) conferido(s) em assets/idlewar/).\n`);
}
