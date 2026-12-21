import { useRef, type ReactNode } from 'react';
import {
  Animated,
  Platform,
  Pressable,
  ScrollView,
  StyleSheet,
  View,
  type StyleProp,
  type ViewStyle,
} from 'react-native';
import { useProgressoModal } from '@/lib/presenca';
import { usePrefersReducedTransparency } from '@/lib/motion';
import CamadaVidro from './CamadaVidro';
import { theme, radius, spacing, sombras, vidro } from '@/lib/theme';
import { useSheetFlutuante } from '@/lib/breakpoints';
import { useModalAccessibility } from '@/lib/modal-accessibility';
import { useKeyboardHeight } from '@/lib/teclado';

/* Reexportado por compatibilidade: a medição mudou de casa para `lib/teclado`,
   onde a regra de tamanho das janelas também consegue usá-la, e vários modais
   ainda a importam daqui. */
export { useKeyboardHeight };

/* Vidro B flutuante (Design System 2.2.1) do painel na web. Montado só no
   ramo web e na hora do uso: no nativo o painel segue no petróleo sólido
   `paperRaised` (#0b2d35, o mesmo recuo da transparência reduzida), porque o
   desfoque real lá depende de um alvo de BlurView que a janela não tem. */
function camadaVidroWeb(cantos: ViewStyle): ViewStyle {
  const filtro = `blur(${vidro.blur}px) saturate(${vidro.saturacaoFlutuante}%)`;
  return {
    ...cantos,
    borderWidth: 1,
    borderColor: vidro.bordaForte,
    backgroundImage: vidro.flutuanteGradiente,
    backdropFilter: filtro,
    WebkitBackdropFilter: filtro,
    boxShadow: sombras.vidroFlutuante,
  } as unknown as ViewStyle;
}

function cantosDe(estilo: ViewStyle): ViewStyle {
  const geral = estilo.borderRadius;
  return {
    borderTopLeftRadius: estilo.borderTopLeftRadius ?? geral,
    borderTopRightRadius: estilo.borderTopRightRadius ?? geral,
    borderBottomLeftRadius: estilo.borderBottomLeftRadius ?? geral,
    borderBottomRightRadius: estilo.borderBottomRightRadius ?? geral,
  } as ViewStyle;
}

/**
 * Estrutura padrão das janelas do app: véu escurecido (`scrim`) separado da
 * superfície do painel flutuando no centro, em qualquer largura. O conteúdo
 * fica dentro de um ScrollView para que, mesmo com o teclado aberto reduzindo
 * o espaço, todos os campos continuem alcançáveis.
 *
 * Todo comportamento de janela mora aqui ou no hook de acessibilidade que ela
 * usa, nunca no chamador: tocar fora fecha, Escape fecha na web, o botão
 * voltar do Android fecha (via `onRequestClose` do `AppModal`), todas entram
 * igual, e a leitura de tela fica presa dentro do painel.
 *
 * **O teclado não é problema desta camada.** Quem garante que a janela caiba
 * acima dele, em qualquer aparelho, é `useSheetFlutuante`: ela mede a faixa
 * ainda visível e devolve o teto de altura e o recuo que recentram o painel
 * ali. Aqui só sobra rolar o conteúdo quando ele não couber nesse teto.
 *
 * Véu e painel animam de forma independente: o véu apenas varia opacidade
 * (assentando ligeiramente antes na entrada, ~160ms, sem escalar nem mover),
 * enquanto o painel entra com escala sutil (0.96 -> 1) e opacidade em 200ms
 * `UI_OUT` e sai em 160ms `UI_OUT` mantendo-se montado pela presença do
 * `AppModal`.
 */
export default function Sheet({
  children,
  contentStyle,
  sheetStyle,
  onClose,
  centered = false,
  keyboardShouldPersistTaps = 'handled',
  conteudoFixo = false,
}: {
  children: ReactNode;
  /** Estilo do container interno do conteúdo (o padrão já aplica o espaçamento entre campos). */
  contentStyle?: StyleProp<ViewStyle>;
  sheetStyle?: StyleProp<ViewStyle>;
  /** Toca no fundo escurecido, fora do painel, para fechar — como em qualquer
      modal. Também é usado pelo Escape na web. */
  onClose: () => void;
  centered?: boolean;
  keyboardShouldPersistTaps?: 'handled' | 'always';
  /** Padrão `false`: o conteúdo todo rola dentro do painel, como sempre foi.
      Com `true` o painel não rola: o conteúdo ocupa a altura que couber e quem
      precisa rolar leva a PRÓPRIA rolagem dentro dele (uma lista), deixando o
      que está antes e depois dela fixo. Só a "Personalizar Início" usa. */
  conteudoFixo?: boolean;
}) {
  const { aoMedirFundo, scrimStyle, sheetStyle: flutuanteStyle } = useSheetFlutuante();
  const modal = useProgressoModal();
  const solido = usePrefersReducedTransparency();
  const progresso = modal?.progresso;
  const ativo = modal ? modal.visivel : true;
  const opacidadeVeu = progresso?.interpolate
    ? progresso.interpolate({ inputRange: [0, 0.8, 1], outputRange: [0, 1, 1] })
    : 1;
  const escalaPainel = !modal?.reduzir && progresso?.interpolate
    ? progresso.interpolate({ inputRange: [0, 1], outputRange: [0.96, 1] })
    : null;
  const CaixaAnimada = Animated?.View ?? View;
  const painelRef = useRef<View>(null);
  useModalAccessibility(painelRef, ativo, onClose);
  /* O vidro é IRMÃO do conteúdo, ao fundo do painel, e nunca o fundo do
     próprio painel: um `backdrop-filter` no painel faria dele raiz de recorte
     de tudo que abre dentro da janela. */
  const vidroWeb = Platform.OS === 'web' && !solido;
  const estiloPainel = [
    styles.sheet,
    centered && styles.sheetCentered,
    flutuanteStyle,
    sheetStyle,
  ];

  const conteudo = conteudoFixo ? (
      <View style={[styles.scroll, styles.content, { paddingBottom: spacing.lg }, contentStyle]}>
        {children}
      </View>
    ) : (
      <ScrollView
        style={styles.scroll}
        contentContainerStyle={[
          styles.content,
          /* Nenhuma conta de teclado aqui, e nenhum `insets.bottom`.
             A janela inteira já é dimensionada e posicionada acima do teclado
             por `useSheetFlutuante`, então crescer o conteúdo pela altura
             dele seria compensar duas vezes: o painel ficava mais alto
             justamente quando a tela disponível encolheu. */
          { paddingBottom: spacing.lg },
          contentStyle,
        ]}
        keyboardShouldPersistTaps={keyboardShouldPersistTaps}
        showsVerticalScrollIndicator={false}
      >
        {children}
      </ScrollView>
    );

  return (
    <View
      style={[styles.scrim, centered && styles.scrimCentered, scrimStyle]}
      onLayout={aoMedirFundo}
      pointerEvents={ativo ? 'auto' : 'none'}
    >
      <CaixaAnimada
        pointerEvents="none"
        style={[
          StyleSheet.absoluteFill,
          {
            backgroundColor: solido ? 'rgba(5,34,41,0.92)' : 'rgba(0,0,0,0.55)',
            opacity: opacidadeVeu,
          },
        ]}
      />
      {/* O Pressable de fechar é IRMÃO do painel, atrás dele, e não ancestral.
          Como ancestral (com um `onPress` vazio no painel para segurar o
          toque), qualquer toque em área comum do painel fazia o `Pressable`
          virar o responder de JS, e no Android o nativo passa a interceptar o
          gesto nessa view antes de ele chegar às `ScrollView`: a lista só
          rolava se o dedo começasse em cima de algo tocável. Sendo irmão,
          tocar dentro do painel não chega ao fundo e nada acima da rolagem
          reivindica o toque. */}
      <Pressable
        style={StyleSheet.absoluteFill}
        onPress={onClose}
        accessible={false}
        importantForAccessibility="no"
      />
      <CaixaAnimada
        ref={painelRef}
        style={[
          ...estiloPainel,
          vidroWeb && styles.sheetVidro,
          { maxHeight: flutuanteStyle.maxHeight },
          progresso ? { opacity: progresso } : null,
          escalaPainel ? { transform: [{ scale: escalaPainel }] } : null,
        ]}
        accessibilityViewIsModal
        importantForAccessibility="yes"
        role="dialog"
        focusable
      >
        {/* Não há alcinha de arrastar. Ela é vocabulário de folha puxada pela
            borda de baixo, e desde 12/09/2026 toda janela do app flutua no
            centro, em qualquer largura: a alcinha passaria a prometer um gesto
            que não existe. */}
        {Platform.OS !== 'web' && !solido && (
          <CamadaVidro raio={0} style={cantosDe(StyleSheet.flatten(estiloPainel) as ViewStyle)} />
        )}
        {vidroWeb ? (
          <>
            <View
              pointerEvents="none"
              testID="sheet-vidro"
              style={[
                StyleSheet.absoluteFill,
                camadaVidroWeb(cantosDe(StyleSheet.flatten(estiloPainel) as ViewStyle)),
              ]}
            />
            {conteudo}
          </>
        ) : (
          conteudo
        )}
      </CaixaAnimada>
    </View>
  );
}

const styles = StyleSheet.create({
  scrim: { flex: 1, justifyContent: 'flex-end' },
  scrimCentered: { justifyContent: 'center', alignItems: 'center', padding: spacing.md },
  sheet: {
    backgroundColor: theme.paperRaised,
    borderTopLeftRadius: Platform.OS === 'android' ? 28 : radius.xl,
    borderTopRightRadius: Platform.OS === 'android' ? 28 : radius.xl,
    paddingHorizontal: spacing.xl,
    paddingTop: spacing.lg,
    width: '100%',
    ...(Platform.OS === 'android' ? { elevation: 8 } : null),
  },
  sheetCentered: {
    maxWidth: 520,
    borderRadius: radius.xl,
  },
  sheetVidro: { backgroundColor: 'transparent' },
  scroll: { flexShrink: 1 },
  content: { gap: spacing.md },
});
