import { outrosPorUltimo } from './ordem-categorias';

type CompraPesquisavel = { description?: string | null; category?: string | null; color?: string };

/** Mesma busca de Lançamentos: descrição ou categoria, sem distinguir maiúsculas. */
export function casaComBusca(compra: CompraPesquisavel, consulta: string): boolean {
  const termo = consulta.trim().toLowerCase();
  return !termo || (compra.description ?? '').toLowerCase().includes(termo) || (compra.category ?? '').toLowerCase().includes(termo);
}

/** Chips de filtro de Débito e Pix e de Crédito: alfabeto, com "Outros" no fim. */
export function opcoesDeCategoria(compras: ReadonlyArray<CompraPesquisavel>): [string, string][] {
  const opcoes = new Map<string, string>();
  for (const compra of compras) {
    if (compra.category && !opcoes.has(compra.category)) opcoes.set(compra.category, compra.color ?? '');
  }
  return outrosPorUltimo([...opcoes.entries()].sort((a, b) => a[0].localeCompare(b[0], 'pt-BR')), ([nome]) => nome);
}

/** Categoria ausente nesta fatura equivale a Todas; a seleção guardada não é apagada. */
export function filtrarCompras<T extends CompraPesquisavel>(compras: ReadonlyArray<T>, consulta: string, categoria: string | null): T[] {
  const efetiva = categoria && compras.some(t => t.category === categoria) ? categoria : null;
  return compras.filter(t => (!efetiva || t.category === efetiva) && casaComBusca(t, consulta));
}

/**
 * "Compras filtradas" só entra quando soma algo que a tela ainda não diz: com
 * filtro ativo e resultado, e com um cartão selecionado (o cabeçalho dele mostra
 * a fatura inteira) ou dois ou mais cartões na lista. Com um cartão só na visão
 * Total, o cabeçalho do cartão já traz o mesmo número.
 */
export function mostrarComprasFiltradas({ filtroAtivo, comprasVisiveis, cartaoSelecionado, cartoesNaLista }:
  { filtroAtivo: boolean; comprasVisiveis: number; cartaoSelecionado: boolean; cartoesNaLista: number }): boolean {
  return filtroAtivo && comprasVisiveis > 0 && (cartaoSelecionado || cartoesNaLista >= 2);
}
