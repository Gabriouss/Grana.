/* Adia um trabalho de foco para depois do primeiro quadro (21/12/2026).

   Ao trocar de aba, as cargas de foco das telas começavam no mesmo passo
   que mostrava a aba: as consultas montadas ali e os estados marcados como
   "carregando" ocupavam a linha de execução do JavaScript antes de a aba
   nova aparecer (medido no Pixel_8: de 100 a 350 ms a mais até o primeiro
   quadro). Adiado um quadro, a aba aparece primeiro e a carga segue igual,
   uns 16 ms depois. Devolve a função que cancela, para a limpeza do foco. */
export function depoisDoQuadro(trabalho: () => void): () => void {
  /* Sem quadros para esperar (fora do app e do navegador, como nos testes
     de Node), roda na hora, como antes. */
  if (typeof requestAnimationFrame !== 'function') {
    trabalho();
    return () => {};
  }
  let timer: ReturnType<typeof setTimeout> | undefined;
  let cancelado = false;
  const rodar = () => { if (!cancelado) trabalho(); };
  const quadro = requestAnimationFrame(() => { timer = setTimeout(rodar, 0); });
  return () => {
    cancelado = true;
    cancelAnimationFrame(quadro);
    if (timer !== undefined) clearTimeout(timer);
  };
}
