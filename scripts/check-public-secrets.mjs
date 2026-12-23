// Copyright (c) 2026 Game Crypto. Todos os direitos reservados.
import {readdir,readFile} from 'node:fs/promises';
import {resolve,extname,relative} from 'node:path';
import {pathToFileURL} from 'node:url';

const rules=[
 ['private-key-block',/-----BEGIN (?:RSA |EC |OPENSSH )?PRIVATE KEY-----/],
 ['aws-access-key',/\bAKIA[0-9A-Z]{16}\b/],
 ['github-token',/\b(?:gh[pousr]_[A-Za-z0-9]{30,}|github_pat_[A-Za-z0-9_]{30,})\b/],
 ['slack-token',/\bxox[baprs]-[A-Za-z0-9-]{20,}\b/],
 ['stripe-secret-key',/\bsk_(?:live|test)_[A-Za-z0-9]{16,}\b/],
 ['google-api-key',/\bAIza[0-9A-Za-z_-]{30,}\b/],
 ['openai-secret-key',/\bsk-(?:proj-|svcacct-)?[A-Za-z0-9_-]{30,}\b/],
 ['hard-coded-secret-assignment',/\b(?:api[_-]?key|client[_-]?secret|webhook[_-]?secret|private[_-]?key|jwt[_-]?secret|database[_-]?url|password)\b\s*[:=]\s*(["'`])[^"'`\r\n]{20,}\1/i]
];
const publicTextExtensions=new Set(['.html','.js','.mjs','.css','.json','.map','.txt','.xml','.webmanifest']);

export async function assertNoPublicSecrets(root=resolve('dist')){
 const findings=[];
 async function visit(directory){
  for(const entry of await readdir(directory,{withFileTypes:true})){
   const path=resolve(directory,entry.name);
   if(entry.isDirectory()){await visit(path);continue;}
   if(!entry.isFile()||!publicTextExtensions.has(extname(entry.name).toLowerCase()))continue;
   const content=await readFile(path,'utf8');
   for(const [rule,pattern] of rules)if(pattern.test(content))findings.push(`${relative(root,path)} (${rule})`);
  }
 }
 await visit(root);
 if(findings.length)throw new Error('Possible secrets found in browser-delivered files:\n'+findings.join('\n'));
 return {filesScanned:true,findings:0};
}

if(process.argv[1]&&import.meta.url===pathToFileURL(resolve(process.argv[1])).href){
 const root=resolve(process.argv[2]||'dist');
 const result=await assertNoPublicSecrets(root);
 process.stdout.write(`Public asset secret scan passed (${root}).\n`);
}
