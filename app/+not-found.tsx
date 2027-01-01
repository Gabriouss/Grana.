import { Redirect, usePathname, useRouter } from 'expo-router';
import { SafeAreaView } from 'react-native-safe-area-context';
import { Platform, StyleSheet, Text, View } from 'react-native';
import AppPressable from '@/components/AppPressable';
import { useDestinoDaSessao } from '@/lib/destino-da-sessao';
import { fonts, lh, radius, spacing, theme, type, tracking } from '@/lib/theme';

function ehInicioComAcento(caminho: string): boolean {
  try {
    return /^\/in[ií]cio\/?$/i.test(decodeURIComponent(caminho).normalize('NFC'));
  } catch {
    return false;
  }
}

export default function NotFound() {
  const router = useRouter();
  const destino = useDestinoDaSessao();
  const pathname = usePathname();

  /* `/início`, com acento, é como muita gente digita. O servidor já redireciona;
     aqui fica a garantia para a grafia que ele não reconhecer. */
  if (Platform.OS === 'web' && ehInicioComAcento(pathname)) return <Redirect href="/inicio" />;

  return (
    <SafeAreaView style={styles.safeArea}>
      <View style={styles.container}>
        <Text style={styles.codigo}>404</Text>
        <Text style={styles.titulo}>Essa página não existe.</Text>
        <Text style={styles.texto}>
          O endereço pode estar errado ou a página pode ter sido movida.
        </Text>
        <AppPressable
          onPress={() => router.replace(destino ?? '/')}
          accessibilityRole="button"
          accessibilityLabel="Ir para a página inicial"
          style={styles.botao}
        >
          <Text style={styles.botaoTexto}>Ir para o início</Text>
        </AppPressable>
      </View>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  safeArea: { flex: 1, backgroundColor: theme.paper },
  container: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
    paddingHorizontal: spacing.xl,
  },
  codigo: {
    color: theme.accent2,
    fontSize: type.destaque, letterSpacing: tracking.titulo,
    fontFamily: fonts.regular,
    marginBottom: spacing.md,
  },
  titulo: {
    color: theme.ink,
    fontSize: type.titulo, letterSpacing: tracking.titulo,
    lineHeight: lh(type.titulo, 'titulo'),
    fontFamily: fonts.regular,
    textAlign: 'center',
  },
  texto: {
    maxWidth: 420,
    color: theme.inkSoft,
    fontSize: type.apoio, letterSpacing: tracking.rotulo,
    lineHeight: lh(type.apoio, 'corpo'),
    fontFamily: fonts.light,
    textAlign: 'center',
    marginTop: spacing.md,
  },
  botao: {
    marginTop: spacing.xl,
    minHeight: 48,
    paddingHorizontal: spacing.lg,
    borderRadius: radius.pill,
    borderWidth: 1,
    borderColor: theme.ruleStrong,
    backgroundColor: theme.paperRaised,
    alignItems: 'center',
    justifyContent: 'center',
  },
  botaoTexto: {
    color: theme.accent2,
    fontSize: type.corpo, letterSpacing: tracking.corpo,
    fontFamily: fonts.regular,
  },
});
