import { useState } from 'react';
import { mensagemErro } from '@/lib/erros';
import { ActivityIndicator, Pressable, ScrollView, StyleSheet, Text, TextInput, View } from 'react-native';
import AppModal, { JanelaFlutuante } from './AppModal';
import { Alert } from '@/lib/alerta';
import Ionicons from '@expo/vector-icons/Ionicons';
import { theme, radius, spacing, fonts, type, lh, hitSlopPara, tracking } from '@/lib/theme';
import { LIMITS } from '@/lib/limits';
import { enviarFeedback, type FeedbackType } from '@/lib/feedback';
import { useDemo } from '@/lib/demo-context';
import { hapticTap } from '@/lib/haptics';
import AppPressable from './AppPressable';
import AccessibleModalPanel from './AccessibleModalPanel';
import { useKeyboardHeight } from './Sheet';

const TIPOS: { key: FeedbackType; label: string; icon: keyof typeof Ionicons.glyphMap }[] = [
  { key: 'suggestion', label: 'Sugestão', icon: 'bulb-outline' },
  { key: 'bug', label: 'Problema', icon: 'bug-outline' },
  { key: 'praise', label: 'Elogio', icon: 'heart-outline' },
  { key: 'other', label: 'Outro', icon: 'chatbubble-outline' },
];

export default function FeedbackModal({
  visible,
  onClose,
  onSuccess,
}: {
  visible: boolean;
  onClose: () => void;
  onSuccess: () => void;
}) {
  const { isDemoMode } = useDemo();
  const keyboardHeight = useKeyboardHeight();
  const [tipo, setTipo] = useState<FeedbackType>('suggestion');
  const [rating, setRating] = useState<number | null>(null);
  const [message, setMessage] = useState('');
  const [enviando, setEnviando] = useState(false);
  /* Nasce desmarcado e volta a nascer desmarcado a cada envio (`resetState`):
     autorização é por comentário, não por pessoa, e caixa que vem marcada não
     é consentimento. Ver a migration 20260923180000_feedback_uso_publico. */
  const [autorizaUsoPublico, setAutorizaUsoPublico] = useState(false);

  function resetState() {
    setTipo('suggestion');
    setRating(null);
    setMessage('');
    setAutorizaUsoPublico(false);
    setEnviando(false);
  }

  /* A44: fechar no X ou no voltar apagava o texto digitado sem avisar. Com
     texto escrito, pergunta antes de descartar. */
  function handleClose() {
    if (message.trim() && !enviando) {
      Alert.alert('Descartar mensagem?', 'O texto que você escreveu será apagado.', [
        { text: 'Continuar escrevendo', style: 'cancel' },
        { text: 'Descartar', style: 'destructive', onPress: () => { resetState(); onClose(); } },
      ]);
      return;
    }
    resetState();
    onClose();
  }

  async function handleEnviar() {
    if (!message.trim()) {
      Alert.alert('Mensagem obrigatória', 'Escreva o que você quer nos contar.');
      return;
    }
    setEnviando(true);
    try {
      await enviarFeedback({ type: tipo, message: message.trim(), rating, autorizaUsoPublico }, isDemoMode);
      resetState();
      onClose();
      onSuccess();
    } catch (e: any) {
      Alert.alert('Erro ao enviar', mensagemErro(e, 'Tente novamente mais tarde.'));
    } finally {
      setEnviando(false);
    }
  }

  return (
    <AppModal visible={visible} transparent onRequestClose={handleClose}>
      <JanelaFlutuante>{({ aoMedirFundo, scrimStyle, sheetStyle: flutuanteStyle }) => (
      <Pressable style={[styles.modalScrim, scrimStyle]} onLayout={aoMedirFundo} onPress={handleClose}>
        <AccessibleModalPanel ativo={visible} onClose={handleClose} style={[styles.sheet, flutuanteStyle, { paddingBottom: spacing.xl }]}>
          <View style={styles.sheetHeader}>
            <Text style={styles.sheetTitle} accessibilityRole="header">Enviar feedback</Text>
            <AppPressable onPress={handleClose} hitSlop={hitSlopPara(22)} accessibilityRole="button" accessibilityLabel="Fechar">
              <Ionicons name="close" size={22} color={theme.inkFaint} />
            </AppPressable>
          </View>

          <Text style={styles.hint}>O que você quer nos contar?</Text>

          <View style={styles.tiposRow}>
            {TIPOS.map((t) => {
              const selecionado = tipo === t.key;
              return (
                <AppPressable
                  key={t.key}
                  onPress={() => {
                    hapticTap();
                    setTipo(t.key);
                  }}
                  style={({ hovered }) => [
                    styles.tipoChip,
                    selecionado && styles.tipoChipSelecionado,
                    hovered && styles.tipoChipHover,
                  ]}
                  accessibilityRole="button"
                  accessibilityLabel={t.label}
                  accessibilityState={{ selected: selecionado }}
                >
                  <Ionicons name={t.icon} size={16} color={selecionado ? theme.accent2 : theme.inkFaint} />
                  <Text style={[styles.tipoLabel, selecionado && styles.tipoLabelSelecionado]}>{t.label}</Text>
                </AppPressable>
              );
            })}
          </View>

          <Text style={styles.hint}>Como você avalia sua experiência? (opcional)</Text>
          <View style={styles.estrelasRow}>
            {[1, 2, 3, 4, 5].map((n) => (
              <AppPressable
                key={n}
                onPress={() => {
                  hapticTap();
                  setRating(rating === n ? null : n);
                }}
                hitSlop={6}
                accessibilityRole="button"
                accessibilityLabel={`${n} de 5 estrelas`}
                accessibilityState={{ selected: rating !== null && n <= rating }}
              >
                <Ionicons
                  name={rating !== null && n <= rating ? 'star' : 'star-outline'}
                  size={26}
                  color={rating !== null && n <= rating ? theme.estrela : theme.inkFaint}
                />
              </AppPressable>
            ))}
          </View>

          <ScrollView style={styles.mensagemWrap} keyboardShouldPersistTaps="handled">
            <TextInput
              accessibilityLabel="Mensagem do feedback"
              style={styles.mensagemInput}
              placeholder="Conte com detalhes. Quanto mais específico, melhor."
              placeholderTextColor={theme.inkFaint}
              multiline
              maxLength={LIMITS.feedbackMessage}
              value={message}
              onChangeText={setMessage}
            />
          </ScrollView>
          <Text style={styles.contador}>{message.length}/{LIMITS.feedbackMessage}</Text>

          <AppPressable
            style={styles.permissao}
            onPress={() => {
              hapticTap();
              setAutorizaUsoPublico((v) => !v);
            }}
            accessibilityRole="checkbox"
            accessibilityLabel="Autorizo o Grana. a usar este comentário na divulgação do app, sem o meu nome"
            accessibilityState={{ checked: autorizaUsoPublico }}
          >
            <Ionicons
              name={autorizaUsoPublico ? 'checkbox' : 'square-outline'}
              size={20}
              color={autorizaUsoPublico ? theme.accent : theme.inkFaint}
              aria-hidden
            />
            <Text style={styles.permissaoTexto}>
              Autorizo o Grana. a usar este comentário na divulgação do app, como site,
              redes sociais e anúncios, sem mostrar meu nome. Vale só para esta mensagem.
            </Text>
          </AppPressable>

          <AppPressable
            style={({ hovered }) => [styles.enviarBtn, hovered && { opacity: 0.88 }]}
            onPress={handleEnviar}
            disabled={enviando}
          >
            {enviando ? (
              <ActivityIndicator color={theme.paper} />
            ) : (
              <Text style={styles.enviarTexto}>Enviar feedback</Text>
            )}
          </AppPressable>
        </AccessibleModalPanel>
      </Pressable>
      )}</JanelaFlutuante>
    </AppModal>
  );
}

const styles = StyleSheet.create({
  modalScrim: { flex: 1, backgroundColor: theme.scrimFlutuante, justifyContent: 'flex-end' },
  sheet: {
    backgroundColor: theme.paperRaised,
    borderTopLeftRadius: radius.xl,
    borderTopRightRadius: radius.xl,
    padding: spacing.xl,
    gap: spacing.md,
    maxHeight: '90%',
  },
  sheetHeader: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' },
  sheetTitle: { color: theme.ink, fontSize: type.titulo, letterSpacing: tracking.titulo, fontFamily: fonts.regular },
  hint: { color: theme.inkFaint, fontSize: type.nota, letterSpacing: tracking.rotulo, lineHeight: lh(type.nota, 'corpo'), fontFamily: fonts.light },
  tiposRow: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
  tipoChip: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    paddingVertical: 8,
    paddingHorizontal: spacing.md,
    borderRadius: radius.md,
    borderWidth: 1,
    borderColor: theme.itemFlutuanteBorda,
    backgroundColor: theme.itemFlutuanteFundo,
  },
  tipoChipHover: { borderColor: theme.ruleStrong },
  tipoChipSelecionado: { backgroundColor: theme.itemFlutuanteAtivoFundo, borderColor: theme.itemFlutuanteAtivoBorda },
  tipoLabel: { color: theme.inkFaint, fontSize: type.apoio, letterSpacing: tracking.rotulo, fontFamily: fonts.light },
  tipoLabelSelecionado: { color: theme.ink },
  estrelasRow: { flexDirection: 'row', gap: 6 },
  mensagemWrap: {
    borderWidth: 1,
    borderColor: theme.itemFlutuanteBorda,
    borderRadius: radius.md,
    backgroundColor: theme.itemFlutuanteFundo,
    maxHeight: 140,
  },
  mensagemInput: { color: theme.ink, fontSize: type.corpo, letterSpacing: tracking.corpo, lineHeight: lh(type.corpo, 'corpo'), padding: spacing.md, minHeight: 100, textAlignVertical: 'top', fontFamily: fonts.regular },
  contador: { color: theme.inkFaint, fontSize: type.micro, letterSpacing: tracking.pequeno, textAlign: 'right', fontFamily: fonts.light },
  permissao: { flexDirection: 'row', alignItems: 'flex-start', gap: spacing.sm, minHeight: 44, paddingVertical: 4 },
  permissaoTexto: { flex: 1, color: theme.inkFaint, fontSize: type.nota, letterSpacing: tracking.rotulo, lineHeight: lh(type.nota, 'corpo'), fontFamily: fonts.light },
  enviarBtn: { backgroundColor: theme.ink, borderRadius: radius.md, paddingVertical: 14, alignItems: 'center' },
  enviarTexto: { color: theme.paper, fontSize: type.corpo, letterSpacing: tracking.corpo, fontFamily: fonts.regular },
});
