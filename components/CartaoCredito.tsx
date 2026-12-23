import ProgressoAnimado from '@/components/ProgressoAnimado';
import { useId } from 'react';
/* Cartão de crédito da tela Crédito (DS 2.2.1, adendo da Onda 3, aprovado em
   14/12/2026: "profissionalizar mais a representação do cartão").

   Mesma peça no carrossel do app, na grade da web larga e na prévia ao vivo
   da janela de cadastro. Proporção de cartão real (1,586), cantos de 14 px,
   receita de vidro B (borda clara, fio especular e sombra neutra), sem brilho
   nem halo. O corpo é um gradiente da cor escura do banco (ou do tom da
   paleta) para o fundo do app.

   Hierarquia: "Fatura atual" é o destaque; "Disponível" e "Vence" ficam numa
   linha secundária; o fio de limite é fino e contínuo na cor do banco; os
   finais `•••• 1234` ficam no canto. A cor do banco nunca pinta texto (o
   amarelo do BB, por exemplo, só aparece no traço e no fio).

   Sem logo de banco e sem bandeira: marca registrada, e a bandeira pediria
   uma coluna nova (fase 2, não aprovada).

   O botão de opções NÃO mora aqui: na web, `BotaoOpcoesItem` vira `<button>`
   e não pode ficar dentro de outro. A tela o põe como irmão, por cima, e
   `reservarOpcoes` deixa o espaço livre no canto. */
import { Platform, StyleSheet, Text, View, type DimensionValue } from 'react-native';
import Svg, { Defs, LinearGradient, Rect, Stop } from 'react-native-svg';
import AppPressable from './AppPressable';
import IconeGrana from './IconeGrana';
import PrivacyValue from './PrivacyValue';
import { coresDoCartao, FUNDO_CARTAO_FIM } from '@/lib/cartaoCor';
import { fonts, lh, radius, sombras, spacing, theme, tracking, type, vidro } from '@/lib/theme';
import { formatMoney } from '@/lib/format';

export const PROPORCAO_CARTAO = 1.586;
export const RAIO_CARTAO = 14;
/** Largura fixa na grade da web larga: o cartão não estica com a janela. */
export const LARGURA_CARTAO_GRADE = 300;
/** Largura do cartão no carrossel do app: cabe a hierarquia inteira na proporção real. */
export const LARGURA_CARTAO_CARROSSEL = 264;
const TAMANHO_OPCOES = 28;

export type CartaoCreditoProps = {
  nome: string;
  bankId: string;
  cor: string | null | undefined;
  ultimosDigitos?: string | null;
  rotuloFatura: string;
  valorFatura: number;
  disponivel: number;
  /** Já formatado, "dd/mmm". */
  vence?: string | null;
  /** Uso do limite, de 0 a 1. */
  usoDoLimite: number;
  largura?: DimensionValue;
  selecionado?: boolean;
  /** Outro cartão está selecionado: este fica um pouco apagado. */
  apagado?: boolean;
  reservarOpcoes?: boolean;
  /** Prévia da janela de cadastro: sem toque, lida como imagem. */
  previa?: boolean;
  onPress?: () => void;
  onLongPress?: () => void;
  accessibilityHint?: string;
};

function FundoDoCartao({ escuro, id }: { escuro: string; id: string }) {
  const gid = `cartao-grad-${id.replace(/[^a-zA-Z0-9_-]/g, '')}`;
  /* A moldura estica pelas quatro bordas e o Svg ocupa 100% DELA. Com o Svg
     direto no cartão, o 100% era medido pela área interna (sem o padding) no
     Android, e o gradiente parava 28 dp antes da borda direita e do pé,
     deixando "Vence" fora do fundo (reexecução Android de 20/12/2026). */
  return (
    <View style={StyleSheet.absoluteFill} pointerEvents="none">
      <Svg width="100%" height="100%">
        <Defs>
          <LinearGradient id={gid} x1="0" y1="0" x2="1" y2="1">
            <Stop offset="0" stopColor={escuro} stopOpacity={1} />
            <Stop offset="1" stopColor={FUNDO_CARTAO_FIM} stopOpacity={1} />
          </LinearGradient>
        </Defs>
        <Rect x="0" y="0" width="100%" height="100%" fill={`url(#${gid})`} />
      </Svg>
    </View>
  );
}

function Conteudo(props: CartaoCreditoProps & { cores: ReturnType<typeof coresDoCartao> }) {
  const { nome, ultimosDigitos, rotuloFatura, valorFatura, disponivel, vence, usoDoLimite, reservarOpcoes, cores } = props;
  const uso = Math.max(0, Math.min(1, Number.isFinite(usoDoLimite) ? usoDoLimite : 0));
  return (
    <>
      <View style={styles.topo}>
        <View style={[styles.traco, { backgroundColor: cores.destaque }]} />
        <Text style={styles.nome} numberOfLines={2}>{nome}</Text>
        {reservarOpcoes ? <View style={styles.reservaOpcoes} /> : null}
      </View>

      <View style={styles.meio}>
        <View style={styles.fatura}>
          <Text style={styles.rotuloFatura}>{rotuloFatura}</Text>
          <PrivacyValue>
            <Text style={styles.valorFatura} numberOfLines={1}>{`R$${formatMoney(valorFatura)}`}</Text>
          </PrivacyValue>
        </View>
        <View style={styles.identidade}>
          <View style={styles.chipLinha}>
            <View style={styles.chip} />
            <IconeGrana nome="aproximacao" tamanho={16} cor={theme.inkSoft} />
          </View>
          {ultimosDigitos ? <Text style={styles.digitos}>{`•••• ${ultimosDigitos}`}</Text> : null}
        </View>
      </View>

      <View style={styles.base}>
        <View style={styles.fio}>
          <ProgressoAnimado fracao={uso} cor={cores.destaque} />
        </View>
        <View style={styles.secundaria}>
          <View style={styles.secundariaItem}>
            <Text style={styles.secundariaTexto}>Disponível </Text>
            <PrivacyValue>
              <Text style={styles.secundariaValor}>{`R$${formatMoney(Math.max(0, disponivel))}`}</Text>
            </PrivacyValue>
          </View>
          {vence ? <Text style={styles.secundariaTexto}>{`Vence ${vence}`}</Text> : null}
        </View>
      </View>
    </>
  );
}

export default function CartaoCredito(props: CartaoCreditoProps) {
  const { nome, bankId, cor, largura, selecionado, apagado, previa, onPress, onLongPress, accessibilityHint } = props;
  const id = useId();
  const cores = coresDoCartao(cor, bankId);
  const casca = [
    styles.cartao,
    largura !== undefined && { width: largura },
    typeof largura === 'number' && { minHeight: Math.round(largura / PROPORCAO_CARTAO) },
    { borderColor: cores.borda },
    selecionado && styles.selecionado,
    apagado && !selecionado && styles.apagado,
  ];

  if (previa) {
    return (
      <View
        testID="cartao-credito-previa"
        style={casca}
        accessible
        accessibilityRole="image"
        accessibilityLabel={`Prévia do cartão ${nome || 'sem nome'}`}
      >
        <FundoDoCartao escuro={cores.escuro} id={id} />
        <Conteudo {...props} cores={cores} />
      </View>
    );
  }

  return (
    <AppPressable
      testID="cartao-credito"
      scaleOnPress={false}
      style={({ hovered }) => [...casca, hovered && styles.hover, hovered && apagado && !selecionado && styles.apagadoHover]}
      onPress={onPress}
      onLongPress={onLongPress}
      accessibilityRole="button"
      accessibilityState={{ selected: !!selecionado }}
      accessibilityHint={accessibilityHint}
    >
      <FundoDoCartao escuro={cores.escuro} id={id} />
      <Conteudo {...props} cores={cores} />
    </AppPressable>
  );
}

const styles = StyleSheet.create({
  cartao: {
    width: LARGURA_CARTAO_CARROSSEL,
    /* Proporção real por altura mínima: com fonte ampliada do sistema o
       conteúdo empurra a altura em vez de ser cortado. */
    minHeight: Math.round(LARGURA_CARTAO_CARROSSEL / PROPORCAO_CARTAO),
    ...Platform.select({ web: { minHeight: 166 }, default: {} }),
    borderRadius: RAIO_CARTAO,
    borderWidth: 1,
    borderTopColor: vidro.especular,
    overflow: 'hidden',
    padding: spacing.md + 2,
    justifyContent: 'space-between',
    gap: spacing.sm,
    backgroundColor: vidro.solidoFallback,
    boxShadow: sombras.vidroCartao,
  },
  selecionado: {
    borderColor: vidro.bordaForte,
    boxShadow: sombras.vidroFlutuante,
    transform: [{ translateY: -2 }],
  },
  apagado: { opacity: 0.62 },
  apagadoHover: { opacity: 0.85 },
  hover: { borderColor: vidro.bordaForte },
  topo: { flexDirection: 'row', alignItems: 'flex-start', gap: spacing.sm },
  traco: { width: 3, height: 14, borderRadius: radius.pill, marginTop: 3 },
  nome: {
    flex: 1,
    fontFamily: fonts.regular,
    fontSize: type.nota,
    lineHeight: lh(type.nota, 'apoio'),
    letterSpacing: tracking.rotulo,
    color: theme.ink,
  },
  reservaOpcoes: { width: TAMANHO_OPCOES, height: TAMANHO_OPCOES },
  meio: { flexDirection: 'row', flexWrap: 'wrap', alignItems: 'flex-end', justifyContent: 'space-between', gap: spacing.sm },
  fatura: { maxWidth: '100%', gap: 2 },
  rotuloFatura: {
    fontFamily: fonts.light,
    fontSize: type.micro,
    lineHeight: lh(type.micro, 'apoio'),
    letterSpacing: tracking.pequeno,
    color: theme.inkSoft,
  },
  valorFatura: {
    fontFamily: fonts.regular,
    fontSize: type.titulo,
    lineHeight: lh(type.titulo, 'valor'),
    letterSpacing: tracking.titulo,
    color: theme.ink,
    fontVariant: ['tabular-nums'],
  },
  identidade: { alignItems: 'flex-end', gap: spacing.xs },
  chipLinha: { flexDirection: 'row', alignItems: 'center', gap: spacing.xs },
  chip: {
    width: 22,
    height: 16,
    borderRadius: 4,
    borderWidth: 1,
    borderColor: 'rgba(255, 255, 255, 0.18)',
    backgroundColor: 'rgba(255, 255, 255, 0.08)',
  },
  digitos: {
    fontFamily: fonts.light,
    fontSize: type.micro,
    lineHeight: lh(type.micro, 'apoio'),
    letterSpacing: tracking.pequeno,
    color: theme.inkSoft,
    fontVariant: ['tabular-nums'],
  },
  base: { gap: spacing.xs + 2 },
  fio: { height: 2, borderRadius: 1, backgroundColor: 'rgba(255, 255, 255, 0.12)', overflow: 'hidden' },
  secundaria: { flexDirection: 'row', flexWrap: 'wrap', justifyContent: 'space-between', columnGap: spacing.sm, rowGap: 2 },
  secundariaItem: { flexDirection: 'row', alignItems: 'center' },
  secundariaTexto: {
    fontFamily: fonts.light,
    fontSize: type.micro,
    lineHeight: lh(type.micro, 'apoio'),
    letterSpacing: tracking.pequeno,
    color: theme.inkFaint,
  },
  secundariaValor: {
    fontFamily: fonts.regular,
    fontSize: type.micro,
    lineHeight: lh(type.micro, 'apoio'),
    letterSpacing: tracking.pequeno,
    color: theme.inkSoft,
    fontVariant: ['tabular-nums'],
  },
});
