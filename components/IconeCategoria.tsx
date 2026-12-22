import IconeGrana, { ICONES_GRANA, type NomeIconeGrana } from '@/components/IconeGrana';
import { lerIconesCategoria } from '@/lib/categorias-icones';
import { corVisivel } from '@/lib/cor-visivel';
import { theme } from '@/lib/theme';
import { useIconesCategoria } from '@/lib/use-icones-categoria';

const PADRAO = new Map<string, NomeIconeGrana>([
  ['Alimentação', 'mercado'],
  ['Moradia', 'casa'],
  ['Transporte', 'transporte'],
  ['Lazer', 'lazer'],
  ['Saúde', 'saude'],
  ['Assinaturas', 'assinatura'],
  ['Salário', 'dinheiro'],
  ['Investimentos', 'grafico'],
]);

/** Os ícones oferecidos ao criar ou editar uma categoria. O rótulo falado vem de `ICONES_GRANA`. */
export const ICONES_CATEGORIA: readonly NomeIconeGrana[] = [
  'mercado', 'cafe', 'casa', 'transporte', 'lazer', 'saude', 'assinatura', 'dinheiro',
  'grafico', 'energia', 'viagem', 'cofre', 'meta', 'trofeu', 'carteira', 'credito',
  'boleto', 'banco', 'pix', 'recibo', 'camera', 'audio', 'calendario', 'outros',
];

const valido = (icone?: string | null): icone is NomeIconeGrana => !!icone && Object.hasOwn(ICONES_GRANA, icone);

/** Ícone gravado na categoria, depois o escolhido na conta, depois o padrão do nome. */
export function resolverIconeCategoria(nome: string, iconeSalvo?: string | null): NomeIconeGrana {
  if (valido(iconeSalvo)) return iconeSalvo;
  const daConta = lerIconesCategoria().get(nome);
  return valido(daConta) ? daConta : PADRAO.get(nome) ?? 'outros';
}

export default function IconeCategoria({ nome, tamanho = 18, icone, cor }: {
  nome: string; tamanho?: number; icone?: string | null;
  /** Cor da categoria. É clareada só o bastante para se ler sobre o cartão. */
  cor?: string | null;
}) {
  useIconesCategoria();
  const traco = cor && /^#[0-9a-f]{6}$/i.test(cor) ? corVisivel(cor) : theme.accent2;
  return <IconeGrana nome={resolverIconeCategoria(nome, icone)} tamanho={tamanho} cor={traco} />;
}
