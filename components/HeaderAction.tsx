import { Platform, StyleSheet, Text } from 'react-native';
import Ionicons from '@expo/vector-icons/Ionicons';
import { theme, radius, spacing, type, fonts, tracking } from '@/lib/theme';
import AppPressable from './AppPressable';

/**
 * Botão de ação do cabeçalho — o par visual do WalletPill.
 *
 * Existe pelo mesmo motivo que o WalletPill: a linha do cabeçalho tem uma
 * gramática ("eyebrow + título à esquerda, ações em pílula à direita, carteira
 * por último") e, sem um componente, cada tela reinventava a pílula. Havia
 * quatro tratamentos para a mesma peça — Crédito e Lançamentos com pílula
 * completa, Gráficos com cantos quadrados sem fundo, e Início com o ícone
 * solto sem container nenhum. Mesma geometria do WalletPill de propósito:
 * lado a lado, os dois têm que parecer a mesma família.
 */
export default function HeaderAction({
  icon,
  label,
  onPress,
  accessibilityLabel,
  destaque = false,
  naRolagem = false,
}: {
  icon: keyof typeof Ionicons.glyphMap;
  /** Sem rótulo, o botão vira só o ícone num alvo quadrado — mesma altura. */
  label?: string;
  onPress: () => void;
  accessibilityLabel?: string;
  /** Chama a atenção em menta (fundo e borda `accent2`, ícone e número em `paper`), como o botão principal das janelas. */
  destaque?: boolean;
  /** Dentro de uma lista que rola: age ao soltar, para rolar não disparar o botão. */
  naRolagem?: boolean;
}) {
  return (
    <AppPressable
      onPress={onPress}
      hitSlop={8}
      tatil={naRolagem ? 'acao' : 'toque'}
      acaoNoToque={!naRolagem}
      android_ripple={{ color: theme.hover, borderless: false, foreground: true }}
      accessibilityRole="button"
      accessibilityLabel={accessibilityLabel ?? label}
      style={({ hovered }) => [
        styles.base,
        label ? styles.comRotulo : styles.soIcone,
        destaque && styles.destaque,
        hovered && (destaque ? styles.hoverDestaque : styles.hover),
      ]}
    >
      <Ionicons name={icon} size={16} color={destaque ? theme.paper : theme.accent2} />
      {label ? <Text style={[styles.texto, destaque && styles.textoDestaque]}>{label}</Text> : null}
    </AppPressable>
  );
}

/** Altura visual da fileira de ações do cabeçalho; o WalletPill usa a mesma. */
export const ALTURA_CABECALHO = 36;

const styles = StyleSheet.create({
  base: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    borderRadius: radius.pill,
    /* Recorta o feedback nativo; na web o hitSlop usa um filho externo. */
    overflow: Platform.OS === 'android' ? 'hidden' : 'visible',
    borderWidth: 1,
    borderColor: theme.rule,
    backgroundColor: theme.paperRaised,
    /* 36 para toda a fileira do cabeçalho (olho, sininho e carteira): o alvo
       de toque de 52 vem do `hitSlop`, não da altura desenhada. */
    minHeight: ALTURA_CABECALHO,
    justifyContent: 'center',
  },
  /* Mesmo paddingVertical do WalletPill: as duas pílulas precisam fechar na
     mesma altura, senão a linha do cabeçalho fica desalinhada. */
  comRotulo: { paddingVertical: 6, paddingHorizontal: spacing.md },
  /* Sem rótulo o botão é um CÍRCULO, e círculo exige largura igual à altura.
     Antes eram só paddings de 6: o ícone de 16 dava 28 de largura, enquanto o
     `minHeight: touchTarget` do `base` esticava a altura para 44 — o resultado
     era uma cápsula vertical de 28×44, não um círculo.

     O DIÂMETRO é 36, não `touchTarget`. Amarrar o desenho ao alvo de toque
     fazia círculos de 48 no Android, e três deles na mesma linha roubavam
     tanta largura do título que "Boa tarde, Gabriel" e "Lançamentos" passavam
     a quebrar em duas linhas. Alvo de toque e tamanho visual são coisas
     separadas: o `hitSlop` de 8 no componente leva a área tocável a 52, acima
     dos 48 do Android, sem inflar o desenho.

     `minHeight` repete 36 aqui por clareza (o `base` já usa ALTURA_CABECALHO, 36 desde 07/11/2026,
     quando sininho e carteira, que eram 44, foram alinhados ao olho). */
  soIcone: { width: 36, height: 36, minHeight: 36, paddingVertical: 0, paddingHorizontal: 0 },
  hover: { borderColor: theme.accent2 },
  /* Mesmo par de cores do botão principal das janelas (Confirmar). */
  destaque: { backgroundColor: theme.accent2, borderColor: theme.accent2 },
  /* Sobre menta o hover usa a opacidade 0.88 dos outros botões cheios (AppLockGate, ConviteAppAndroid). */
  hoverDestaque: { opacity: 0.88 },
  texto: { color: theme.inkSoft, fontSize: type.nota, letterSpacing: tracking.rotulo, fontFamily: fonts.light },
  textoDestaque: { color: theme.paper },
});
