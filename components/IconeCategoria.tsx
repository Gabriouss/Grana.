import IconeGrana, { type NomeIconeGrana } from '@/components/IconeGrana';
import { theme } from '@/lib/theme';

const icones = new Map<string, NomeIconeGrana>([
  ['Alimentação', 'mercado'],
  ['Moradia', 'casa'],
  ['Transporte', 'transporte'],
  ['Lazer', 'lazer'],
  ['Saúde', 'saude'],
  ['Assinaturas', 'assinatura'],
  ['Salário', 'dinheiro'],
  ['Investimentos', 'grafico'],
]);

export default function IconeCategoria({ nome, tamanho = 18 }: { nome: string; tamanho?: number }) {
  return <IconeGrana nome={icones.get(nome) ?? 'outros'} tamanho={tamanho} cor={theme.accent2} />;
}
