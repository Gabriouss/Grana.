/**
 * Dobra "Do jeito que for mais fácil na hora." no celular: a rolagem normal, para
 * baixo, leva os três blocos de lado. O trilho é uma seção alta com um palco
 * `sticky`; nenhum gesto é interceptado. Sem JavaScript, com menos movimento ou
 * em tela onde o palco não cabe, os blocos ficam empilhados (o padrão do CSS).
 */

/** Em alturas de tela: parado no 1º, passa, parado no 2º, passa, parado no 3º. */
const PARADAS = { sai1: 0.15, chega2: 0.6, sai2: 0.9, chega3: 1.35, fim: 1.6 };
/** Botão de baixo (66 px), a margem dele (12 px) e um respiro. */
const RESERVA_BARRA = 88;

const passo = (v: number, de: number, ate: number) => {
  const t = Math.min(1, Math.max(0, (v - de) / (ate - de)));
  return t * t * (3 - 2 * t);
};

export function ligarJeitos(pagina: HTMLElement): () => void {
  const secao = pagina.querySelector<HTMLElement>('.anotar');
  const trilho = secao?.querySelector<HTMLElement>('.jeitos');
  const palco = trilho?.parentElement;
  if (!secao || !trilho || !palco || !window.CSS?.supports?.('position', 'sticky')) return () => {};
  const pontos = [...secao.querySelectorAll('.passos i')];
  const blocos = [...trilho.querySelectorAll<HTMLElement>('.jeito')];
  const calmo = window.matchMedia('(prefers-reduced-motion:reduce)');
  const celular = window.matchMedia('(max-width:759px)');
  let util = 0, largura = 0, quadro = 0, vivo = true;

  /** Altura em px de uma unidade da tela. `svh` e `lvh` não mudam quando a barra do navegador aparece ou some. */
  const alturaDe = (unidade: string) => {
    const regua = document.createElement('div');
    regua.style.cssText = `position:absolute;visibility:hidden;width:0;height:${window.innerHeight}px;height:100${unidade}`;
    pagina.appendChild(regua);
    const h = regua.offsetHeight;
    regua.remove();
    return h;
  };

  const desligar = () => {
    util = 0;
    secao.classList.remove('guiada', 'lado');
    ['--palco', '--curso', '--cel', '--texto'].forEach((v) => secao.style.removeProperty(v));
    trilho.style.transform = '';
  };

  const desenhar = () => {
    quadro = 0;
    if (!util) return;
    const y = (pagina.getBoundingClientRect().top - secao.getBoundingClientRect().top) / util;
    const pos = passo(y, PARADAS.sai1, PARADAS.chega2) + passo(y, PARADAS.sai2, PARADAS.chega3);
    trilho.style.transform = `translate3d(${(-100 * pos).toFixed(3)}%,0,0)`;
    pontos.forEach((p, i) => p.classList.toggle('on', i === Math.round(pos)));
  };

  /** Refaz as contas sem tirar a pessoa do bloco em que ela está. */
  const medir = () => {
    const antes = util;
    const y = pagina.getBoundingClientRect().top - secao.getBoundingClientRect().top;
    montar();
    if (antes && util && util !== antes && y > 0 && y < antes * PARADAS.fim) {
      pagina.scrollBy({ top: y * (util / antes - 1), behavior: 'instant' });
      desenhar();
    }
  };

  const montar = () => {
    desligar();
    largura = window.innerWidth;
    if (calmo.matches || !celular.matches) return;
    const menor = Math.min(alturaDe('svh'), pagina.clientHeight);
    const maior = Math.max(alturaDe('lvh'), pagina.clientHeight);
    secao.style.setProperty('--palco', `${maior}px`);
    secao.style.setProperty('--curso', `${Math.round(menor * PARADAS.fim)}px`);
    secao.classList.add('guiada');
    // Medido a partir do palco: com a dobra já presa, o topo da seção está fora da tela.
    const topo = palco.getBoundingClientRect().top;
    const fimDe = (s: string) => Math.max(...blocos.map((b) => b.querySelector(s)!.getBoundingClientRect().bottom)) - topo;
    const alturaTexto = () => Math.max(...blocos.map((b) => b.querySelector('p')!.offsetHeight));
    secao.style.setProperty('--texto', `${alturaTexto()}px`);
    // Aparelho embaixo do texto: uns 80% dele acima do botão, o mesmo corte que a dobra já tinha.
    let cel = Math.min(290, (menor - RESERVA_BARRA - fimDe('p') - 20) / 1.6);
    if (cel < 190) {
      // Tela baixa: texto de um lado, aparelho inteiro do outro.
      secao.classList.add('lado');
      secao.style.removeProperty('--texto');
      const livre = menor - RESERVA_BARRA - (trilho.getBoundingClientRect().top - topo);
      cel = Math.min(170, livre / 1.98);
      secao.style.setProperty('--cel', `${Math.floor(cel)}px`);
      if (cel < 110 || fimDe('p') > menor - RESERVA_BARRA) { desligar(); return; }
    }
    secao.style.setProperty('--cel', `${Math.floor(cel)}px`);
    util = menor;
    desenhar();
  };

  const rolou = () => { if (!quadro) quadro = requestAnimationFrame(desenhar); };
  const mudou = () => {
    if (window.innerWidth === largura && util) {
      // Só a altura mudou (barra do navegador, teclado): com a dobra na tela, nada pula, a não ser que deixe de caber.
      const q = secao.getBoundingClientRect();
      const naTela = q.top < window.innerHeight && q.bottom > 0;
      if (naTela && pagina.clientHeight >= util - 8) { rolou(); return; }
    }
    medir();
  };
  medir();
  document.fonts?.ready.then(() => { if (vivo) medir(); });
  pagina.addEventListener('scroll', rolou, { passive: true });
  window.addEventListener('resize', mudou);
  calmo.addEventListener('change', medir);
  return () => {
    vivo = false;
    cancelAnimationFrame(quadro);
    pagina.removeEventListener('scroll', rolou);
    window.removeEventListener('resize', mudou);
    calmo.removeEventListener('change', medir);
    desligar();
  };
}
