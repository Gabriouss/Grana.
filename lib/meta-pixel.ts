import { CHAVES_CAMPANHA, valorDeCampanhaValido } from './consentimento-marketing';
import { insistirNosScripts } from './insistir-script';

/** Preparação somente. A liberação operacional é independente do consentimento. */
export type EventoPixel = 'PageView' | 'ViewContent' | 'InitiateCheckout';
export type PlanoPixel = 'mensal' | 'semestral' | 'anual';
export type ConfigPixel = { id?: string; liberado: boolean };
type Transporte = { iniciar: (id: string) => void; pronto: () => boolean; enviar: (id: string, evento: EventoPixel, dados: object, eventoId: string) => void; parar: () => void };

export function criarPixel(config: ConfigPixel, permitido: () => boolean, publico: () => boolean, transporte: Transporte, uuid: () => string) {
  let iniciado = false;
  const unicos = new Set<string>();
  const configurado = /^\d{5,25}$/.test(config.id ?? '') && config.liberado;
  const autorizado = () => configurado && permitido() && publico();
  function sincronizar() {
    if (!autorizado()) {
      if (iniciado) transporte.parar();
      iniciado = false;
      return;
    }
    if (!iniciado) { transporte.iniciar(config.id!); iniciado = true; }
  }
  return {
    estado: () => !configurado ? 'Não configurado' : !permitido() ? 'Sem consentimento' : !publico() ? 'Bloqueado para validação' : 'Em teste',
    sincronizar,
    evento(evento: EventoPixel, plano?: PlanoPixel): boolean {
      // A lista existe em runtime também: Purchase/CAPI e parâmetros livres não entram.
      if (!['PageView', 'ViewContent', 'InitiateCheckout'].includes(evento)) return false;
      if (evento === 'InitiateCheckout' && plano !== 'mensal' && plano !== 'semestral' && plano !== 'anual') return false;
      sincronizar();
      if (!autorizado() || !transporte.pronto()) return false; // Sem fila ou replay retroativo.
      if (evento !== 'InitiateCheckout' && unicos.has(evento)) return false;
      const dados = evento === 'PageView' ? {} : { content_type: 'product', content_ids: [evento === 'ViewContent' ? 'grana-assinatura' : `grana-${plano}`] };
      transporte.enviar(config.id!, evento, dados, uuid());
      unicos.add(evento);
      return true;
    },
    parar() { if (iniciado) transporte.parar(); iniciado = false; },
  };
}

type FilaPixel = ((...args: unknown[]) => void) & { queue: unknown[][]; callMethod?: (...args: unknown[]) => void; push?: FilaPixel; loaded?: boolean; version?: string; disablePushState?: boolean };

export function limparIdsMeta(win: Window, doc: Document) {
  const host = win.location.hostname.split('.');
  for (const nome of ['_fbp', '_fbc']) {
    doc.cookie = `${nome}=; Max-Age=0; Path=/; SameSite=Lax`;
    for (let i = 0; i < host.length - 1; i++) doc.cookie = `${nome}=; Max-Age=0; Path=/; Domain=.${host.slice(i).join('.')}; SameSite=Lax`;
  }
}

/* Âncoras das seções da landing (components/landing-nova e app/index.tsx). Estas ficam no endereço, porque
   a página rola até elas. Qualquer outra é retirada por `limparEnderecoDaMedicao` antes de medir. */
const SECOES_DA_LANDING = ['#inicio', '#demo', '#reconhece', '#planos', '#aviso', '#baixar',
  '#produto', '#precos', '#faq', '#beneficios', '#garantia', '#granachat', '#habitos', '#no-bolso',
  '#objecoes', '#painel-web', '#registro-rapido', '#teste', '#conteudo-principal', '#preferencias-privacidade'];

// Só para a medição na raiz. Não ampliar os códigos repassados ao checkout ou ao aviso de iPhone.
const NOME_CAMPANHA = /^Grana\. (?:Janeiro|Fevereiro|Março|Abril|Maio|Junho|Julho|Agosto|Setembro|Outubro|Novembro|Dezembro) 20\d{2} \d{1,2}\.\d{1,2}\.\d{1,2}$/;
// Identificador de campanha, conjunto ou anúncio no formato observado na Meta. O prefixo não comprova a origem.
const ID_META = /^120\d{15}$/;
const CHAVES_COM_ID_META = ['utm_campaign', 'utm_term', 'utm_content', 'utm_id'];
function parametroDeMedicaoValido(chave: string, valor: string): boolean {
  if (chave === 'utm_campaign' && NOME_CAMPANHA.test(valor)) return true;
  if (CHAVES_COM_ID_META.includes(chave) && ID_META.test(valor)) return true;
  if (chave === 'utm_id') return valor === 'campanha_teste';
  return CHAVES_CAMPANHA.includes(chave) && valorDeCampanhaValido(valor);
}

/** Aplicativos da Meta: o navegador do Android informa só o pacote, sem dado da pessoa. */
const APPS_META = /^android-app:\/\/com\.(?:instagram\.(?:android|lite|barcelona)|facebook\.(?:katana|lite|orca))\/?$/;

/** De onde a visita veio, sem caminho nem parâmetros. Origem que não dá para reduzir vira visita direta. */
export function origemSemCaminho(referrer: string): string {
  if (!referrer || APPS_META.test(referrer)) return referrer;
  try {
    const url = new URL(referrer);
    if (/^https?:$/.test(url.protocol)) return url.origin + '/';
    const app = `${url.protocol}//${url.host}/`;
    return APPS_META.test(app) ? app : '';
  } catch { return ''; }
}

/**
 * Tira do endereço e da origem o que não pode chegar à Meta nem à Microsoft, para medir a visita em vez de
 * perdê-la. Roda na entrada do app (index.js), antes do roteador, que guarda o endereço lido e o regrava,
 * e de novo antes de cada sincronização das tags. Quem autoriza a medição continua sendo `paginaPublicaLimpa`.
 *
 * Só mexe em `/`. O login volta por `/auth/callback` e `/auth/recuperar`, únicos endereços em que o Supabase
 * lê o retorno (`lib/cliente-sessao-local.ts`): um campo desses que chegue à raiz não serve a ninguém e sai.
 */
export function limparEnderecoDaMedicao(win: Window, doc: Document): void {
  try {
    const { pathname, search, hash } = win.location;
    if (pathname !== '/') return;
    const ancora = SECOES_DA_LANDING.includes(hash) ? hash : '';
    const entrada = new URLSearchParams(search);
    const saida = new URLSearchParams();
    let sobrou = ancora !== hash;
    for (const [chave, valor] of entrada) {
      if (entrada.getAll(chave).length === 1 && parametroDeMedicaoValido(chave, valor)) saida.append(chave, valor);
      else sobrou = true;
    }
    if (sobrou) {
      const query = saida.toString();
      win.history.replaceState(win.history.state, '', pathname + (query ? '?' + query : '') + ancora);
    }
    const origem = origemSemCaminho(doc.referrer);
    if (origem !== doc.referrer) Object.defineProperty(doc, 'referrer', { configurable: true, get: () => origem });
  } catch { /* Sem limpeza, `paginaPublicaLimpa` recusa e nada é medido. */ }
}

/** Clarity e Pixel leem a URL inteira e o referrer. Um campo inválido ou repetido bloqueia os dois. */
export function paginaPublicaLimpa(location: Pick<Location, 'pathname' | 'search' | 'hash'> & { href?: string }, referrer: string): boolean {
  if (location.pathname !== '/' || (location.hash && !SECOES_DA_LANDING.includes(location.hash))) return false;
  const vistas = new Set<string>();
  for (const [chave, valor] of new URLSearchParams(location.search)) {
    if (vistas.has(chave) || !parametroDeMedicaoValido(chave, valor)) return false;
    vistas.add(chave);
  }
  try {
    if (location.href) {
      const atual = new URL(location.href);
      if (atual.username || atual.password || !/^https?:$/.test(atual.protocol)) return false;
    }
    if (!referrer || APPS_META.test(referrer)) return true;
    const url = new URL(referrer);
    return /^https?:$/.test(url.protocol) && (referrer === url.origin || referrer === url.origin + '/');
  } catch { return false; }
}

export function transportePixelWeb(win: Window, doc: Document, aoPronto: () => void = () => {}): Transporte {
  const globals = win as unknown as { fbq?: FilaPixel; _fbq?: FilaPixel };
  let script: HTMLScriptElement | null = null, fila: FilaPixel | undefined, pronto = false, desistir = () => {};
  return {
    iniciar(id) {
      // Tags externas preexistentes não são assumidas como nossas nem reaproveitadas.
      if (globals.fbq || doc.querySelector('script[src*="fbevents.js"]')) return;
      fila = Object.assign((...args: unknown[]) => {
        if (fila?.callMethod) fila.callMethod(...args); else fila?.queue.push(args);
      }, { queue: [] as unknown[][], loaded: true, version: '2.0' });
      fila.push = fila;
      // Sem isto a Meta conta um PageView extra, sem eventID, a cada pushState (os botões levam a #precos).
      fila.disablePushState = true;
      globals.fbq = globals._fbq = fila;
      fila('consent', 'grant');
      fila('set', 'autoConfig', false, id);
      fila('init', id); // Sem advanced matching, formulário ou dados do usuário.
      desistir = insistirNosScripts(win, doc, /^https:\/\/connect\.facebook\.net\//, (velho, novo) => { if (velho === script) script = novo; });
      script = doc.createElement('script');
      script.async = true;
      script.src = 'https://connect.facebook.net/en_US/fbevents.js';
      script.referrerPolicy = 'no-referrer';
      script.onload = () => { pronto = true; aoPronto(); };
      script.onerror = () => { pronto = false; console.warn('[marketing] Pixel indisponível'); };
      doc.head.appendChild(script);
    },
    pronto: () => pronto,
    enviar(id, evento, dados, eventoId) { fila?.('trackSingle', id, evento, dados, { eventID: eventoId }); },
    parar() {
      pronto = false;
      desistir();
      if (fila) { fila.queue.length = 0; fila('consent', 'revoke'); fila.queue.length = 0; }
      if (script) { script.onload = null; script.onerror = null; script.remove(); }
      if (fila && globals.fbq === fila) { delete globals.fbq; delete globals._fbq; }
      fila = undefined; script = null;
      // Só os IDs publicitários conhecidos; não toca sessão nem outros cookies.
      limparIdsMeta(win, doc);
    },
  };
}
