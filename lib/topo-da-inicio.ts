/**
 * "Já estou na Início": a logo da web pede para a tela voltar ao topo. Só um
 * aviso entre a barra e a tela, sem estado nem rota. No celular ninguém ouve.
 */
const ouvintes = new Set<() => void>();

export function pedirTopoDaInicio() {
  ouvintes.forEach((ir) => ir());
}

export function aoPedirTopoDaInicio(ir: () => void): () => void {
  ouvintes.add(ir);
  return () => { ouvintes.delete(ir); };
}
