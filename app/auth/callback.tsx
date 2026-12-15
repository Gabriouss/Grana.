import { useEffect, useState } from 'react';
import { ActivityIndicator, StyleSheet, Text, View } from 'react-native';
import { useRouter } from 'expo-router';
import AppPressable from '@/components/AppPressable';
import { useSession } from '@/lib/auth-context';
import { useDestinoDaSessao } from '@/lib/destino-da-sessao';
import { useEntitlement } from '@/lib/entitlement-context';
import { fonts, spacing, theme, type, tracking } from '@/lib/theme';

const PRAZO_CALLBACK_MS = 10_000;

export default function AuthCallbackScreen() {
  const { session } = useSession();
  const { recarregar } = useEntitlement();
  const router = useRouter();
  const [falhou, setFalhou] = useState(false);

  /* Com '/', quem confirmava o e-mail ficava aqui para sempre. Sem resposta do
     acesso ainda, espera. */
  const destino = useDestinoDaSessao();

  useEffect(() => {
    if (destino) router.replace(destino);
  }, [destino, router]);

  useEffect(() => {
    const prazo = setTimeout(() => setFalhou(true), PRAZO_CALLBACK_MS);
    return () => clearTimeout(prazo);
  }, []);

  if (falhou && !session) {
    return (
      <View style={styles.container}>
        <Text style={styles.text}>Não conseguimos confirmar seu acesso por este link. Volte para entrar ou peça um novo e-mail.</Text>
        <AppPressable style={styles.botao} onPress={() => router.replace('/sign-in')}>
          <Text style={styles.botaoTexto}>Voltar para entrar</Text>
        </AppPressable>
      </View>
    );
  }

  if (falhou) {
    return (
      <View style={styles.container}>
        <Text style={styles.text}>Você já entrou, mas a abertura está demorando. Tente abrir de novo.</Text>
        <AppPressable style={styles.botao} onPress={() => (destino ? router.replace(destino) : void recarregar())}>
          <Text style={styles.botaoTexto}>Tentar de novo</Text>
        </AppPressable>
      </View>
    );
  }

  return (
    <View style={styles.container} accessibilityRole="progressbar" accessibilityLabel="Confirmando acesso">
      <ActivityIndicator color={theme.ink} />
      <Text style={styles.text}>Confirmando seu acesso…</Text>
    </View>
  );
}

const styles = StyleSheet.create({
  container: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
    gap: 16,
    backgroundColor: theme.paper,
    padding: 24,
  },
  text: {
    color: theme.ink,
    fontFamily: fonts.regular,
    fontSize: type.corpo, letterSpacing: tracking.corpo,
    lineHeight: 22,
    textAlign: 'center',
  },
  botao: { paddingVertical: spacing.md, paddingHorizontal: spacing.lg },
  botaoTexto: { color: theme.inkFaint, fontSize: type.apoio, letterSpacing: tracking.rotulo, fontFamily: fonts.light },
});
