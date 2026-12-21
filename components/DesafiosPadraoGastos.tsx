import { StyleSheet, Text, View } from 'react-native';
import PrivacyValue from './PrivacyValue';
import SuperficieVidro from './SuperficieVidro';
import { semViuva } from '@/lib/sem-viuva';
import { fonts, radius, spacing, theme, type, lh, card, tracking } from '@/lib/theme';
import type { PadraoDeGastos } from '@/lib/desafios-padrao-gastos';
import { formatBRL } from '@/lib/format';

export default function DesafiosPadraoGastos({ padrao }: { padrao: PadraoDeGastos | null }) {
  if (!padrao) return null;
  const frases: string[] = [];
  const data = (iso: string) => `${iso.slice(8, 10)}/${iso.slice(5, 7)}`;
  if (padrao.quinzena?.tipo === 'maior') {
    const { periodo, outro } = padrao.quinzena;
    frases.push(`A ${periodo.rotulo} quinzena teve a maior média diária: ${formatBRL(periodo.mediaPorDia)} por dia, contra ${formatBRL(outro.mediaPorDia)} na ${outro.rotulo}.`);
  } else if (padrao.quinzena) frases.push('As duas quinzenas tiveram gastos parecidos por dia.');
  if (padrao.semana?.tipo === 'maior') {
    const { periodo } = padrao.semana;
    frases.push(`A semana de ${data(periodo.inicio)} a ${data(periodo.fim)} teve a maior média diária: ${formatBRL(periodo.mediaPorDia)} por dia.`);
  } else if (padrao.semana) frases.push('As semanas tiveram gastos parecidos por dia.');
  if (padrao.dia) frases.push(`O dia de maior gasto foi ${data(padrao.dia.iso)}, com ${formatBRL(padrao.dia.total)}.`);
  return <SuperficieVidro semPadding variante="cartao" style={s.card}>
    <Text style={s.titulo}>{semViuva('Padrão de gastos')}</Text>
    <Text style={s.texto}>{semViuva(new Date(padrao.ano, padrao.mes, 1).toLocaleDateString('pt-BR', { month: 'long', year: 'numeric' }))}</Text>
    <View style={s.lista}>
      {frases.map(frase => (
        <View key={frase} style={s.item}>
          <View style={s.ponto} />
          <PrivacyValue style={s.conteudo}><Text style={s.texto}>{semViuva(frase)}</Text></PrivacyValue>
        </View>
      ))}
    </View>
    <Text style={s.nota}>{semViuva('As comparações entre semanas e quinzenas usam a média por dia. Compras no crédito contam no dia da compra. O pagamento da fatura fica fora.')}</Text>
  </SuperficieVidro>;
}
const s = StyleSheet.create({
  card: { padding: card.padding, borderRadius: card.radius, borderWidth: card.borderWidth, borderColor: theme.rule, backgroundColor: theme.paperRaised, gap: spacing.sm },
  lista: { gap: spacing.md, paddingVertical: spacing.xs },
  item: { flexDirection: 'row', gap: spacing.sm },
  ponto: { width: spacing.icone, height: spacing.icone, borderRadius: radius.pill, backgroundColor: theme.accent2, marginTop: spacing.sm },
  conteudo: { flex: 1 },
  nota: { borderTopWidth: card.borderWidth, borderTopColor: theme.rule, paddingTop: spacing.md, fontFamily: fonts.light, color: theme.inkFaint, fontSize: type.legenda, lineHeight: lh(type.legenda, 'apoio'), letterSpacing: tracking.pequeno },
  titulo: { fontFamily: fonts.regular, color: theme.ink, fontSize: type.corpo, letterSpacing: tracking.corpo, lineHeight: lh(type.corpo, 'corpo') },
  texto: { fontFamily: fonts.light, color: theme.inkSoft, fontSize: type.apoio, letterSpacing: tracking.rotulo, lineHeight: lh(type.apoio, 'corpo'), fontVariant: ['tabular-nums'] },
});
