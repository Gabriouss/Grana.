import type { PieSlice } from '@/components/PieChart';
import { CATEGORIES } from '@/lib/types';
import { CATEGORIA_SOBRA, COR_SOBRA } from '@/lib/sobra-lancamento';

/**
 * Cores de categoria dos gráficos, e o agrupamento das fatias pequenas.
 *
 * ── Como a cor é escolhida ─────────────────────────────────────────────────
 *
 * Por NOME de categoria, nunca por posição na lista de fatias. Se a cor
 * seguisse o ranking, trocar o filtro de período repintaria as categorias
 * sobreviventes e a mesma "Alimentação" mudaria de cor entre duas telas.
 *
 * Este módulo existe para isso e para o agrupamento da cauda. A PALETA em si
 * é a mesma de `CATEGORIES` (lib/types.ts), que é também a que fica gravada
 * em `transactions.color` e vale para chip, ponto e etiqueta — gráfico e
 * resto do app falam a mesma língua de cor.
 */

/* As cores da marca, em tom pastel, exatamente as de `CATEGORIES`
   (lib/types.ts). Uma rodada anterior trocou isto por uma paleta de oito
   matizes saturadas escolhida para maximizar separação sob daltonismo; foi
   revertida a pedido do autor, porque o pastel é decisão de marca tomada no
   início do projeto e a paleta vívida descaracterizava a tela.

   O CUSTO fica registrado, medido com o validador do skill de dataviz contra
   o fundo `paperRaised`: Saúde (#74a17c) e Lazer (#c66f8e) ficam com ΔE 3.1
   sob deuteranopia, e Moradia (#93739e) e Alimentação (#bb6b60) com ΔE 10.8
   em visão normal, abaixo do piso de 15. Ou seja, alguns pares são difíceis
   de distinguir só pela cor.

   O que compensa isso é a legenda: ela lista TODAS as fatias com nome e
   porcentagem, então nenhuma informação do gráfico depende apenas da cor.
   Essa é a condição para a paleta pastel poder ficar. */
const CORES_FIXAS = CATEGORIES.filter((c) => c.name !== 'Outros');

/* Derivado de `CATEGORIES`, não copiado dela.
   O comentário acima já dizia "exatamente as de CATEGORIES" desde que o
   módulo existe, e mesmo assim eram duas listas de oito hexes em arquivos
   diferentes, mantidas em sincronia só por boa vontade: mudar a cor de uma
   categoria em `lib/types.ts` repintava o chip e a etiqueta e deixava o
   gráfico com a cor antiga, sem erro em lugar nenhum. Agora não há como. */
const PALETA = CORES_FIXAS.map((c) => c.color);

/* Cinza para "Outros": é o balde do que não tem identidade própria, e ler
   como neutro aqui é o comportamento desejado. */
const NEUTRO = CATEGORIES.find((c) => c.name === 'Outros')!.color;

/** Cada categoria fixa do app ocupa o slot da própria cor de marca. */
const SLOT_FIXO: Record<string, number> = Object.fromEntries(
  CORES_FIXAS.map((c, i) => [c.name, i])
);

/** Hash estável: a mesma categoria personalizada cai sempre no mesmo slot. */
function hashSlot(nome: string): number {
  let h = 0;
  for (let i = 0; i < nome.length; i++) h = (h * 31 + nome.charCodeAt(i)) | 0;
  return Math.abs(h) % PALETA.length;
}

/** Cor de uma categoria dentro de um gráfico. */
export function corDaCategoria(nome: string): string {
  if (nome === 'Outros') return NEUTRO;
  /* Pelo hash cairia na cor de Saúde. Fica fora de PALETA para não mudar o slot das personalizadas. */
  if (nome === CATEGORIA_SOBRA) return COR_SOBRA;
  const fixo = SLOT_FIXO[nome];
  return PALETA[fixo !== undefined ? fixo : hashSlot(nome)];
}

/**
 * Teto de fatias de um donut. Acima disso as fatias viram lascas, os rótulos
 * se empilham na borda e a leitura "de relance" que justifica a forma deixa de
 * existir. Seis é o limite recomendado para parte-de-todo.
 */
export const MAX_FATIAS = 6;

/**
 * Sem teto: toda categoria com gasto no período vira fatia e linha de legenda.
 *
 * É o que a Início e a aba Gráficos passam como `max` desde 08/12/2026. O
 * Gabriel viu a pizza da Início sem algumas categorias ("na home, todas as
 * categorias precisam aparecer"): com o teto de seis, a sexta categoria em
 * diante sumia dentro de "Outros", junto com a categoria "Outros" real. O
 * medo que justificava o teto (rótulos empilhados nas lascas) já é tratado no
 * `PieChart`, que só escreve a porcentagem em fatia de 8% ou mais e com 20°
 * de folga; quem carrega o resto é a legenda, que lista todas.
 */
export const TODAS_AS_FATIAS = Number.POSITIVE_INFINITY;

/**
 * Ordena, recolore e dobra a cauda em "Outros".
 *
 * O agrupamento acontece aqui, junto da lista de fatias, e não dentro do
 * gráfico: a legenda ao lado precisa contar exatamente a mesma história, e uma
 * legenda com sete linhas ao lado de um donut de seis fatias seria pior que o
 * problema original.
 */
export function prepararFatias(fatias: PieSlice[], max: number = MAX_FATIAS): PieSlice[] {
  const ordenadas = [...fatias]
    .filter((f) => f.value > 0)
    .sort((a, b) => b.value - a.value)
    .map((f) => ({ ...f, color: corDaCategoria(f.name) }));

  if (ordenadas.length <= max) return ordenadas;

  const visiveis = ordenadas.slice(0, max - 1);
  const resto = ordenadas.slice(max - 1);
  const jaTemOutros = visiveis.find((f) => f.name === 'Outros');
  const somaResto = resto.reduce((s, f) => s + f.value, 0);

  if (jaTemOutros) {
    jaTemOutros.value += somaResto;
    return visiveis.sort((a, b) => b.value - a.value);
  }

  return [...visiveis, { name: 'Outros', color: NEUTRO, value: somaResto }];
}

/** Categoria que a legenda pode abrir; um agrupamento de categorias não tem destino único. */
export function categoriaDaFatia(
  fatia: Pick<PieSlice, 'name'>,
  originais: ReadonlyArray<Pick<PieSlice, 'name' | 'value'>>,
  max: number = MAX_FATIAS
): string | null {
  const ordenadas = originais.filter(f => f.value > 0).sort((a, b) => b.value - a.value);
  if (fatia.name !== 'Outros' || ordenadas.length <= max) {
    return ordenadas.some(f => f.name === fatia.name) ? fatia.name : null;
  }
  const visiveis = ordenadas.slice(0, max - 1);
  const componentes = new Set(ordenadas.slice(max - 1).map(f => f.name));
  if (visiveis.some(f => f.name === 'Outros')) componentes.add('Outros');
  return componentes.size === 1 && componentes.has('Outros') ? 'Outros' : null;
}

/**
 * A porcentagem que a legenda escreve ao lado de uma fatia.
 *
 * Existe para a legenda e o rótulo desenhado no arco dizerem o MESMO número.
 * Em 17/09/2026 a auditoria viu o arco com 59% e a legenda com 58% na mesma
 * fatia da Início: a tela arredondava a porcentagem antes de entregar ao
 * gráfico (58,4 → 58) e o `PieChart`, cujo contrato é receber VALOR e calcular
 * a fatia sozinho, recalculava sobre a soma dos já arredondados — 58/99 volta
 * 59. Duas contas, duas bases, um ponto de diferença na tela.
 *
 * A regra agora é uma só: quem desenha e quem legenda partem do valor bruto e
 * do mesmo total.
 */
export function percentualDaFatia(valor: number, total: number): number {
  return total > 0 ? Math.round((valor / total) * 100) : 0;
}

/** Legenda compacta sem rótulos externos. Distribui os pontos que faltam
 * pelos maiores restos, mantendo a ordem e os valores reais das fatias. */
export function percentuaisDaLegenda(fatias: readonly PieSlice[], total: number): number[] {
  if (total <= 0) return fatias.map(() => 0);
  const exatos = fatias.map(fatia => (fatia.value / total) * 100);
  const inteiros = exatos.map(Math.floor);
  const faltam = 100 - inteiros.reduce((soma, n) => soma + n, 0);
  const restos = exatos.map((n, i) => ({ i, resto: n - inteiros[i] }));
  restos.sort((a, b) => b.resto - a.resto);
  for (const { i } of restos.slice(0, faltam)) inteiros[i]++;
  return inteiros;
}
