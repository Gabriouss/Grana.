import { useEffect, useId, useRef, useState, type MouseEvent, type ReactNode, type TransitionEvent } from 'react';
import { semViuva } from '@/lib/sem-viuva';

export const PASTA = '/telas/landing-nova/';
/** Um ponto transparente, para a largura que não mostra a imagem não baixar o arquivo dela. */
export const VAZIA = 'data:image/gif;base64,R0lGODlhAQABAAAAACH5BAEKAAEALAAAAAABAAEAAAICTAEAOw==';

const NB = '\u00a0';
/**
 * Evita palavra viúva nos textos da landing e mantém "Play Store" indivisível.
 * Usa `semViuva` e cobre pares maiores que o teto de 14 caracteres do app
 * (na landing as colunas comportam até 24 caracteres sem partir palavra).
 */
export function sv(texto: string): string {
  const base = semViuva(texto.replace(/Play Store/g, `Play${NB}Store`));
  return base.replace(/(\S+) (\S+)$/, (tudo, a: string, b: string) =>
    a.length + 1 + b.length <= 24 ? `${a}${NB}${b}` : tudo);
}

/**
 * Painel expansível com animação de altura por `grid-template-rows` (funciona
 * também no Safari, sem depender de `interpolate-size` ou `::details-content`).
 * Mantém `overflow: visible` só depois que termina de abrir, para cabeçalhos
 * fixos (`sticky`) continuarem funcionando.
 */
export function Sanfona({
  classe,
  inicial = false,
  gatilho,
  children,
}: {
  classe: string;
  inicial?: boolean;
  gatilho: (aberto: boolean) => ReactNode;
  children: ReactNode;
}) {
  const [aberto, setAberto] = useState(inicial);
  const [solto, setSolto] = useState(inicial);
  const id = useId();
  const corpo = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const el = corpo.current;
    if (!el) return;
    if (aberto) el.removeAttribute('inert');
    else el.setAttribute('inert', '');
  }, [aberto]);

  function alternar() {
    setAberto((v) => {
      const proximo = !v;
      if (!proximo) setSolto(false);
      else if (typeof window !== 'undefined' && window.matchMedia('(prefers-reduced-motion:reduce)').matches) setSolto(true);
      return proximo;
    });
  }

  function fimTransicao(e: TransitionEvent<HTMLDivElement>) {
    if (e.target === e.currentTarget && e.propertyName === 'grid-template-rows' && aberto) setSolto(true);
  }

  return (
    <div className={aberto ? `${classe} on` : classe} data-aberto={aberto ? 'true' : 'false'}>
      <button type="button" className="sanfona-g" aria-expanded={aberto} aria-controls={id} onClick={alternar}>
        {gatilho(aberto)}
      </button>
      <div
        id={id}
        ref={corpo}
        className={`sanfona-c${aberto ? ' on' : ''}${solto ? ' solto' : ''}`}
        aria-hidden={!aberto}
        onTransitionEnd={fimTransicao}
      >
        <div className="sanfona-in">{children}</div>
      </div>
    </div>
  );
}

/** Leva a uma seção sem mudar o endereço: hash novo mexeria na medição da página. */
export function irPara(id: string) {
  const alvo = document.getElementById(id);
  if (!alvo) return;
  const calmo = window.matchMedia('(prefers-reduced-motion:reduce)').matches;
  alvo.scrollIntoView({ behavior: calmo ? 'auto' : 'smooth', block: 'start' });
  alvo.focus({ preventScroll: true });
}

export function LinkSecao({ para, classe, children }: { para: string; classe?: string; children: ReactNode }) {
  const ir = (e: MouseEvent) => {
    if (e.metaKey || e.ctrlKey || e.shiftKey || e.altKey) return;
    e.preventDefault();
    irPara(para);
  };
  return <a className={classe} href={`#${para}`} onClick={ir}>{children}</a>;
}

/**
 * Poses do Granabô. `parada` é o que vem no HTML e o que fica para quem pediu
 * menos movimento; `anima` só baixa quando a pose chega perto da tela. Para
 * trocar uma pose pelo 3D aprovado, basta mudar os dois nomes aqui.
 */
const POSES = {
  loop: { parada: 'granabo-loop-512-parado.webp', anima: 'granabo-loop-512.webp' },
  feliz: { parada: 'granabo-feliz-768-parado.webp', anima: 'granabo-feliz-768.webp' },
  tresQuartos: { parada: 'granabo-tres-quartos-512-parado.webp', anima: 'granabo-tres-quartos-512.webp' },
  frente: { parada: 'granabo-frente-328-parado.webp', anima: 'granabo-frente-328.webp' },
} as const satisfies Record<string, { parada: string; anima: string | null }>;

export function Granabo({ pose, classe, lado, alt = '' }: { pose: keyof typeof POSES; classe?: string; lado: number; alt?: string }) {
  const { parada, anima }: { parada: string; anima: string | null } = POSES[pose];
  const img = useRef<HTMLImageElement>(null);
  const [arquivo, setArquivo] = useState(parada);

  useEffect(() => {
    const el = img.current;
    if (!el || !anima || !('IntersectionObserver' in window)) return;
    const calmo = window.matchMedia('(prefers-reduced-motion:reduce)');
    if (calmo.matches) return;
    let vivo = true;
    const o = new IntersectionObserver((vs) => {
      if (!vs.some((v) => v.isIntersecting)) return;
      o.disconnect();
      // Troca só com o arquivo inteiro: a pose parada nunca some no meio do caminho.
      const novo = new Image();
      novo.onload = () => { if (vivo && !calmo.matches) setArquivo(anima); };
      novo.src = PASTA + anima;
    }, { root: el.closest('dialog') ? null : el.closest('.gl'), rootMargin: '300px 0px' });
    o.observe(el);
    const mudou = () => { if (calmo.matches) setArquivo(parada); };
    calmo.addEventListener('change', mudou);
    return () => { vivo = false; o.disconnect(); calmo.removeEventListener('change', mudou); };
  }, [parada, anima]);

  return <img ref={img} className={classe} src={PASTA + arquivo} width={lado} height={lado} loading="lazy" alt={alt} />;
}

/** Avatar pequeno da conversa: usa o mesmo arquivo da pose de frente, sem baixar outro. */
export function Avatar() {
  return <Granabo pose="frente" lado={328} />;
}

export function Tela({ arquivo, alt, classe = 'cel', cedo = false }: { arquivo: string; alt: string; classe?: string; cedo?: boolean }) {
  return <img className={classe || undefined} src={PASTA + arquivo} width={848} height={1680} loading={cedo ? 'eager' : 'lazy'} alt={alt} />;
}
