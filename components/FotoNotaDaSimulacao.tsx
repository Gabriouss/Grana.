import { StyleSheet, Text, View } from 'react-native';
import { DEMO_CREDIT_CARDS } from '@/lib/demo-data';
import { todayISO } from '@/lib/format';
import { adicionarLancamentoDeTeste } from '@/lib/lancamentos-teste';
import { extrairTotalDaFoto } from '@/lib/nota-foto-parser';
import { fonts, lh, radius, spacing, tracking, type } from '@/lib/theme';
import FotoNotaModal, { type SimulacaoDaFoto } from './FotoNotaModal';

/**
 * "Fotografar nota" na simulação de celular da landing (Gabriel, 27/12/2026:
 * "Porque o botão de foto da nota não está na simulação lá da landing page?").
 *
 * No lugar da câmera aparece uma nota inventada, escrita "Nota de exemplo". O
 * texto desenhado nela passa pelos mesmos leitores do app e pela mesma tela de
 * conferência, e o lançamento fica só na memória da página. Sem câmera, sem
 * pedido de permissão e sem servidor.
 */
const PAPEL = '#F1F4F3';
const TINTA = '#0B2A31';
/** Tempo do "Lendo a nota...", para a pessoa ver a etapa acontecer. */
const LEITURA_MS = 900;

type Linha = { nome: string; valor?: string; tipo?: 'loja' | 'total' };

function linhasDaNota(): Linha[] {
  const [ano, mes, dia] = todayISO().split('-');
  return [
    { nome: 'Mercado Exemplo', tipo: 'loja' },
    { nome: 'Arroz 5 kg', valor: '24,90' },
    { nome: 'Feijão 1 kg', valor: '8,50' },
    { nome: 'Café 250 g', valor: '12,50' },
    { nome: 'Valor total', valor: 'R$ 45,90', tipo: 'total' },
    { nome: 'Forma de pagamento', valor: 'Débito' },
    { nome: 'Emissão', valor: `${dia}/${mes}/${ano}` },
  ];
}

function NotaDeExemplo() {
  return (
    <View style={styles.mesa}>
      <View style={styles.papel}>
        <Text style={styles.selo}>Nota de exemplo</Text>
        {linhasDaNota().map((l) => (
          <View key={l.nome} style={[styles.linha, l.tipo === 'loja' && styles.linhaLoja, l.tipo === 'total' && styles.linhaTotal]}>
            <Text style={[styles.texto, l.tipo && styles.destaque]}>{l.nome}</Text>
            {l.valor ? <Text style={[styles.texto, l.tipo && styles.destaque]}>{l.valor}</Text> : null}
          </View>
        ))}
      </View>
    </View>
  );
}

const SIMULACAO: SimulacaoDaFoto = {
  cena: <NotaDeExemplo />,
  dica: 'Nota de exemplo. Toque nela para fotografar',
  cartoes: DEMO_CREDIT_CARDS,
  ler: async () => {
    await new Promise((pronto) => setTimeout(pronto, LEITURA_MS));
    const texto = linhasDaNota().map((l) => `${l.nome} ${l.valor ?? ''}`.trim()).join('\n');
    return { ok: true, texto, total: extrairTotalDaFoto(texto) };
  },
  salvar: adicionarLancamentoDeTeste,
};

export default function FotoNotaDaSimulacao(props: { visible: boolean; onClose: () => void; onSuccess: () => void }) {
  return <FotoNotaModal {...props} simulacao={SIMULACAO} />;
}

const styles = StyleSheet.create({
  mesa: { position: 'absolute', top: 0, right: 0, bottom: 0, left: 0, alignItems: 'center', justifyContent: 'center', paddingHorizontal: spacing.xl, paddingTop: 72, paddingBottom: 184, backgroundColor: '#0A1D22' },
  papel: { width: '100%', maxWidth: 280, backgroundColor: PAPEL, borderRadius: radius.sm, paddingVertical: spacing.lg, paddingHorizontal: spacing.lg, gap: spacing.sm, transform: [{ rotate: '-1.5deg' }] },
  selo: { alignSelf: 'center', color: TINTA, borderWidth: 1, borderColor: TINTA, borderRadius: radius.sm, paddingHorizontal: spacing.sm, paddingVertical: spacing.xs, fontSize: type.nota, letterSpacing: tracking.rotulo, fontFamily: fonts.regular },
  linha: { flexDirection: 'row', justifyContent: 'space-between', gap: spacing.sm },
  linhaLoja: { justifyContent: 'center' },
  linhaTotal: { borderTopWidth: 1, borderBottomWidth: 1, borderColor: TINTA, paddingVertical: spacing.sm },
  texto: { color: TINTA, fontSize: type.nota, lineHeight: lh(type.nota, 'apoio'), fontFamily: fonts.light },
  destaque: { fontSize: type.apoio, lineHeight: lh(type.apoio, 'apoio'), fontFamily: fonts.regular },
});
