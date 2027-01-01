/** Pausas entre as tentativas. Depois da última, desiste: pode ser um bloqueador. */
export const ESPERAS_MS = [2000, 5000, 15000, 30000];

/**
 * Carrega de novo um script das tags que falhou (rede do celular), no mesmo endereço e com os mesmos
 * tratadores. A fila da tag fica na janela, então nada é enviado duas vezes. Devolve como parar.
 */
export function insistirNosScripts(win: Window, doc: Document, nosso: RegExp, aoTrocar: (velho: HTMLScriptElement, novo: HTMLScriptElement) => void = () => {}): () => void {
  const falhas = new Map<string, number>();
  const esperas = new Set<ReturnType<typeof setTimeout>>();
  const aoFalhar = (evento: Event) => {
    const velho = evento.target as HTMLScriptElement | null;
    if (velho?.tagName !== 'SCRIPT' || !nosso.test(velho.src)) return;
    const vez = falhas.get(velho.src) ?? 0;
    if (vez >= ESPERAS_MS.length) return;
    falhas.set(velho.src, vez + 1);
    const tentar = () => {
      // Fora da página de vendas nada carrega. Se a pessoa voltar antes de a medição parar, segue daqui.
      if (win.location.pathname !== '/') { agendar(500); return; }
      const novo = doc.createElement('script');
      novo.async = true;
      if (velho.id) novo.id = velho.id;
      if (velho.referrerPolicy) novo.referrerPolicy = velho.referrerPolicy;
      novo.onload = velho.onload;
      novo.onerror = velho.onerror;
      novo.src = velho.src;
      velho.remove();
      aoTrocar(velho, novo);
      doc.head.appendChild(novo);
    };
    const agendar = (ms: number) => { const espera = setTimeout(() => { esperas.delete(espera); tentar(); }, ms); esperas.add(espera); };
    agendar(ESPERAS_MS[vez]);
  };
  // Erro de script não sobe pela página: só a fase de captura na janela o recebe.
  win.addEventListener('error', aoFalhar, true);
  return () => { win.removeEventListener('error', aoFalhar, true); esperas.forEach(clearTimeout); esperas.clear(); };
}
