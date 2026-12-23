// Runtime compartilhado de prévia. Só o comandante selecionado pede suas artes ao abrir a ficha.
const BASE = 'assets/idlewar/';
const ARQUIVOS = {
  ataque: 'comandante-11-anim-ataque.webp',
  reacao: 'comandante-11-anim-reacao.webp',
  corrida: 'comandante-11-anim-corrida.webp',
  repouso: 'comandante-11-anim-repouso.webp',
};
const SEQUENCIA_ATAQUE = [1, 2, 3, 3, 4, 5, 6, 6, 7, 7, 0];
const ESTADOS = {
  idle: { nome: 'Repouso', duracao: Infinity },
  run: { nome: 'Marcha', duracao: 1100 },
  attack: { nome: 'Ataque', duracao: 880 },
  guard: { nome: 'Defesa', duracao: 900 },
  dodge: { nome: 'Esquiva', duracao: 390 },
};

function carregarImagem(nome) {
  return new Promise((resolve, reject) => {
    const imagem = new Image();
    imagem.decoding = 'async';
    imagem.onload = () => resolve(imagem);
    imagem.onerror = () => reject(new Error(`Não carregou ${nome}`));
    imagem.src = BASE + nome;
  });
}

// Mantém a mesma limpeza suave de fundo usada na Arena aprovada, aplicada uma vez ao carregar.
function limparFundoCorrida(imagem) {
  const trabalho = document.createElement('canvas');
  trabalho.width = imagem.naturalWidth;
  trabalho.height = imagem.naturalHeight;
  const ctx = trabalho.getContext('2d', { willReadFrequently: true });
  if (!ctx) return imagem;
  ctx.drawImage(imagem, 0, 0);
  const pixels = ctx.getImageData(0, 0, trabalho.width, trabalho.height);
  const dados = pixels.data;
  for (let i = 0; i < dados.length; i += 4) {
    const fundo = Math.min(dados[i], dados[i + 1], dados[i + 2]);
    dados[i + 3] = Math.round(dados[i + 3] * Math.max(0, Math.min(1, (232 - fundo) / 38)));
  }
  ctx.putImageData(pixels, 0, 0);
  return trabalho;
}

export function montarPreviewComandante(canvas, controles, numero = 11) {
  if (Number(numero) !== 11) return montarPreviewDirecional(canvas, controles, Number(numero));
  let ativo = true, raf = 0, estado = 'idle', iniciou = performance.now();
  let ultimaLargura = 0, ultimaAltura = 0, ultimaDpr = 0, ultimoQuadro = performance.now();
  let posX = 0, posY = 0, passo = 0, direcaoX = 1, linhaDirecao = 0, alvoArraste = null;
  const teclas = new Set();
  const ctx = canvas.getContext('2d', { alpha: true });
  const status = canvas.closest('.cmd-anim-preview')?.querySelector('[data-cmd-anim-status]');
  const fallback = canvas.closest('.cmd-anim-preview')?.querySelector('.cmd-anim-fallback');
  const reduzirMovimento = window.matchMedia?.('(prefers-reduced-motion: reduce)')?.matches;
  const imagens = {};

  function definirEstado(novo) {
    if (!ESTADOS[novo]) return;
    estado = novo;
    iniciou = performance.now();
    if (status) status.textContent = novo === 'idle'
      ? 'Visual demonstrativo; não altera a batalha.'
      : `${ESTADOS[novo].nome} demonstrativo; não altera a batalha.`;
  }

  function desenharQuadro(imagem, sx, sy, sw, sh, x, y, w, h) {
    if (imagem?.naturalWidth) ctx.drawImage(imagem, sx, sy, sw, sh, x, y, w, h);
  }

  function desenhar(now) {
    if (!ativo || !canvas.isConnected) return destruir();
    const dt = Math.min(.05, Math.max(0, (now - ultimoQuadro) / 1000));
    ultimoQuadro = now;
    const caixa = canvas.getBoundingClientRect();
    const dpr = Math.min(2, window.devicePixelRatio || 1);
    const largura = Math.max(1, caixa.width), altura = Math.max(1, caixa.height);
    if (largura !== ultimaLargura || altura !== ultimaAltura || dpr !== ultimaDpr) {
      ultimaLargura = largura; ultimaAltura = altura; ultimaDpr = dpr;
      canvas.width = Math.round(largura * dpr); canvas.height = Math.round(altura * dpr);
    }
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    ctx.clearRect(0, 0, largura, altura);

    // Chão e sombra dão escala 2.5D sem criar elementos pesados por personagem.
    const luz = ctx.createRadialGradient(largura * .5, altura * .58, 4, largura * .5, altura * .65, largura * .72);
    luz.addColorStop(0, 'rgba(193,157,101,.19)'); luz.addColorStop(1, 'rgba(8,15,22,0)');
    ctx.fillStyle = luz; ctx.fillRect(0, 0, largura, altura);
    let vx = (teclas.has('ArrowRight') ? 1 : 0) - (teclas.has('ArrowLeft') ? 1 : 0);
    let vy = (teclas.has('ArrowDown') ? 1 : 0) - (teclas.has('ArrowUp') ? 1 : 0);
    if (alvoArraste) { vx = alvoArraste.x - posX; vy = alvoArraste.y - posY; }
    let intensidade = Math.hypot(vx, vy);
    if (intensidade > 1) { vx /= intensidade; vy /= intensidade; intensidade = 1; }
    if (estado === 'run' && intensidade < .05) { vx = direcaoX; vy = 0; intensidade = 1; }
    const andando = intensidade > .05;
    if (andando) {
      const velocidade = estado === 'run' && !alvoArraste && teclas.size === 0 ? .18 : .24;
      const antesX = posX, antesY = posY;
      if (alvoArraste) {
        const distancia = Math.hypot(vx, vy);
        if (distancia < .035) { posX = alvoArraste.x; posY = alvoArraste.y; alvoArraste = null; }
        else { posX += vx / distancia * velocidade * dt; posY += vy / distancia * velocidade * dt; }
      } else { posX += vx * velocidade * dt; posY += vy * velocidade * dt; }
      posX = Math.max(-.34, Math.min(.34, posX)); posY = Math.max(-.1, Math.min(.1, posY));
      passo += Math.hypot(posX - antesX, posY - antesY);
      if (Math.abs(vx) > .03) direcaoX = Math.sign(vx);
      if (intensidade > .05) {
        linhaDirecao = Math.abs(vy) < Math.abs(vx) * .6 ? 1 : vy > 0 ? 0 : Math.abs(vx) > .4 * Math.abs(vy) ? 2 : 3;
      }
    }
    const mistura = andando ? Math.min(1, Math.abs(vy) / Math.max(.001, intensidade) * 1.25) : 0;
    const unidade = Math.min(largura * .91, altura * .84) * (1 + posY * .12);
    const chao = altura * (.9 + posY * .12);
    const tempo = (now - iniciou) / 1000;
    let movimentoX = posX * largura * .28, movimentoY = 0, escalaX = 1, quadro = 0;
    const repouso = imagens.repouso, ataque = imagens.ataque, reacao = imagens.reacao, corrida = imagens.corrida;

    ctx.save(); ctx.translate(largura * .5 + movimentoX, chao); ctx.scale(unidade * .58, unidade * .095);
    const sombra = ctx.createRadialGradient(0, 0, 0, 0, 0, 1);
    sombra.addColorStop(0, 'rgba(5,8,11,.66)'); sombra.addColorStop(1, 'rgba(5,8,11,0)');
    ctx.fillStyle = sombra; ctx.beginPath(); ctx.ellipse(0, 0, 1, 1, 0, 0, Math.PI * 2); ctx.fill(); ctx.restore();

    if (estado !== 'idle' && now - iniciou >= ESTADOS[estado].duracao && !(estado === 'run' && (teclas.size || alvoArraste))) definirEstado('idle');
    if (estado === 'run' || andando) {
      quadro = Math.floor(passo * 10) % 4;
      movimentoY = -Math.abs(Math.sin(passo * 10 * Math.PI / 2)) * unidade * .025;
      escalaX = .96 + Math.sin(tempo * 5.2) * .025;
    } else if (estado === 'attack') {
      const progresso = Math.min(1, Math.max(0, (now - iniciou) / ESTADOS.attack.duracao));
      quadro = SEQUENCIA_ATAQUE[Math.min(SEQUENCIA_ATAQUE.length - 1, Math.floor(progresso * SEQUENCIA_ATAQUE.length))];
      movimentoX = Math.sin(Math.min(1, progresso * 2) * Math.PI / 2) * unidade * .10;
      movimentoY = -Math.sin(progresso * Math.PI) * unidade * .025;
    } else if (estado === 'guard') {
      quadro = 8 + Math.min(2, Math.floor(Math.max(0, Math.sin(tempo * 4)) * 3));
      movimentoY = Math.sin(tempo * 5) * unidade * .008;
    } else if (estado === 'dodge') {
      const progresso = Math.min(1, Math.max(0, (now - iniciou) / ESTADOS.dodge.duracao));
      quadro = Math.min(2, Math.floor(progresso * 3));
      movimentoX = -Math.sin(progresso * Math.PI) * unidade * .23;
      movimentoY = -Math.sin(progresso * Math.PI) * unidade * .08;
      escalaX = .9 + Math.sin(progresso * Math.PI) * .08;
    } else {
      quadro = reduzirMovimento ? 0 : [0, 1, 2, 1, 3, 1, 0, 1][Math.floor(now / 170) % 8];
      movimentoY = reduzirMovimento ? 0 : Math.sin(now / 460) * unidade * .008;
      escalaX = 1 + (reduzirMovimento ? 0 : Math.sin(now / 680) * .008);
    }

    ctx.save();
    ctx.translate(largura * .5 + movimentoX, chao + movimentoY);
    ctx.scale(unidade * escalaX * direcaoX, unidade);
    if (estado === 'attack' || estado === 'guard') {
      const colunas = [0, 315, 628, 945], bordas = [315, 628, 945, 1260];
      const linha = Math.floor(quadro / 4), coluna = quadro % 4;
      let esquerda = colunas[coluna], direita = bordas[coluna];
      if (quadro === 6) direita = 996;
      if (quadro === 7) { esquerda = 996; ctx.translate(.162, 0); }
      const fundos = [294, 605, 912, 1230], sx = (direita - esquerda) / 315;
      desenharQuadro(ataque, esquerda, linha * 312, direita - esquerda, 310,
        -.47, -(fundos[linha] - linha * 312) / 315, sx, 310 / 315);
    } else if (estado === 'dodge') {
      desenharQuadro(reacao, quadro * 418, 0, 418, 418, -.51, -.86, 1.02, .98);
    } else if (estado === 'run' || andando) {
      if (linhaDirecao !== 1 && mistura < .99) {
        ctx.globalAlpha = 1 - mistura;
        desenharQuadro(corrida, quadro * 313.5 + 2, 1 * 313.5 + 2, 309, 309, -.5, -.93, .96, .96);
      }
      ctx.globalAlpha = linhaDirecao === 1 ? 1 : mistura;
      desenharQuadro(corrida, quadro * 313.5 + 2, linhaDirecao * 313.5 + 2, 309, 309, -.5, -.93, .96, .96);
      ctx.globalAlpha = 1;
    } else {
      if (linhaDirecao !== 1 && mistura < .99) {
        ctx.globalAlpha = .45;
        desenharQuadro(reposo, quadro * 315.25, 1 * 311.75, 315.25, 311.75, -.51, -.94, 1.02, .99);
      }
      ctx.globalAlpha = 1;
      desenharQuadro(reposo, quadro * 315.25, linhaDirecao * 311.75, 315.25, 311.75, -.51, -.94, 1.02, .99);
    }
    ctx.restore();

    raf = requestAnimationFrame(desenhar);
  }

  const aoClicar = event => {
    const botao = event.target.closest('[data-anim-state]');
    if (botao && controles?.contains(botao)) definirEstado(botao.dataset.animState);
  };
  const aoTeclar = event => {
    if (!event.code.startsWith('Arrow')) return;
    event.preventDefault();
    teclas.add(event.code);
  };
  const aoSoltar = event => { if (event.code.startsWith('Arrow')) teclas.delete(event.code); };
  const aoPerderFoco = () => { teclas.clear(); alvoArraste = null; };
  const definirAlvoArraste = event => {
    const rect = canvas.getBoundingClientRect();
    alvoArraste = {
      x: Math.max(-.34, Math.min(.34, ((event.clientX - rect.left) / Math.max(1, rect.width) - .5) * 1.05)),
      y: Math.max(-.1, Math.min(.1, ((event.clientY - rect.top) / Math.max(1, rect.height) - .72) * .28)),
    };
  };
  const aoPointerDown = event => {
    canvas.focus({ preventScroll: true });
    canvas.setPointerCapture?.(event.pointerId);
    definirAlvoArraste(event);
  };
  const aoPointerMove = event => { if (event.buttons) definirAlvoArraste(event); };
  const aoPointerUp = () => { alvoArraste = null; };
  controles?.addEventListener('click', aoClicar);
  canvas.addEventListener('keydown', aoTeclar);
  canvas.addEventListener('keyup', aoSoltar);
  canvas.addEventListener('blur', aoPerderFoco);
  canvas.addEventListener('pointerdown', aoPointerDown);
  canvas.addEventListener('pointermove', aoPointerMove);
  canvas.addEventListener('pointerup', aoPointerUp);
  canvas.addEventListener('pointercancel', aoPointerUp);

  const destruir = () => {
    if (!ativo) return;
    ativo = false;
    if (raf) cancelAnimationFrame(raf);
    controles?.removeEventListener('click', aoClicar);
    canvas.removeEventListener('keydown', aoTeclar);
    canvas.removeEventListener('keyup', aoSoltar);
    canvas.removeEventListener('blur', aoPerderFoco);
    canvas.removeEventListener('pointerdown', aoPointerDown);
    canvas.removeEventListener('pointermove', aoPointerMove);
    canvas.removeEventListener('pointerup', aoPointerUp);
    canvas.removeEventListener('pointercancel', aoPointerUp);
  };

  const nomes = Object.values(ARQUIVOS);
  Promise.all(nomes.map(carregarImagem)).then(carregadas => {
    if (!ativo) return;
    Object.keys(ARQUIVOS).forEach((chave, i) => { imagens[chave] = carregadas[i]; });
    imagens.corrida = limparFundoCorrida(imagens.corrida);
    if (fallback) fallback.hidden = true;
    canvas.tabIndex = 0;
    canvas.hidden = false;
    if (status) status.textContent = 'Visual demonstrativo; não altera a batalha.';
    raf = requestAnimationFrame(desenhar);
  }).catch(() => {
    if (status) status.textContent = 'A prévia animada não carregou; o retrato continua disponível.';
  });

  return { definirEstado, destroy: destruir };
}

// Os dez comandantes anteriores têm oito poses direcionais WebP. Este modo reutiliza as poses
// aprovadas com o mesmo controle de movimento/ação; só Valen possui quadros de articulação completos.
function montarPreviewDirecional(canvas, controles, numero) {
  let ativo = true, raf = 0, estado = 'idle', iniciou = performance.now();
  let ultimaLargura = 0, ultimaAltura = 0, ultimaDpr = 0, ultimoQuadro = performance.now();
  let posX = 0, posY = 0, passo = 0, direcao = 0, alvoArraste = null;
  const teclas = new Set(), ctx = canvas.getContext('2d', { alpha: true });
  const status = canvas.closest('.cmd-anim-preview')?.querySelector('[data-cmd-anim-status]');
  const fallback = canvas.closest('.cmd-anim-preview')?.querySelector('.cmd-anim-fallback');
  const reduzirMovimento = window.matchMedia?.('(prefers-reduced-motion: reduce)')?.matches;
  const imagens = [];
  if (!ctx) {
    if (status) status.textContent = 'A prévia animada não está disponível neste navegador.';
    return { definirEstado() {}, destroy() {} };
  }

  function definirEstado(novo) {
    if (!ESTADOS[novo]) return;
    estado = novo; iniciou = performance.now();
    if (status) status.textContent = novo === 'idle'
      ? 'Visual demonstrativo; não altera a batalha.'
      : `${ESTADOS[novo].nome} demonstrativo; não altera a batalha.`;
  }

  function desenhar(now) {
    if (!ativo || !canvas.isConnected) return destruir();
    const dt = Math.min(.05, Math.max(0, (now - ultimoQuadro) / 1000));
    ultimoQuadro = now;
    const rect = canvas.getBoundingClientRect(), dpr = Math.min(2, window.devicePixelRatio || 1);
    const largura = Math.max(1, rect.width), altura = Math.max(1, rect.height);
    if (largura !== ultimaLargura || altura !== ultimaAltura || dpr !== ultimaDpr) {
      ultimaLargura = largura; ultimaAltura = altura; ultimaDpr = dpr;
      canvas.width = Math.round(largura * dpr); canvas.height = Math.round(altura * dpr);
    }
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0); ctx.clearRect(0, 0, largura, altura);
    const luz = ctx.createRadialGradient(largura * .5, altura * .58, 4, largura * .5, altura * .65, largura * .72);
    luz.addColorStop(0, 'rgba(193,157,101,.19)'); luz.addColorStop(1, 'rgba(8,15,22,0)');
    ctx.fillStyle = luz; ctx.fillRect(0, 0, largura, altura);

    let vx = (teclas.has('ArrowRight') ? 1 : 0) - (teclas.has('ArrowLeft') ? 1 : 0);
    let vy = (teclas.has('ArrowDown') ? 1 : 0) - (teclas.has('ArrowUp') ? 1 : 0);
    if (alvoArraste) { vx = alvoArraste.x - posX; vy = alvoArraste.y - posY; }
    let intensidade = Math.hypot(vx, vy);
    if (intensidade > 1) { vx /= intensidade; vy /= intensidade; intensidade = 1; }
    const marchaNoLugar = estado === 'run' && intensidade < .05;
    if (marchaNoLugar) { vx = Math.sin(direcao * Math.PI / 4); vy = Math.cos(direcao * Math.PI / 4); intensidade = 1; }
    const andando = intensidade > .05;
    if (andando && !marchaNoLugar) {
      const velocidade = .24, antesX = posX, antesY = posY;
      if (alvoArraste) {
        const distancia = Math.hypot(vx, vy);
        if (distancia < .035) { posX = alvoArraste.x; posY = alvoArraste.y; alvoArraste = null; }
        else { posX += vx / distancia * velocidade * dt; posY += vy / distancia * velocidade * dt; }
      } else { posX += vx * velocidade * dt; posY += vy * velocidade * dt; }
      posX = Math.max(-.34, Math.min(.34, posX)); posY = Math.max(-.12, Math.min(.12, posY));
      passo += Math.hypot(posX - antesX, posY - antesY);
    }
    if (intensidade > .05) direcao = (Math.round((Math.atan2(vx, vy) + Math.PI * 2) / (Math.PI / 4)) % 8);

    if (estado !== 'idle' && now - iniciou >= ESTADOS[estado].duracao && !(estado === 'run' && (teclas.size || alvoArraste))) definirEstado('idle');
    const tempo = (now - iniciou) / 1000;
    const unidade = Math.min(largura * .88, altura * .84) * (1 + posY * .14);
    const chao = altura * (.91 + posY * .13);
    const frenteX = Math.sin(direcao * Math.PI / 4), frenteY = Math.cos(direcao * Math.PI / 4);
    let deslocamentoX = posX * largura * .28, deslocamentoY = marchaNoLugar && !reduzirMovimento ? -Math.abs(Math.sin(tempo * 10)) * unidade * .018 : 0;
    let escala = 1;
    if (andando) escala = .985 + Math.sin(tempo * 9) * .012;
    else if (estado === 'idle' && !reduzirMovimento) deslocamentoY = Math.sin(now / 460) * unidade * .008;
    if (estado === 'attack') {
      const progresso = Math.min(1, Math.max(0, (now - iniciou) / ESTADOS.attack.duracao));
      const impulso = Math.sin(progresso * Math.PI) * unidade * .13;
      deslocamentoX += frenteX * impulso; deslocamentoY -= frenteY * impulso * .42;
      escala = 1 + Math.sin(progresso * Math.PI) * .035;
    } else if (estado === 'guard') {
      escala = .98 + Math.sin(tempo * 5) * .01;
    } else if (estado === 'dodge') {
      const progresso = Math.min(1, Math.max(0, (now - iniciou) / ESTADOS.dodge.duracao));
      const impulso = -Math.sin(progresso * Math.PI) * unidade * .19;
      deslocamentoX += frenteY * impulso; deslocamentoY -= frenteX * impulso * .4;
      escala = .94 + Math.sin(progresso * Math.PI) * .05;
    }

    ctx.save(); ctx.translate(largura * .5 + deslocamentoX, chao); ctx.scale(unidade * .58, unidade * .095);
    const sombra = ctx.createRadialGradient(0, 0, 0, 0, 0, 1);
    sombra.addColorStop(0, 'rgba(5,8,11,.66)'); sombra.addColorStop(1, 'rgba(5,8,11,0)');
    ctx.fillStyle = sombra; ctx.beginPath(); ctx.ellipse(0, 0, 1, 1, 0, 0, Math.PI * 2); ctx.fill(); ctx.restore();

    const indice = andando ? (Math.atan2(vx, vy) + Math.PI * 2) % (Math.PI * 2) / (Math.PI / 4) : direcao;
    const direcaoA = Math.floor(indice) % 8, direcaoB = (direcaoA + 1) % 8, mistura = andando ? indice - Math.floor(indice) : 0;
    const imagemA = imagens[direcaoA] || imagens[direcao], imagemB = imagens[direcaoB] || imagemA;
    const x = largura * .5 + deslocamentoX, y = chao + deslocamentoY;
    ctx.save(); ctx.translate(x, y); ctx.scale(unidade * escala, unidade);
    if (estado === 'guard') {
      ctx.save(); ctx.translate(frenteX * .25, -frenteY * .36); ctx.strokeStyle = 'rgba(231,193,112,.76)'; ctx.lineWidth = .018;
      ctx.beginPath(); ctx.arc(0, 0, .23, -Math.PI * .85, Math.PI * .85); ctx.stroke(); ctx.restore();
    }
    if (imagemA?.naturalWidth) { ctx.globalAlpha = 1 - mistura * .45; ctx.drawImage(imagemA, -.5, -.96, 1, 1); }
    if (imagemB?.naturalWidth && mistura > .02) { ctx.globalAlpha = mistura * .45; ctx.drawImage(imagemB, -.5, -.96, 1, 1); }
    ctx.globalAlpha = 1;
    if (estado === 'attack') {
      const progresso = Math.min(1, Math.max(0, (now - iniciou) / ESTADOS.attack.duracao));
      ctx.strokeStyle = `rgba(247,210,131,${Math.sin(progresso * Math.PI) * .72})`; ctx.lineWidth = .025;
      ctx.beginPath(); ctx.moveTo(frenteX * .14, -frenteY * .32); ctx.quadraticCurveTo(frenteX * .48, -.48, frenteX * .5, -frenteY * .02); ctx.stroke();
    }
    ctx.restore();
    raf = requestAnimationFrame(desenhar);
  }

  const aoClicar = event => {
    const botao = event.target.closest('[data-anim-state]');
    if (botao && controles?.contains(botao)) definirEstado(botao.dataset.animState);
  };
  const aoTeclar = event => { if (event.code.startsWith('Arrow')) { event.preventDefault(); teclas.add(event.code); } };
  const aoSoltar = event => { if (event.code.startsWith('Arrow')) teclas.delete(event.code); };
  const aoPerderFoco = () => { teclas.clear(); alvoArraste = null; };
  const definirAlvoArraste = event => {
    const rect = canvas.getBoundingClientRect();
    alvoArraste = {
      x: Math.max(-.34, Math.min(.34, ((event.clientX - rect.left) / Math.max(1, rect.width) - .5) * 1.05)),
      y: Math.max(-.12, Math.min(.12, ((event.clientY - rect.top) / Math.max(1, rect.height) - .72) * .32)),
    };
  };
  const aoPointerDown = event => { canvas.focus({ preventScroll: true }); canvas.setPointerCapture?.(event.pointerId); definirAlvoArraste(event); };
  const aoPointerMove = event => { if (event.buttons) definirAlvoArraste(event); };
  const aoPointerUp = () => { alvoArraste = null; };
  controles?.addEventListener('click', aoClicar);
  canvas.addEventListener('keydown', aoTeclar); canvas.addEventListener('keyup', aoSoltar); canvas.addEventListener('blur', aoPerderFoco);
  canvas.addEventListener('pointerdown', aoPointerDown); canvas.addEventListener('pointermove', aoPointerMove);
  canvas.addEventListener('pointerup', aoPointerUp); canvas.addEventListener('pointercancel', aoPointerUp);

  const destruir = () => {
    if (!ativo) return;
    ativo = false; if (raf) cancelAnimationFrame(raf);
    controles?.removeEventListener('click', aoClicar);
    canvas.removeEventListener('keydown', aoTeclar); canvas.removeEventListener('keyup', aoSoltar); canvas.removeEventListener('blur', aoPerderFoco);
    canvas.removeEventListener('pointerdown', aoPointerDown); canvas.removeEventListener('pointermove', aoPointerMove);
    canvas.removeEventListener('pointerup', aoPointerUp); canvas.removeEventListener('pointercancel', aoPointerUp);
  };
  Promise.all(Array.from({ length: 8 }, (_, i) => carregarImagem(`comandante-${String(numero).padStart(2, '0')}-ataque-d${String(i + 1).padStart(2, '0')}.webp`)))
    .then(carregadas => {
      if (!ativo) return;
      imagens.push(...carregadas); if (fallback) fallback.hidden = true;
      canvas.tabIndex = 0; canvas.hidden = false;
      if (status) status.textContent = 'Usa as oito poses direcionais existentes; o movimento é demonstrativo e não altera a batalha.';
      raf = requestAnimationFrame(desenhar);
    }).catch(() => { if (status) status.textContent = 'As poses direcionais não carregaram; o retrato continua disponível.'; });
  return { definirEstado, destroy: destruir };
}
