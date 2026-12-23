// Copyright (c) 2026 Game Crypto. Todos os direitos reservados.
const tipoAtualizador=document.querySelector('meta[name="game-updater"]')?.content;
const isAntiAtaqueUpdater=tipoAtualizador==='anti-ataque';
const usesNumericVersion=isAntiAtaqueUpdater||tipoAtualizador==='monstrinhos';
const numericGameName=isAntiAtaqueUpdater?'Anti-Ataque':'Idle War';
const validGamePage=value=>typeof value==='string'&&/^[a-z0-9_-]+\.html$/i.test(value);
const declaredPageName=document.querySelector('meta[name="game-page"]')?.content;
const pathPageName=location.pathname.split('/').filter(Boolean).pop();
// Page URLs can be malformed in stale sessions. Never turn a missing/invalid
// basename into a literal "undefined" update destination.
const pageName=validGamePage(declaredPageName)?declaredPageName:validGamePage(pathPageName)?pathPageName:'mundo-aberto.html';
// Aviso de atualização em todas as páginas do jogo (21/11/2026, pedido do proprietário): Fazenda Básica, Mundo do Boss,
// Aventura e qualquer página nova. Ficam de fora só as páginas fora do jogo (entrada, cadastro, admin e textos legais).
const noUpdatePages=new Set(['index.html','entrar.html','cadastro.html','admin.html','termos.html','privacidade.html','parceiros.html']);
const gameUpdatePages={has:name=>validGamePage(name)&&!noUpdatePages.has(name)};
// Qualquer atualização volta à Fazendinha Nova, não à ilha da Fazenda Base.
const updateDestinationPage='previa-fazendinha.html';
function canonicalGameUrl(version){const u=new URL('/'+pageName,location.origin);u.search=location.search;if(version)u.searchParams.set('v',version);return u.href}
function releaseGameUrl(version){const u=new URL('/game-release/'+encodeURIComponent(version)+'/'+encodeURIComponent(updateDestinationPage),location.origin);u.searchParams.set('v',version);return u.href}
function comparableSearch(search){const params=new URLSearchParams(search);params.delete('v');return params.toString()}
if(location.pathname.includes('/_game-releases/')){location.replace(canonicalGameUrl(''))}
let justUpdated=false; // precisa existir antes do aviso 'Jogo atualizado' (senão o script para ali)
const pageVersion=document.querySelector('meta[name="game-version"]')?.content||'';
const pageRelease=document.querySelector('meta[name="game-release"]')?.content||'';
function parseMonstrinhosVersion(value){const pattern=isAntiAtaqueUpdater?/^\d+\.\d{1,2}\.\d+$/:/^\d+\.\d{2}\.\d+$/;if(typeof value!=='string'||!pattern.test(value))return null;return value.split('.').map(Number)}
function compareMonstrinhosVersions(a,b){const left=parseMonstrinhosVersion(a),right=parseMonstrinhosVersion(b);if(!left||!right)return null;for(let i=0;i<left.length;i++){if(left[i]!==right[i])return left[i]>right[i]?1:-1}return 0}
function monstrinhosUpdateUrl(version){const url=new URL('/index.html',location.origin);url.searchParams.set('v',version);return url.href}
// An old tab can still build the retired update URL itself. Its target is the
// current release tree, so normalize only that versioned legacy route here.
const legacyUpdateBaseTarget=/^\/game-release\/[a-f0-9]{20}\/mundo-aberto\.html$/i.test(location.pathname)&&new URLSearchParams(location.search).get('abrir')==='base';
if(legacyUpdateBaseTarget&&pageVersion)location.replace(releaseGameUrl(pageVersion));
 const seenKey=isAntiAtaqueUpdater?'anti-ataque-update-seen-version':usesNumericVersion?'monstrinhos-update-seen-version':'antattack-update-seen-version',acceptedKey=isAntiAtaqueUpdater?'anti-ataque-update-accepted-version':usesNumericVersion?'monstrinhos-update-accepted-version':'antattack-update-accepted-version';const storageGet=k=>{try{return localStorage.getItem(k)}catch{return null}};const storageSet=(k,v)=>{try{localStorage.setItem(k,v)}catch{}};const sessionGet=k=>{try{return sessionStorage.getItem(k)}catch{return null}};const sessionSet=(k,v)=>{try{sessionStorage.setItem(k,v)}catch{}};
const viewKey=isAntiAtaqueUpdater?'anti-ataque-update-view-v1':usesNumericVersion?'monstrinhos-game-update-view-v1':'antattack-game-update-view-v1',dismissKeyPrefix=isAntiAtaqueUpdater?'anti-ataque-update-dismissed:':usesNumericVersion?'monstrinhos-game-update-dismissed:':'antattack-game-update-dismissed:';
if(gameUpdatePages.has(pageName)||usesNumericVersion){
 const styles=document.createElement('style');
 styles.textContent=`.game-update-notice{position:fixed;inset:50% auto auto 50%;transform:translate(-50%,-50%);width:min(390px,calc(100vw - 20px));max-height:min(48dvh,420px);padding:0;overflow:auto;border:2px solid #eacb78;border-radius:20px;background:linear-gradient(160deg,#f7fbff,#e6efff 66%,#d6e2fa);color:#20355f;box-shadow:0 14px 44px #07132299,inset 0 2px #fff;z-index:2147483647}.game-update-notice::backdrop{background:transparent}.game-update-close{position:absolute;z-index:2;top:8px;right:9px;display:grid;width:30px;height:30px;place-items:center;border:1px solid #ffffff99;border-radius:50%;background:#173c78aa;color:#fff;font:700 22px/1 system-ui,sans-serif;cursor:pointer}.game-update-header{display:flex;align-items:center;gap:10px;padding:12px 48px 12px 14px;background:linear-gradient(180deg,#4f9dff,#2865d2);color:#fff;box-shadow:inset 0 1px #ffffff88,0 3px 8px #15376155}.game-update-icon{display:grid;flex:0 0 36px;width:36px;height:36px;place-items:center;border:1px solid #fff9;border-radius:12px;background:linear-gradient(145deg,#fff7c9,#ffcc56);color:#80521d;font-size:22px;font-weight:1000;box-shadow:0 3px 0 #9b762c,0 0 15px #ffdf72aa}.game-update-header small{display:block;margin-bottom:3px;color:#e9f3ff;font-size:9px;font-weight:900;letter-spacing:.16em}.game-update-header h2{margin:0;color:#fff;font:800 18px/1.1 system-ui,sans-serif}.game-update-content{padding:14px}.game-update-content p{margin:0;color:#455b83;font:600 12px/1.45 system-ui,sans-serif}.game-update-content strong{color:#203d74}.game-update-progress{display:none;align-items:center;gap:9px;margin-top:12px;padding:9px 11px;border:1px solid #b8ccec;border-radius:11px;background:#f5f8ff;color:#38547e;font:750 11px system-ui,sans-serif}.game-update-notice.is-waiting .game-update-progress{display:flex}.game-update-spinner{width:16px;height:16px;flex:0 0 16px;border:2px solid #a7bcdf;border-top-color:#3474df;border-radius:50%;animation:game-update-spin .8s linear infinite}.game-update-actions{display:grid;grid-template-columns:1fr 1fr;gap:8px;margin-top:14px}.game-update-actions button{min-height:40px;padding:8px 10px;border:1px solid #b6c8e6;border-radius:11px;background:linear-gradient(180deg,#fff,#eaf1ff);color:#334c77;font:850 11px system-ui,sans-serif;cursor:pointer;box-shadow:0 3px 0 #c4d2e7}.game-update-actions .game-update-accept{border-color:#f7db7a;background:linear-gradient(180deg,#ffe87e,#ffb61d);color:#49340d;box-shadow:0 4px 0 #d18412,0 0 16px #ffd75c55}.game-update-actions button:hover{filter:brightness(1.04)}.game-update-actions button:focus-visible{outline:3px solid #3979df;outline-offset:2px}.game-update-actions button:disabled{opacity:.65;cursor:wait}@keyframes game-update-spin{to{transform:rotate(360deg)}}@media(max-width:430px){.game-update-notice{inset:50% auto auto 50%;width:min(390px,calc(100vw - 16px));max-height:44dvh;transform:translate(-50%,-50%);border-radius:16px}.game-update-header{padding:10px 44px 10px 12px}.game-update-content{padding:12px}.game-update-actions{grid-template-columns:1fr 1fr}.game-update-actions button{min-height:38px}}@media(prefers-reduced-motion:reduce){.game-update-spinner{animation:none}}`;
 document.head.append(styles);
 const reminderStyles=document.createElement('style');
 reminderStyles.textContent='.game-update-reminder{position:fixed;left:50%;top:max(12px,env(safe-area-inset-top));bottom:auto;transform:translateX(-50%);z-index:2147483647;display:flex;align-items:center;gap:8px;min-height:42px;max-width:calc(100vw - 24px);padding:9px 16px;border:1px solid #f3d66e;border-radius:999px;background:linear-gradient(180deg,#ffe887,#ffb623);color:#49340d;font:850 13px/1.2 system-ui,sans-serif;box-shadow:0 4px 0 #bc7c16,0 8px 24px #07132266;cursor:pointer}.game-update-reminder[hidden]{display:none}.game-update-reminder:hover{filter:brightness(1.04)}.game-update-reminder:focus-visible{outline:3px solid #3979df;outline-offset:3px}@media(max-width:430px){.game-update-reminder{width:calc(100vw - 24px);justify-content:center;min-height:40px;padding:8px 12px;font-size:12px}}';
 document.head.append(reminderStyles);

 const dialog=document.createElement('dialog');dialog.className='game-update-notice';dialog.setAttribute('aria-labelledby','game-update-title');
 dialog.innerHTML='<button type="button" class="game-update-close" aria-label="Fechar aviso de atualização">×</button><header class="game-update-header"><span class="game-update-icon" aria-hidden="true">↻</span><span><small>ATUALIZAÇÃO DISPONÍVEL</small><h2 id="game-update-title">Tem novidade no jogo</h2></span></header><section class="game-update-content"><p>Uma nova versão do jogo já está pronta. Atualize para carregar as melhorias. <strong>Seu progresso salvo permanece na conta.</strong></p><div class="game-update-progress" role="status"><span class="game-update-spinner" aria-hidden="true"></span><span class="game-update-progress-copy">Concluindo sua ação com segurança…</span></div><div class="game-update-actions"><button type="button" class="game-update-accept">Atualizar agora</button><button type="button" class="game-update-later">Continuar jogando</button></div></section>';
 document.body.append(dialog);
 const reminder=document.createElement('button');reminder.type='button';reminder.className='game-update-reminder';reminder.hidden=true;reminder.setAttribute('aria-label','Abrir aviso e atualizar o jogo');reminder.textContent='↻  Atualização disponível · Atualizar';document.body.append(reminder);
 // Aviso de "jogo atualizado": aparece uma vez por versão nova, mesmo para quem já recarregou.
 // Guarda a versão que o jogador CONFIRMOU ter visto (ao fechar o aviso), não a carregada.
 // Assim cada versão nova aparece uma vez, mesmo para quem já tinha recarregado a página.
 const ackKey=isAntiAtaqueUpdater?'anti-ataque-update-ack-release':usesNumericVersion?'monstrinhos-game-ack-release':'antattack-game-ack-release',ackVersionKey=isAntiAtaqueUpdater?'anti-ataque-update-ack-version':usesNumericVersion?'monstrinhos-game-ack-version':'antattack-game-ack-version';
 let ackRelease=null,ackVersion=null;try{ackRelease=localStorage.getItem(ackKey);ackVersion=localStorage.getItem(ackVersionKey)}catch{}
 const acknowledge=(release,version)=>{try{if(release)localStorage.setItem(ackKey,release);if(version)localStorage.setItem(ackVersionKey,version)}catch{}};
 // Página que acabou de ser aberta pelo botão Atualizar (endereço com v=versão): já está atualizada, não repete o aviso.
 const openedFromUpdate=new URLSearchParams(location.search).get('v')===pageVersion;
 if(openedFromUpdate)acknowledge(pageRelease,pageVersion);
 const accept=dialog.querySelector('.game-update-accept'),later=dialog.querySelector('.game-update-later'),close=dialog.querySelector('.game-update-close'),progress=dialog.querySelector('.game-update-progress-copy'),actions=dialog.querySelector('.game-update-actions'),contentCopy=dialog.querySelector('.game-update-content p');
 // Atualização automática (pedido do proprietário, 28/11/2026): ao detectar versão nova, o jogo se atualiza
 // sozinho, mostrando uma mensagem clara de "Atualizando o jogo…", sem exigir clique. Se a atualização
 // automática falhar, volta para o aviso manual (com os botões) para o jogador tentar de novo ou continuar.
 // Auditoria de 20/12/2026 (pedido do dono: "essa atualização não está funcionando... faça uma auditoria
 // para resolver isso, eu quero resolvido"): em 29/11/2026 isso tinha sido trocado para manual a pedido
 // do próprio dono, mas o efeito prático é que quem não clica em "Atualizar agora" (ou fecha/ignora o
 // aviso) continua rodando o JS antigo na aba indefinidamente — foi exatamente isso que fez os fixes de
 // vida do comandante publicados antes parecerem "não resolvidos" em testes seguidos na mesma aba sem
 // recarregar. Nessa data tinha sido trocado para automático por causa disso.
 // Correção de 22/12/2026 (pedido do dono, de novo, sem ambiguidade: "Eu não te pedi para deixar nada
 // automático. Eu quero clicar lá e fazer a atualização."): volta pra MANUAL. O aviso/lembrete aparece
 // sozinho assim que a versão nova sobe (checagem a cada 5s já existente, sem precisar de F5/Ctrl+Shift+R),
 // mas só atualiza quando o jogador clica em "Atualizar agora" no aviso ou no lembrete flutuante.
 const AUTO_UPDATE=false;let autoStartedFor='';
 let discoveredVersion='',discoveredRelease='',checking=false,updating=false;
 function dismissed(version){try{return sessionStorage.getItem(dismissKeyPrefix+version)==='1'}catch{return false}}
 let updateController=null,updateTimeout=0,retryTimer=0;
 function resetUpdate(message=''){if(updateTimeout)clearTimeout(updateTimeout);updateTimeout=0;if(retryTimer)clearTimeout(retryTimer);retryTimer=0;updateController?.abort();updateController=null;updating=false;dialog.classList.remove('is-waiting');accept.disabled=false;later.disabled=false;later.textContent='Continuar jogando';if(actions)actions.hidden=false;const eyebrow=dialog.querySelector('.game-update-header small'),title=dialog.querySelector('#game-update-title');if(eyebrow)eyebrow.textContent='ATUALIZAÇÃO DISPONÍVEL';if(title)title.textContent='Tem novidade no jogo';if(contentCopy)contentCopy.textContent='Uma nova versão do jogo já está pronta. Atualize para carregar as melhorias. Seu progresso salvo permanece na conta.';if(message){progress.textContent=message;if(isAntiAtaqueUpdater&&contentCopy)contentCopy.textContent=message;}}
 function showUpdate(){if(!discoveredVersion)return;if(!dialog.open){try{dialog.show()}catch{return}}if(dialog.open)sessionSet(seenKey,discoveredVersion)}
 function dismiss(){resetUpdate();try{sessionStorage.setItem(dismissKeyPrefix+discoveredVersion,'1')}catch{}dialog.close()}
 reminder.addEventListener('click',showUpdate);
 later.addEventListener('click',()=>{
  if(updating){resetUpdate();return}
  dismiss();
 });
 close.addEventListener('click',dismiss);
 dialog.addEventListener('cancel',event=>{event.preventDefault();dismiss()});
 async function updateNow(attempt=1){
  if(justUpdated){acknowledge(pageRelease,pageVersion);location.assign(usesNumericVersion?monstrinhosUpdateUrl(pageVersion):releaseGameUrl(pageVersion));return}
  if(updating)return;updating=true;dialog.classList.add('is-waiting');accept.disabled=true;later.textContent='Cancelar';later.disabled=false;
  // Espera gravações pendentes e valida a página exclusiva da versão antes de navegar.
  try{
   const waitStartedAt=Date.now(),pendingWrites=()=>Number(window[usesNumericVersion?'__monstrinhosPendingWrites':'__antattackPendingWrites']||0);
   while(pendingWrites()>0&&Date.now()-waitStartedAt<8000){if(!updating)return;progress.textContent='Concluindo sua ação com segurança…';await new Promise(resolve=>setTimeout(resolve,180))}
   if(!updating)return;
   if(pendingWrites()>0)throw new Error('Ainda há uma ação sendo salva. Aguarde a conclusão e tente atualizar novamente.');
   const target=usesNumericVersion?monstrinhosUpdateUrl(discoveredVersion):releaseGameUrl(discoveredVersion);updateController=new AbortController();const probeTimeout=setTimeout(()=>updateController?.abort(),10000);let html='';
   try{const response=await fetch(target,{cache:'no-store',credentials:'same-origin',signal:updateController.signal,headers:{'cache-control':'no-cache','pragma':'no-cache'}});if(!response.ok)throw new Error('A página nova não respondeu.');html=await response.text()}finally{clearTimeout(probeTimeout)}
   const updateDocument=new DOMParser().parseFromString(html,'text/html');
   const documentVersion=updateDocument.querySelector('meta[name="game-version"]')?.content,documentPage=updateDocument.querySelector('meta[name="game-page"]')?.content;
   if(usesNumericVersion?(documentVersion!==discoveredVersion||(isAntiAtaqueUpdater&&updateDocument.querySelector('meta[name="game-updater"]')?.content!=='anti-ataque')):(documentVersion!==discoveredVersion||documentPage!==updateDestinationPage))throw new Error(usesNumericVersion?'A versão atualizada do '+numericGameName+' ainda não respondeu.':'A Fazendinha Nova ainda não respondeu.');
   if(!updating)return;
   // Só registra que a versão foi aceita depois de validar a página destino.
   storageSet(acceptedKey,discoveredVersion);
   progress.textContent='Salvando sua posição e carregando a nova versão…';
   try{sessionStorage.setItem(viewKey,JSON.stringify({page:pageName,search:location.search,hash:location.hash,scrollX:window.scrollX,scrollY:window.scrollY,savedAt:Date.now()}))}catch{}
   window.dispatchEvent(new Event('game:before-update'));
   updateController=null;updateTimeout=setTimeout(()=>{if(updating)resetUpdate('Não consegui abrir a versão nova agora. O aviso continua disponível para tentar de novo.')},10000);
   location.assign(target);
  }catch(error){if(!updating)return;if(attempt<2&&error.name!=='AbortError'&&/ainda não respondeu/.test(error.message)){updating=false;progress.textContent='A versão nova ainda está subindo. Tentando de novo em instantes…';retryTimer=setTimeout(()=>{retryTimer=0;void updateNow(2)},4000);return}resetUpdate(error.name==='AbortError'?'A página nova demorou para responder. Tente novamente em instantes.':'Não consegui confirmar a versão nova. Tente novamente em instantes.')}
 }
 accept.addEventListener('click',()=>updateNow(1));
 // Inicia a atualização sozinho, com mensagem clara, sem exigir clique do jogador.
 function startAutoUpdate(){
  if(!discoveredVersion||updating||autoStartedFor===discoveredVersion)return;
  autoStartedFor=discoveredVersion;
  const eyebrow=dialog.querySelector('.game-update-header small'),title=dialog.querySelector('#game-update-title');
  if(eyebrow)eyebrow.textContent='ATUALIZANDO O JOGO';if(title)title.textContent='Já estamos atualizando';
  if(contentCopy)contentCopy.textContent='Estamos atualizando o jogo para a versão mais nova. Aguarde um instante — seu progresso fica salvo na sua conta.';
  if(actions)actions.hidden=true; // sem escolha: é automático
  if(!dialog.open){try{dialog.show()}catch{}}
  sessionSet(seenKey,discoveredVersion);
  void updateNow();
 }
 async function checkForUpdate(){
  if(checking||document.visibilityState==='hidden')return;checking=true;
  try{
   const checkUrl=usesNumericVersion?'/versao.json?__update_check='+Date.now():'/game-version-check/'+Date.now()+'.json';
   const response=await fetch(checkUrl,{cache:'no-store',credentials:'same-origin',headers:{'cache-control':'no-cache','pragma':'no-cache'}});
   if(!response.ok)return;const data=await response.json();
   let version='',release='';
   if(usesNumericVersion){
    version=data?.versao||'';
    if(isAntiAtaqueUpdater&&!['anti-ataque','anti-ataque-mundo-compartilhado','novo-jogo'].includes(data.projeto))return;
    if(!parseMonstrinhosVersion(version)||!parseMonstrinhosVersion(pageVersion))return;
    if(compareMonstrinhosVersions(version,pageVersion)<=0){reminder.hidden=true;return}
   }else{
    version=data.version;release=typeof data.release==='string'?data.release:'';
    if(typeof version!=='string'||!/^[a-f0-9]{20}$/i.test(version))return;
    if(version===pageVersion){reminder.hidden=true;return}
   }
   if(!isAntiAtaqueUpdater&&storageGet(acceptedKey)===version){location.replace(usesNumericVersion?monstrinhosUpdateUrl(version):releaseGameUrl(version));return}
   discoveredVersion=version;discoveredRelease=release;reminder.hidden=false;
   reminder.textContent=usesNumericVersion?'↻  Atualizar '+numericGameName+' · v'+version:'↻  Atualização disponível · Atualizar';
   reminder.setAttribute('aria-label',usesNumericVersion?'Atualização disponível do '+numericGameName+' para a versão '+version+'. Abrir aviso e atualizar.':'Abrir aviso de atualização');
   if(updating)return;
   if(AUTO_UPDATE){startAutoUpdate()}
   else{
    if(usesNumericVersion&&contentCopy)contentCopy.textContent='A versão '+version+' do '+numericGameName+' já está pronta. Atualize para carregar as melhorias.';
    else if(discoveredRelease&&contentCopy)contentCopy.textContent='Versão '+discoveredRelease+' já está pronta. Atualize para carregar as melhorias do jogo.';
    if(!dialog.open&&sessionGet(seenKey)!==version&&!dismissed(version))showUpdate();
   }
  }catch{}finally{checking=false}
 }
 function restorePagePosition(){
  try{const saved=JSON.parse(sessionStorage.getItem(viewKey)||'null');if(!saved)return;sessionStorage.removeItem(viewKey);if(saved.page!==pageName||comparableSearch(saved.search)!==comparableSearch(location.search)||Date.now()-saved.savedAt>300_000)return;requestAnimationFrame(()=>window.scrollTo(saved.scrollX||0,saved.scrollY||0))}catch{}
 }
 restorePagePosition();void checkForUpdate();setInterval(checkForUpdate,5_000);   // 23/11/2026: atualizações aparecem em até 5 s, inclusive ao voltar para a aba.
 document.addEventListener('visibilitychange',()=>{if(document.visibilityState==='visible')void checkForUpdate()});
 window.addEventListener('pageshow',()=>{if(document.visibilityState==='visible')void checkForUpdate()});
}
