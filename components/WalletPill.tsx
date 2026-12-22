import { useState } from 'react';
import { StyleSheet, Text, View } from 'react-native';
import Ionicons from '@expo/vector-icons/Ionicons';
import { theme, radius, spacing, type, fonts, tracking } from '@/lib/theme';
import { useWallet } from '@/lib/wallet-context';
import AppPressable from './AppPressable';
import WalletPickerModal from './WalletPickerModal';
import { ALTURA_CABECALHO } from './HeaderAction';

/**
 * Seletor de carteira do cabeçalho. Existe como componente único porque a
 * regra é posicional, não só visual: ele é sempre o último item da linha do
 * cabeçalho, à direita dos botões específicos da tela, e nunca numa linha
 * abaixo do título. Antes cada tela repetia o mesmo bloco de markup e estilo,
 * e duas delas (Lançamentos e Boletos) tinham escorregado para uma segunda
 * linha — o tipo de divergência que só reaparece se o componente voltar a ser
 * copiado. Passe-o como último filho da prop `right` do ScreenHeader.
 *
 * O nome da carteira nunca se esconde por causa do título da tela: o
 * `ScreenHeader` já resolve a disputa por espaço do lado dele — `right` tem
 * `flexShrink: 0` e o título tem `numberOfLines={2}`, então é o título que
 * quebra linha (ou elide, como último recurso) enquanto a pílula mantém
 * tamanho fixo. Esconder o nome aqui só tirava informação sem necessidade.
 */
/* A pílula abre a própria janela de carteiras (21/12/2026): com o estado
   "aberta" na tela, cada toque desenhava a tela inteira antes da janela
   aparecer (no Pixel_8, uns 220 ms na Início). Agora só a pílula desenha. */
export default function WalletPill() {
  const { activeWalletName, activeWalletColor } = useWallet();
  const [aberta, setAberta] = useState(false);

  return (
    <>
    <AppPressable
      onPress={() => setAberta(true)}
      hitSlop={8}
      tatil="toque"
      acaoNoToque
      style={styles.pill}
      accessibilityLabel={`Carteira ${activeWalletName}. Trocar de carteira`}
    >
      <View style={[styles.dot, { backgroundColor: activeWalletColor }]} />
      <Text style={styles.texto} numberOfLines={1}>
        {activeWalletName}
      </Text>
      <Ionicons name="chevron-down" size={14} color={theme.inkFaint} />
    </AppPressable>
    <WalletPickerModal visible={aberta} onClose={() => setAberta(false)} />
    </>
  );
}

const styles = StyleSheet.create({
  pill: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    paddingVertical: 6,
    paddingHorizontal: spacing.md,
    borderRadius: radius.pill,
    borderWidth: 1,
    borderColor: theme.rule,
    backgroundColor: theme.paperRaised,
    maxWidth: 132,
    /* Mesma altura do olho e do sininho (HeaderAction); o toque cabe no `hitSlop`. */
    minHeight: ALTURA_CABECALHO,
  },
  dot: { width: 8, height: 8, borderRadius: 4 },
  texto: { color: theme.inkSoft, fontSize: type.nota, letterSpacing: tracking.rotulo, flexShrink: 1, fontFamily: fonts.light },
});
