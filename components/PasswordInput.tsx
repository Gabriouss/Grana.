import { forwardRef, useState } from 'react';
import { Platform, StyleSheet, TextInput, View, type TextInputProps } from 'react-native';
import Ionicons from '@expo/vector-icons/Ionicons';
import { theme, radius, spacing, fonts, type, tracking } from '@/lib/theme';
import AppPressable from './AppPressable';

/**
 * Campo de senha com botão de mostrar/ocultar.
 *
 * Existe porque digitar uma senha sem ver o que foi digitado é a causa mais
 * comum de "senha errada" em formulários de cadastro — a pessoa erra uma
 * tecla, não percebe, e só descobre no erro do servidor. O ícone de olho é
 * convenção estabelecida o bastante pra não precisar de instrução.
 *
 * `backgroundColor` é ajustável porque os quatro lugares que usam este campo
 * sentam sobre fundos diferentes: sign-in/sign-up ficam direto sobre
 * `theme.paper`, e por isso a caixa é `theme.paperRaised`; o modal de
 * reautenticação já é um card `paperRaised`, então a caixa dele precisa ser
 * `theme.paper` pra continuar havendo contraste entre os dois.
 */
const PasswordInput = forwardRef<TextInput, Pick<
  TextInputProps,
  'maxLength' | 'placeholder' | 'placeholderTextColor' | 'autoComplete' | 'autoFocus' | 'value' | 'onChangeText' | 'accessibilityLabel' | 'onSubmitEditing' | 'returnKeyType' | 'onFocus' | 'onBlur'
> & { backgroundColor?: string }>(function PasswordInput({
  backgroundColor = theme.paperRaised,
  maxLength,
  placeholder,
  placeholderTextColor,
  autoComplete,
  autoFocus,
  value,
  onChangeText,
  /* O rótulo visível "Senha" é um `Text` irmão, que não vira `<label>` na web
     nem nome acessível no nativo. Sem isto, o leitor de tela anunciava só
     "campo de edição", e o marcador de senha (••••••••) não ajuda: ele é
     placeholder, não nome. */
  accessibilityLabel,
  onSubmitEditing,
  returnKeyType,
  onFocus,
  onBlur,
}, ref) {
  const [visivel, setVisivel] = useState(false);
  const [focado, setFocado] = useState(false);

  return (
    <View style={[styles.caixa, { backgroundColor }, focado && Platform.OS !== 'web' && styles.caixaFocada]}>
      <TextInput
        ref={ref}
        accessibilityLabel={accessibilityLabel}
        onSubmitEditing={onSubmitEditing}
        returnKeyType={returnKeyType}
        style={styles.input}
        placeholder={placeholder}
        placeholderTextColor={placeholderTextColor ?? theme.inkFaint}
        secureTextEntry={!visivel}
        autoComplete={autoComplete}
        autoFocus={autoFocus}
        maxLength={maxLength}
        value={value}
        onChangeText={onChangeText}
        onFocus={(e) => { setFocado(true); onFocus?.(e); }}
        onBlur={(e) => { setFocado(false); onBlur?.(e); }}
      />
      <AppPressable
        onPress={() => setVisivel((v) => !v)}
        hitSlop={10}
        style={styles.botao}
        accessibilityLabel={visivel ? 'Ocultar senha' : 'Mostrar senha'}
      >
        <Ionicons name={visivel ? 'eye-off-outline' : 'eye-outline'} size={18} color={theme.inkFaint} />
      </AppPressable>
    </View>
  );
});

export default PasswordInput;

const styles = StyleSheet.create({
  caixa: {
    flexDirection: 'row',
    alignItems: 'center',
    borderWidth: 1,
    borderColor: theme.rule,
    borderRadius: radius.md,
  },
  // Só no app instalado: na web o Gabriel pediu a caixa sem traçado (23/12/2026).
  caixaFocada: {
    borderColor: theme.bordaFoco,
  },
  input: {
    flex: 1,
    paddingHorizontal: spacing.md,
    paddingVertical: 12,
    fontSize: type.corpo, letterSpacing: tracking.corpo,
    color: theme.ink, fontFamily: fonts.regular },
  botao: { paddingHorizontal: spacing.md, paddingVertical: 12 },
});
