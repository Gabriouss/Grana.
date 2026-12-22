import { useEffect, type ReactNode } from 'react';
import { Animated, Modal, Platform, type ModalProps } from 'react-native';
import { SafeAreaProvider, initialWindowMetrics, useSafeAreaInsets, type EdgeInsets } from 'react-native-safe-area-context';
import { TEMPO } from '@/lib/motion';
import { ProgressoModal, usePresenca, useProgressoModal } from '@/lib/presenca';
import { useSheetFlutuante } from '@/lib/breakpoints';
import { registrarJanelaAberta } from '@/lib/janelas-abertas';
import { useAppLock } from '@/lib/app-lock-context';

/**
 * Único ponto de entrada para janelas modais do produto.
 *
 * Para folhas e diálogos flutuantes transparentes, o `<Modal>` nativo abre sem
 * transição genérica de bloco único (`animationType="none"`) e entrega o
 * controlador de presença (`ProgressoModal`) para que o véu (`scrim`) e a
 * superfície do painel animem separados e permaneçam montados até concluir a
 * saída. No bloqueio de privacidade (`!pronto || bloqueado`), a janela some
 * instantaneamente. Modais de tela cheia (`transparent={false}` ou `slide`,
 * como câmera e onboarding) mantêm sua apresentação nativa.
 *
 * Histórico: antes de 12/09/2026 dezessete telas pediam `slide`, a folha que
 * sobe da borda de baixo. Desde então as janelas de ação flutuam centralizadas
 * (ver `useSheetFlutuante`), e subir de uma borda que a janela nunca toca
 * contradiz a própria forma dela. Uma tela só passa `animationType` quando de
 * fato quiser divergir.
 */
export default function AppModal({
  animationType = 'fade',
  hardwareAccelerated,
  navigationBarTranslucent,
  statusBarTranslucent,
  children,
  semRegistro = false,
  ...props
}: ModalProps & {
  /** A janela de conferência dos avisos não se conta: é ela quem espera as outras fecharem. */
  semRegistro?: boolean;
}) {
  const { pronto, bloqueado } = useAppLock();
  // Modal cria outra janela nativa: zIndex da cobertura não a protege.
  const visivel = props.visible !== false && pronto && !bloqueado;
  const telaCheiaOuSlide = props.transparent === false || animationType === 'slide';
  const imediato = !pronto || bloqueado || telaCheiaOuSlide || animationType === 'none';
  const { presente, progresso, reduzir } = usePresenca(visivel, TEMPO.painel, imediato);
  useEffect(() => (visivel && !semRegistro ? registrarJanelaAberta() : undefined), [visivel, semRegistro]);

  if (!presente) return null;
  const animacaoNativa = telaCheiaOuSlide ? (reduzir ? 'none' : animationType) : 'none';

  return (
    <Modal
      {...props}
      visible={presente}
      animationType={animacaoNativa}
      hardwareAccelerated={hardwareAccelerated ?? Platform.OS === 'android'}
      navigationBarTranslucent={navigationBarTranslucent ?? Platform.OS === 'android'}
      statusBarTranslucent={statusBarTranslucent ?? Platform.OS === 'android'}
    >
      {/* Modal abre uma janela nativa própria. O provider da tela de baixo
          mede outra janela, e nele o topo vinha zero no Android: folhas,
          diagnóstico e câmera entravam sob a barra de status (T7, S9, S40,
          T16). Este provider mede a janela do modal.

          Só mede, não recua. Recuar aqui (um SafeAreaView em volta de tudo)
          deixava a faixa das barras com o fundo branco da janela nativa no
          modal de tela cheia e tirava a barra de status de baixo do fundo
          escurecido das folhas (T19). Quem pinta a borda recua o próprio
          conteúdo: `Sheet` pelo `useSheetFlutuante`, e as telas cheias por
          `InsetsDoModal`.

          `initialMetrics`: sem ela o provider só desenha os filhos depois de
          medir, e toda janela nascia vazia por um ou dois quadros. A medida da
          própria janela continua valendo assim que chega. */}
      <SafeAreaProvider initialMetrics={initialWindowMetrics}>
        {telaCheiaOuSlide || animationType === 'none' ? (
          children
        ) : (
          <ProgressoModal.Provider value={{ progresso, visivel, reduzir }}>
            {children}
          </ProgressoModal.Provider>
        )}
      </SafeAreaProvider>
    </Modal>
  );
}

/**
 * Recuos das barras do sistema medidos na janela do modal. Para telas cheias
 * que chamam o `useSafeAreaInsets` fora do `AppModal` e por isso leriam a
 * janela de baixo: o valor só é certo quando lido aqui dentro.
 */
export function InsetsDoModal({ children }: { children: (insets: EdgeInsets) => ReactNode }) {
  return <>{children(useSafeAreaInsets())}</>;
}

/**
 * `useSheetFlutuante` medido na janela do modal, para painéis que montam o
 * próprio fundo escurecido em vez de usar o `Sheet`. O hook lê o recuo do
 * topo; chamado no corpo do componente que abre o `AppModal`, ele lê a janela
 * de baixo, onde o topo vem zero no Android, e com o teclado aberto o painel
 * subia até a linha do relógio (S9, 24/09/2026). Aqui dentro ele lê a janela
 * certa. O `Sheet` não precisa disto: ele já roda dentro do `AppModal`.
 */
export function JanelaFlutuante({
  children,
}: {
  children: (janela: ReturnType<typeof useSheetFlutuante>) => ReactNode;
}) {
  const modal = useProgressoModal?.() ?? null;
  const conteudo = children(useSheetFlutuante());
  if (!modal || !Animated?.View) return <>{conteudo}</>;
  return (
    <Animated.View
      // Na web a opacidade do ancestral isola o backdrop-filter do painel.
      style={{ flex: 1, opacity: Platform.OS === 'web' ? undefined : modal.progresso }}
      pointerEvents={modal.visivel ? 'auto' : 'none'}
    >
      {conteudo}
    </Animated.View>
  );
}
