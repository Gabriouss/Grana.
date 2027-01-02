import { useCallback, useEffect, useLayoutEffect, useRef, useState, type MouseEvent, type RefObject } from 'react';
import { MENSAGEM_LANCAMENTO_TESTE } from '@/components/TesteInterativo';
import { ROTA_TESTE, ROTA_TESTE_CELULAR } from '@/lib/modo-teste';
import Icone from './Icone';
import { Avatar, PASTA, VAZIA, sv } from './pecas';

/**
 * O app de verdade dentro da página (rota `/experimentar`, conta de exemplo, sem
 * login e sem servidor). As dicas e o Pix que se cola sozinho são os da prévia
 * aprovada; o que era imagem ali, aqui é o app inteiro.
 */
const PIX = 'Você pagou um Pix de\u00a0R$32,50 a Padaria do Bairro hoje.';
const DICAS = {
  cel: {
    inicio: 'Que tal anotar um Pix? É só tocar em “Colar comprovante”.',
    colar: 'Toca no campo que a gente cola um Pix de exemplo.',
    pronto: 'Pronto, o mês já mudou. Quer ver na lista? É o segundo ícone.',
  },
  pc: {
    inicio: 'Que tal anotar um Pix? Começa em “Novo lançamento”.',
    colar: 'Clica no campo que a gente cola um Pix de exemplo.',
    pronto: 'Pronto, o mês já mudou. Quer ver na lista? Abre “Débito e Pix”.',
  },
  capa: 'Conta de exemplo, sem cadastro.',
  abrindo: 'Abrindo a conta de exemplo.',
  menu: 'Agora é só escolher “Colar comprovante”.',
  colado: 'Pix colado. Agora é com o “Reconhecer dados”.',
  rec: 'Valor, data e categoria já vieram. Falta só salvar.',
} as const;

type Aparelho = 'cel' | 'pc';
const MEDIDAS = { cel: { largura: 360, topo: 0.0736 }, pc: { largura: 1527, topo: 0 } } as const;

const CAMPO_DO_PIX = 'textarea[aria-label="Texto do comprovante"]';

/** O React só enxerga o texto se ele entrar pelo `value` original do navegador. */
function preencher(campo: HTMLTextAreaElement, janela: Window & typeof globalThis) {
  Object.getOwnPropertyDescriptor(janela.HTMLTextAreaElement.prototype, 'value')?.set?.call(campo, PIX);
  campo.dispatchEvent(new janela.Event('input', { bubbles: true }));
}

/**
 * O botão da capa promete um Pix colado: aqui o aplicativo abre, o “Colar comprovante” é tocado e o texto entra no campo.
 * A capa só sai depois disso. Se o campo não aparecer em 8 segundos, a pessoa cai no Início com a dica de como colar.
 */
function colarSozinho(quadro: HTMLIFrameElement, dizer: (t: string) => void, feito: () => void): () => void {
  const doc = quadro.contentDocument;
  const janela = quadro.contentWindow as (Window & typeof globalThis) | null;
  if (!doc || !janela) { feito(); return () => {}; }
  let vezes = 0;
  const espera = setInterval(() => {
    const campo = doc.querySelector<HTMLTextAreaElement>(CAMPO_DO_PIX);
    if (campo?.value) dizer(DICAS.colado);
    if (campo?.value || ++vezes > 80) { clearInterval(espera); feito(); return; }
    if (campo) preencher(campo, janela);
    // Antes de o aplicativo ligar, o toque não faz nada: tenta de novo a cada meio segundo.
    else if (vezes % 5 === 1) doc.querySelector<HTMLElement>('[aria-label="Colar comprovante"]')?.click();
  }, 100);
  return () => clearInterval(espera);
}

/**
 * No celular o aparelho ocupa quase a tela toda: se o Início do aplicativo rolasse por dentro, o dedo ficava preso nele.
 * As telas principais param de rolar e o arrasto move a página. As janelas do aplicativo continuam rolando.
 */
function soltarODedo(doc: Document) {
  const rolam: string[] = [];
  const olhar = (regras: CSSRuleList) => {
    for (const r of Array.from(regras) as (CSSRule & { cssRules?: CSSRuleList; style?: CSSStyleDeclaration; selectorText?: string })[]) {
      if (r.selectorText && /^\.[\w-]+$/.test(r.selectorText) && /auto|scroll/.test(r.style?.overflowY ?? '')) rolam.push(r.selectorText);
      else if (r.cssRules?.length) olhar(r.cssRules);
    }
  };
  for (const folha of Array.from(doc.styleSheets)) { try { olhar(folha.cssRules); } catch { /* folha de outra origem */ } }
  if (!rolam.length) return;
  const estilo = doc.createElement('style');
  estilo.textContent = `${rolam.map((c) => `div${c}:not([aria-modal="true"] *)`).join(',')}{overflow-y:hidden!important}`;
  doc.head.appendChild(estilo);
}

/** Mesma origem da página: dá para ouvir os toques de dentro do teste e colar o exemplo no campo. */
function acompanhar(quadro: HTMLIFrameElement, aparelho: Aparelho, dizer: (t: string) => void, fechar?: () => void): () => void {
  const doc = quadro.contentDocument;
  const janela = quadro.contentWindow as (Window & typeof globalThis) | null;
  if (!doc || !janela) return () => {};
  const rotulo = (e: Event) => {
    const alvo = (e.target as Element | null)?.closest?.('[role="button"],button,[role="menuitem"],[role="tab"],a');
    return `${alvo?.getAttribute('aria-label') ?? ''} ${alvo?.textContent ?? ''}`;
  };
  const clique = (e: Event) => {
    const r = rotulo(e);
    if (/Colar comprovante/.test(r)) dizer(DICAS[aparelho].colar);
    else if (/Reconhecer dados/.test(r)) {
      setTimeout(() => { if (/Salvar lançamento/.test(doc.body?.textContent ?? '')) dizer(DICAS.rec); }, 350);
    } else if (/Fotografar a nota/.test(r) || (e.target as Element | null)?.closest?.('[data-testid="nota-de-exemplo"]')) {
      // A leitura de exemplo leva um instante: espera a conferência abrir.
      let vezes = 0;
      const espera = janela.setInterval(() => {
        const abriu = /Salvar lançamento/.test(doc.body?.textContent ?? '');
        if (abriu) dizer(DICAS.rec);
        if (abriu || ++vezes > 20) janela.clearInterval(espera);
      }, 150);
    } else if (aparelho === 'pc' && /Novo lançamento/.test(r)) dizer(DICAS.menu);
  };
  const foco = (e: Event) => {
    const campo = e.target as HTMLTextAreaElement | null;
    if (!campo?.matches?.(CAMPO_DO_PIX) || campo.value) return;
    preencher(campo, janela);
    dizer(DICAS.colado);
  };
  const tecla = (e: KeyboardEvent) => {
    if (e.key === 'Escape' && !doc.querySelector('[aria-modal="true"]')) fechar?.();
  };
  doc.addEventListener('click', clique, true);
  doc.addEventListener('focusin', foco);
  doc.addEventListener('keydown', tecla, true);
  return () => {
    doc.removeEventListener('click', clique, true);
    doc.removeEventListener('focusin', foco);
    doc.removeEventListener('keydown', tecla, true);
  };
}

type PropsApp = { aparelho: Aparelho; caixa: RefObject<HTMLDivElement | null>; dizer: (t: string) => void; aoCarregar: () => void; fechar?: () => void };

function AppVivo({ aparelho, caixa, dizer, aoCarregar, fechar }: PropsApp) {
  const quadro = useRef<HTMLIFrameElement>(null);
  const largar = useRef<() => void>(() => {});
  const [m, setM] = useState<{ escala: number; altura: number; topo: number } | null>(null);
  const { largura, topo } = MEDIDAS[aparelho];

  useLayoutEffect(() => {
    const el = caixa.current;
    if (!el) return;
    const medir = () => {
      const w = el.clientWidth, h = el.clientHeight;
      if (!w || !h) return;
      const escala = w / largura;
      const alto = Math.round(h * topo);
      setM({ escala, topo: alto, altura: Math.ceil((h - alto) / escala) });
    };
    medir();
    const o = new ResizeObserver(medir);
    o.observe(el);
    return () => o.disconnect();
  }, [caixa, largura, topo]);

  useEffect(() => {
    const ouvir = (e: MessageEvent) => {
      if (e.origin === window.location.origin && e.source === quadro.current?.contentWindow && e.data === MENSAGEM_LANCAMENTO_TESTE) dizer(DICAS[aparelho].pronto);
    };
    window.addEventListener('message', ouvir);
    return () => { window.removeEventListener('message', ouvir); largar.current(); };
  }, [aparelho, dizer]);

  if (!m) return null;
  return (
    <iframe
      ref={quadro}
      src={aparelho === 'cel' ? ROTA_TESTE_CELULAR : ROTA_TESTE}
      title="Teste do aplicativo Grana."
      sandbox="allow-scripts allow-same-origin allow-forms allow-modals"
      onLoad={() => {
        largar.current();
        const q = quadro.current;
        if (!q) return;
        const surdo = acompanhar(q, aparelho, dizer, fechar);
        if (aparelho === 'pc') { largar.current = surdo; aoCarregar(); return; }
        const parar = colarSozinho(q, dizer, () => { if (q.contentDocument) soltarODedo(q.contentDocument); aoCarregar(); });
        largar.current = () => { parar(); surdo(); };
      }}
      style={{ top: m.topo, width: largura, height: m.altura, transform: `scale(${m.escala})` }}
    />
  );
}

/** Imagem que só o celular baixa: no computador a fonte vazia entra no lugar e nada vai para a rede. */
const SoNoCelular = ({ classe, arquivo, largura, altura, alt }: { classe?: string; arquivo: string; largura: number; altura: number; alt: string }) => (
  <picture>
    <source media="(min-width:900px)" srcSet={VAZIA} />
    <img className={classe} src={PASTA + arquivo} width={largura} height={altura} fetchPriority="high" alt={alt} />
  </picture>
);

/** O teste do celular mora na abertura. No computador, quem aparece é a janela da seção de demonstração. */
export function NoCelular() {
  const [vez, setVez] = useState(0); // 0 = ainda na capa; cada recomeço monta o teste de novo
  const [pronto, setPronto] = useState(false);
  const [dica, setDica] = useState<string>(DICAS.capa);
  const caixa = useRef<HTMLDivElement>(null);
  const abrir = () => { if (!vez) { setDica(DICAS.cel.inicio); setVez(1); } };
  return (
    <div className="mexe" id="teste">
      <p className="dica"><Avatar /><span role="status">{sv(vez && !pronto ? DICAS.abrindo : dica)}</span></p>
      <div className="ap">
        <SoNoCelular classe="ap-m" arquivo="cel-vazio.webp" largura={848} altura={1680} alt="" />
        <div className="sim" ref={caixa}>
          <SoNoCelular arquivo="s-ini.webp" largura={742} altura={1589} alt="Tela inicial do Grana. no celular, com uma conta de exemplo" />
          {vez > 0 && <AppVivo key={vez} aparelho="cel" caixa={caixa} dizer={setDica} aoCarregar={() => setPronto(true)} />}
          {!pronto && <button type="button" className="toca" aria-busy={vez > 0} onClick={abrir}><span className="btn">{vez ? 'Abrindo…' : 'Colar um Pix de exemplo'}</span></button>}
        </div>
      </div>
      {vez > 0 && <button type="button" className="volta" disabled={!pronto} onClick={() => { setPronto(false); setDica(DICAS.cel.inicio); setVez((v) => v + 1); }}>Começar de novo</button>}
    </div>
  );
}

function NoComputador() {
  const janela = useRef<HTMLDivElement>(null);
  const abre = useRef<HTMLButtonElement>(null);
  const palco = useRef<HTMLDialogElement>(null);
  const dentro = useRef<HTMLDivElement>(null);
  const fecha = useRef<HTMLButtonElement>(null);
  const caixa = useRef<HTMLDivElement>(null);
  const saindo = useRef(false);
  const [aberto, setAberto] = useState(false);
  const [pronto, setPronto] = useState(false);
  const [dica, setDica] = useState<string>(DICAS.pc.inicio);

  /** A tela cresce de onde estava na página, e volta para lá. */
  const voo = useCallback(async (volta: boolean) => {
    const p = dentro.current, j = janela.current;
    if (!p?.animate || !j || window.matchMedia('(prefers-reduced-motion:reduce)').matches) return;
    const a = j.getBoundingClientRect(), b = p.getBoundingClientRect();
    if (!b.width) return;
    const de = { transform: `translate(${a.left + a.width / 2 - b.left - b.width / 2}px,${a.top + a.height / 2 - b.top - b.height / 2}px) scale(${a.width / b.width})`, opacity: 0.2 };
    const ate = { transform: 'none', opacity: 1 };
    await p.animate(volta ? [ate, de] : [de, ate], { duration: volta ? 220 : 420, easing: 'cubic-bezier(.2,.8,.2,1)' }).finished.catch(() => {});
  }, []);

  function abrir() {
    const d = palco.current;
    if (!d || d.open) return;
    const pagina = d.closest<HTMLElement>('.gl');
    if (pagina) {
      const folga = pagina.offsetWidth - pagina.clientWidth;
      pagina.classList.add('preso');
      if (folga > 0) pagina.style.paddingRight = `${folga}px`;
    }
    setDica(DICAS.pc.inicio);
    setAberto(true);
    d.showModal();
    fecha.current?.focus({ preventScroll: true });
    void voo(false);
  }
  const fechar = useCallback(() => {
    const d = palco.current;
    if (!d?.open || saindo.current) return;
    saindo.current = true;
    void voo(true).then(() => { saindo.current = false; d.close(); });
  }, [voo]);
  function fechou() {
    const pagina = palco.current?.closest<HTMLElement>('.gl');
    if (pagina) { pagina.classList.remove('preso'); pagina.style.paddingRight = ''; }
    setAberto(false);
    setPronto(false);
    abre.current?.focus({ preventScroll: true });
  }

  return (
    <>
      <div className="janela" ref={janela} onClick={abrir}>
        <img src={`${PASTA}janela.webp`} width={1920} height={1092} loading="lazy" alt="O Grana. aberto no navegador do computador, com cofrinhos, gráficos, orçamento, faturas e o Granachat do lado direito" />
        <button type="button" className="btn" ref={abre}><Icone nome="expandir" />Clica pra mexer</button>
      </div>
      <dialog
        className="palco"
        ref={palco}
        aria-label="Demonstração do Grana. no computador"
        onClick={(e: MouseEvent) => { if (!dentro.current?.contains(e.target as Node)) fechar(); }}
        onCancel={(e) => { e.preventDefault(); fechar(); }}
        onClose={fechou}
      >
        <div className="palco-in" ref={dentro}>
          <div className="palco-b">
            <p className="dica"><Avatar /><span role="status">{sv(dica)}</span></p>
            <button type="button" className="fecha" ref={fecha} onClick={fechar}><Icone nome="fechar" />Fechar</button>
          </div>
          <div className="sim" ref={caixa}>
            {aberto && <AppVivo aparelho="pc" caixa={caixa} dizer={setDica} aoCarregar={() => setPronto(true)} fechar={fechar} />}
            {aberto && !pronto && <div className="toca" role="status"><span>Abrindo…</span></div>}
          </div>
        </div>
      </dialog>
    </>
  );
}

export default function Demo() {
  return (
    <section className="sec demo" id="demo"><div className="w">
      <div className="demo-t">
        <h2>{sv('Quer ver funcionando? Mexe aqui mesmo.')}</h2>
        <p className="lead">{sv('Com uma conta de exemplo, dá pra colar um Pix e ver o mês mudar.')}</p>
      </div>
      <NoComputador />
    </div></section>
  );
}
