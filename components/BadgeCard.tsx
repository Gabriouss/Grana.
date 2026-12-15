import React from 'react';
import { semViuva } from '@/lib/sem-viuva';
import { StyleSheet, Text, View } from 'react-native';
import Ionicons from '@expo/vector-icons/Ionicons';
import AppPressable from './AppPressable';
import { fonts, lh, radius, spacing, theme, type, tracking } from '@/lib/theme';
import type { Badge } from '@/lib/gamification';

type Props = {
  badge: Badge;
  onPress?: () => void;
};

export default function BadgeCard({ badge, onPress }: Props) {
  const { title, description, icone, unlocked, progress } = badge;

  return (
    <AppPressable
      style={({ hovered }) => [
        styles.card,
        unlocked ? styles.cardUnlocked : styles.cardLocked,
        hovered && styles.cardHover,
      ]}
      onPress={onPress}
    >
      <View style={styles.topRow}>
        <View style={[styles.iconContainer, unlocked ? styles.iconUnlocked : styles.iconLocked]}>
          {/* Ícone desenhado no lugar do emoji: mesmo traço do resto do app,
              cor do tema, e o mesmo desenho em qualquer sistema. Trancada, a
              medalha perde a cor de destaque mas mantém a forma, para a pessoa
              reconhecer o que está por vir. */}
          <Ionicons
            name={icone as any}
            size={20}
            color={unlocked ? theme.accent2 : theme.inkFaint}
            aria-hidden
          />
        </View>
        <View style={styles.badgeStatus}>
          {/* Uma linha, encolhendo: em fonte 1,3 o selo não comporta
              "Conquistado" (102 dp, Neue Machina Regular) e o Android partia a
              palavra ("Conquistad / o"). Achado do Vigil, 21/11/2026. */}
          <Text
            style={[styles.statusText, unlocked ? styles.statusUnlocked : styles.statusLocked]}
            numberOfLines={1}
            adjustsFontSizeToFit
            minimumFontScale={0.55}
          >
            {unlocked ? 'Conquistado' : `${Math.round(progress * 100)}% concluído`}
          </Text>
        </View>
      </View>

      {/* `semViuva` só a partir de três palavras: num título de duas, unir as
          duas cria um bloco inquebrável mais largo que a coluna em fonte 1,3
          ("Primeiro Registro", 168 dp), e o Android partia a palavra
          ("Primeiro Regis / tro"). Achado do Vigil, 21/11/2026. */}
      <Text style={[styles.title, !unlocked && styles.titleLocked]}>
        {title.trim().split(/\s+/).length >= 3 ? semViuva(title) : title}
      </Text>

      <Text style={styles.description}>
        {semViuva(description)}
      </Text>

      {!unlocked && (
        <View style={styles.progressBarBg}>
          <View style={[styles.progressBarFill, { width: `${Math.round(progress * 100)}%` }]} />
        </View>
      )}
    </AppPressable>
  );
}

const styles = StyleSheet.create({
  card: {
    backgroundColor: theme.paperRaised,
    borderRadius: radius.md,
    padding: spacing.md,
    borderWidth: 1,
    gap: 6,
    flex: 1,
    minWidth: 150,
  },
  cardUnlocked: {
    borderColor: 'rgba(174,255,227,0.3)',
    backgroundColor: theme.paperSelected,
  },
  cardLocked: {
    borderColor: theme.rule,
    opacity: 0.8,
  },
  cardHover: {
    borderColor: theme.accent2,
  },
  topRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: spacing.xs,
    marginBottom: 2,
  },
  iconContainer: {
    width: 36,
    height: 36,
    borderRadius: 18,
    alignItems: 'center',
    justifyContent: 'center',
  },
  iconUnlocked: {
    backgroundColor: 'rgba(174,255,227,0.15)',
  },
  iconLocked: {
    backgroundColor: theme.superficieInativa,
  },
  /* Sem `flexWrap` na fileira: o selo ficava ao lado do ícone ou caía para baixo
     conforme a largura do texto ("0%" cabia, "86%" não), e cada cartão tinha uma
     altura. Agora o selo encolhe e quebra o próprio texto, sempre ao lado. */
  badgeStatus: {
    flexShrink: 1,
    paddingHorizontal: 6,
    paddingVertical: 2,
    borderRadius: radius.pill,
    backgroundColor: 'rgba(0,0,0,0.2)',
  },
  statusText: {
    fontFamily: fonts.regular,
    fontSize: type.micro, letterSpacing: tracking.pequeno,
    lineHeight: lh(type.micro, 'apoio'),
  },
  statusUnlocked: {
    color: theme.accent2,
  },
  statusLocked: {
    color: theme.inkFaint,
  },
  title: {
    fontFamily: fonts.regular,
    fontSize: type.apoio, letterSpacing: tracking.rotulo,
    color: theme.ink,
    lineHeight: type.apoio * 1.35,
  },
  titleLocked: {
    color: theme.inkSoft,
  },
  description: {
    fontFamily: fonts.regular,
    fontSize: type.legenda, letterSpacing: tracking.pequeno,
    color: theme.inkFaint,
    lineHeight: type.legenda * 1.4,
  },
  progressBarBg: {
    height: 3,
    backgroundColor: theme.superficieInativa,
    borderRadius: radius.pill,
    marginTop: 4,
    overflow: 'hidden',
  },
  progressBarFill: {
    height: '100%',
    backgroundColor: theme.accent2,
    borderRadius: radius.pill,
  },
});
