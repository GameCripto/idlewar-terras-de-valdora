// Copyright (c) 2026 Game Crypto. Todos os direitos reservados.
// Checagem única antes de publicar o Idle War (sugestão minha, aceita pelo dono, 19/12/2026): junta as
// duas travas que já rodam dentro de `npm run build:monstrinhos` — segredo vazado em arquivo público e
// arte publicada sobrescrita com o mesmo nome — num comando só, pra quem for publicar não precisar abrir
// o código do build pra saber que essas checagens existem. `npm run build:monstrinhos` já faz as duas
// sozinho; rodar `npm run check:publicacao` depois do build é só uma conferência explícita e documentada.
import { resolve } from 'node:path';
import { stat } from 'node:fs/promises';
import { assertNoAssetOverwrites } from './check-asset-overwrites.mjs';
import { assertNoPublicSecrets } from './check-public-secrets.mjs';

const root = resolve('.');
const dist = resolve(root, 'dist');

const asset = await assertNoAssetOverwrites(root, 'assets/idlewar');
process.stdout.write(`✓ Nenhuma arte sobrescrita com o mesmo nome (${asset.filesChecked} arquivo(s) em assets/idlewar/).\n`);

if (!(await stat(dist).catch(() => null))) {
  throw new Error('dist/ não existe. Rode "npm run build:monstrinhos" antes de "npm run check:publicacao".');
}
await assertNoPublicSecrets(dist);
process.stdout.write('✓ Nenhum segredo encontrado nos arquivos públicos de dist/.\n');

process.stdout.write('Checagem de publicação do Idle War: tudo certo.\n');
