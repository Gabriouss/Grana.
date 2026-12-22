/* Uma regra só para toda barra e lista de categorias (Gabriel, 21/12/2026):
   "Outros" fecha a fila, venha a ordem de uso, de alfabeto ou de criação, e
   com categorias da pessoa no meio. Estável: o resto não troca de lugar. */
const ehOutros = (nome: string) => nome.trim().toLowerCase() === 'outros';

export function outrosPorUltimo<T>(lista: readonly T[], nomeDe: (item: T) => string): T[] {
  return [...lista.filter((item) => !ehOutros(nomeDe(item))), ...lista.filter((item) => ehOutros(nomeDe(item)))];
}
