import { StyleSheet, Text, View } from 'react-native';
import SegmentedTabs from './SegmentedTabs';
import AppPressable from './AppPressable';
import { fonts, spacing, theme, type, lh, touchTarget, tracking } from '@/lib/theme';
import { semViuva } from '@/lib/sem-viuva';
import { formatDateLabel } from '@/lib/format';
import type { Visao } from '@/lib/gastos-categoria';
import type { CategoriasConsultadas } from '@/lib/categorias-cliente';

export default function CategoriasContexto({ visao, onChange, resultado, erro, carregar, mostrarPeriodo = false, mostrarSeletor = true, compacto = false }: {
  visao: Visao; onChange: (v: Visao) => void; resultado: CategoriasConsultadas | null; erro: string | null; carregar: () => void;
  mostrarPeriodo?: boolean;
  mostrarSeletor?: boolean;
  compacto?: boolean;
}) {
  const escopo = visao === 'avista' ? 'Todas as carteiras' : visao === 'credito' ? 'Todos os cartões' : 'Todas as carteiras e cartões';
  return <View style={[s.grupo, compacto && s.grupoCompacto]}>
    {mostrarSeletor && <SegmentedTabs compacto={compacto} options={[{ key: 'tudo', label: 'Tudo' }, { key: 'avista', label: 'Débito e Pix' }, { key: 'credito', label: 'Crédito' }]} value={visao} onChange={onChange} />}
    <Text style={[s.legenda, compacto && s.legendaCompacta]}>{semViuva(`${escopo}${resultado && (resultado.doCache || erro) ? '. Último resultado disponível' : ''}`)}</Text>
    {mostrarPeriodo && resultado && <Text style={[s.legenda, compacto && s.legendaCompacta]}>{semViuva(`${formatDateLabel(resultado.inicio)} a ${formatDateLabel(resultado.fim)}`)}</Text>}
    {erro && <AppPressable accessibilityRole="button" onPress={carregar} style={s.acao}><Text accessibilityRole="alert" style={s.texto}>{semViuva(`${erro} Toque para tentar novamente.`)}</Text></AppPressable>}
    {!resultado && !erro && <Text style={s.texto}>{semViuva('Carregando categorias…')}</Text>}
  </View>;
}
const s = StyleSheet.create({
  grupo: { gap: spacing.md, alignSelf: 'stretch' },
  grupoCompacto: { gap: spacing.sm },
  legenda: { color: theme.inkFaint, fontFamily: fonts.light, fontSize: type.legenda, letterSpacing: tracking.pequeno, lineHeight: lh(type.legenda, 'apoio') },
  legendaCompacta: { fontFamily: fonts.light, fontSize: type.micro, letterSpacing: tracking.pequeno, lineHeight: lh(type.micro, 'apoio') },
  texto: { color: theme.inkSoft, fontFamily: fonts.light, fontSize: type.apoio, letterSpacing: tracking.rotulo, lineHeight: lh(type.apoio, 'corpo') },
  acao: { minHeight: touchTarget, justifyContent: 'center' },
});
