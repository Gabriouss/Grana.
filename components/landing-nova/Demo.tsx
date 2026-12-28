import { useCallback, useEffect, useLayoutEffect, useRef, useState, type MouseEvent, type RefObject } from 'react';
import { MENSAGEM_LANCAMENTO_TESTE } from '@/components/TesteInterativo';
import { ROTA_TESTE, ROTA_TESTE_CELULAR } from '@/lib/modo-teste';
import { FASE } from '@/lib/oferta-landing';
import Icone from './Icone';
import { Avatar, LinkSecao, PASTA, sv } from './pecas';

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
  menu: 'Agora é só escolher “Colar comprovante”.',
  colado: 'Pix colado. Agora é com o “Reconhecer dados”.',
  rec: 'Valor, data e categoria já vieram. Falta só salvar.',
} as const;

type Aparelho = 'cel' | 'pc';
const MEDIDAS = { cel: { largura: 360, topo: 0.0736 }, pc: { largura: 1527, topo: 0 } } as const;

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
    if (campo?.tagName !== 'TEXTAREA' || campo.getAttribute('aria-label') !== 'Texto do comprovante' || campo.value) return;
    // O React só enxerga o texto se ele entrar pelo `value` original do navegador.
    Object.getOwnPropertyDescriptor(janela.HTMLTextAreaElement.prototype, 'value')?.set?.call(campo, PIX);
    campo.dispatchEvent(new janela.Event('input', { bubbles: true }));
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
        if (quadro.current) largar.current = acompanhar(quadro.current, aparelho, dizer, fechar);
        aoCarregar();
      }}
      style={{ top: m.topo, width: largura, height: m.altura, transform: `scale(${m.escala})` }}
    />
  );
}

function NoCelular() {
  const [vez, setVez] = useState(0); // 0 = ainda na capa; cada recomeço monta o teste de novo
  const [pronto, setPronto] = useState(false);
  const [dica, setDica] = useState<string>(DICAS.cel.inicio);
  const caixa = useRef<HTMLDivElement>(null);
  const abrir = () => { if (!vez) setVez(1); };
  return (
    <div className="mexe" id="teste">
      <p className="dica"><Avatar /><span role="status">{sv(dica)}</span></p>
      <div className="ap">
        <img className="ap-m" src={`${PASTA}cel-vazio.webp`} width={848} height={1680} loading="lazy" alt="" />
        <div className="sim" ref={caixa}>
          <img src={`${PASTA}s-ini.webp`} width={742} height={1589} loading="lazy" alt="Tela inicial do Grana. no celular, com uma conta de exemplo" />
          {vez > 0 && <AppVivo key={vez} aparelho="cel" caixa={caixa} dizer={setDica} aoCarregar={() => setPronto(true)} />}
          {!pronto && <button type="button" className="toca" aria-busy={vez > 0} onClick={abrir}><span className="btn">{vez ? 'Abrindo…' : 'Toca pra mexer'}</span></button>}
        </div>
      </div>
      <button type="button" className="volta" disabled={!pronto} onClick={() => { setPronto(false); setDica(DICAS.cel.inicio); setVez((v) => v + 1); }}>Começar de novo</button>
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
      <NoCelular />
      <NoComputador />
      <div className="dois">
        <div><h3>{sv('Anota no celular, confere no computador.')}</h3><p>{sv('É a mesma conta nos dois. O gasto que você anotou na rua já está lá quando você abre o notebook.')}</p></div>
        <div>
          <h3>Gostou?</h3>
          <p>{sv(FASE === 'hoje' ? 'Quem assina usa pela web, no navegador, e também no app de Android.' : 'Dá pra levar no Android ou usar pela web, no navegador.')}</p>
          <div className="acoes"><LinkSecao para="planos" classe="btn">Ver os planos</LinkSecao></div>
        </div>
      </div>
    </div></section>
  );
}
