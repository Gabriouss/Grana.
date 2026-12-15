import { useState } from 'react';
import { Platform, StyleSheet, Text, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { theme, spacing, radius, type, fonts, vidro, tracking } from '@/lib/theme';
import { useBreakpoint } from '@/lib/breakpoints';
import BrandLogotype from './BrandLogotype';
import AppPressable from './AppPressable';
import Granabo3D from './Granabo3D';
import IconeGrana, { type NomeIconeGrana } from './IconeGrana';
import { TEMPO, UI_OUT, UI_OUT_CSS, useReducedMotion, usePrefersReducedTransparency } from '@/lib/motion';

export type ItemNav = {
  /** Nome da rota no expo-router (o mesmo usado em <Tabs.Screen name=...>). */
  rota: string;
  rotulo: string;
  icone: NomeIconeGrana;
};

/**
 * Navegação lateral da versão web em janela média/ampla.
 *
 * Substitui a barra flutuante web quando a janela passa de 768px — não por
 * preferência estética, mas porque as premissas mudam. Uma barra colada no
 * rodapé existe para ficar ao alcance do polegar; num monitor ela vira uma
 * faixa distante no canto inferior, longe de onde o olho e o cursor estão.
 * Na horizontal também acaba o aperto por espaço: cabem rótulos junto dos
 * ícones, e cabem mais de cinco destinos.
 *
 * No desktop, todos os destinos de uso diário cabem no trilho lateral, e
 * Perfil continua separado no rodapé por ser configuração. No nativo, o Expo
 * Router fornece tab bar/sidebar/Navigation Bar diretamente pelo sistema.
 *
 * Na web larga (`limpo`), um único `fioAtivo` de 2px em menta (`#aeffe3`)
 * desliza suavemente entre os itens usando `transform: translateY(...)` e
 * transição CSS interrompível (sem `transition: all` e instantânea com
 * `useReducedMotion`).
 */
export default function SideNav({
  itens,
  rotaAtiva,
  onNavegar,
  rodape,
  assistenteAtivo = false,
}: {
  itens: ItemNav[];
  rotaAtiva: string;
  onNavegar: (rota: string) => void;
  /** Itens fixados na base (Perfil), separados do bloco principal. */
  rodape?: ItemNav[];
  assistenteAtivo?: boolean;
}) {
  const { ehAmplo } = useBreakpoint();
  const reduzir = useReducedMotion();
  const [baseGrupo, setBaseGrupo] = useState<Record<string, number>>({});
  const [posItem, setPosItem] = useState<Record<string, number>>({});
  const rota = assistenteAtivo ? 'assistente' : rotaAtiva;
  const principal = itens.findIndex((i) => i.rota === rota);
  const grupo = principal >= 0 ? 'grupo' : 'rodape';
  const indice = principal >= 0 ? principal : (rodape?.findIndex((i) => i.rota === rota) ?? -1);

  const medirGrupo = (nome: string, y: number) =>
    setBaseGrupo((b) => (b[nome] === y ? b : { ...b, [nome]: y }));
  const medirItem = (chave: string, y: number) =>
    setPosItem((p) => (p[chave] === y ? p : { ...p, [chave]: y }));

  const mostrarRotulos = ehAmplo;
  /* Web larga (fase 3, 07/12/2026, Opção 1 aprovada pelo Gabriel): trilho no
     fundo da página, sem caixa atrás do item ativo; só ícone e texto, ativo em
     menta viva com um fio de 2 px. Tablet nativo e trilho de 76 px seguem
     como estavam. */
  const limpo = Platform.OS === 'web' && ehAmplo;
  /* Vale em janela larga de qualquer plataforma — web e, desde a remoção das
     Native Tabs, também tablet nativo (ver `temBarraLateral` em
     lib/breakpoints.ts). Os insets importam nos dois casos: a web
     instalada/PWA ocupa janela edge-to-edge, e no tablet o inset esquerdo
     cobre o notch em paisagem. */
  const insets = useSafeAreaInsets();
  const reduzirTransparencia = usePrefersReducedTransparency();
  const duracaoFio = `${TEMPO?.entrada ?? 180}ms`;
  const curvaCss = UI_OUT_CSS ?? `cubic-bezier(${UI_OUT.join(', ')})`;

  const yNoGrupo = posItem[rota] ?? (indice >= 0 ? indice * (ALTURA + INTERVALO) : 0);
  const yFio = baseGrupo[grupo] != null ? baseGrupo[grupo] + yNoGrupo : null;

  return (
    <View
      /* O Granabô flutuante (web) mede o trilho por este id para pousar no pé
         dele, fora do conteúdo. */
      nativeID="barra-lateral"
      style={[
        styles.barra,
        limpo && styles.barraLimpa,
        /* Vidro B sutil no trilho (2.2.1): o fio da direita vira a borda clara
           do vidro e um reflexo leve desce do topo. Sem `backdropFilter` aqui:
           o trilho é ancestral do conteúdo da barra e não pode virar raiz de
           recorte. Com transparência reduzida, fica o fio sólido de antes. */
        limpo && !reduzirTransparencia && Platform.OS === 'web' && ({
          borderRightColor: vidro.bordaSutil,
          backgroundImage: 'linear-gradient(180deg, rgba(255, 255, 255, 0.03) 0%, rgba(255, 255, 255, 0) 38%)',
        } as object),
        {
          width: (mostrarRotulos ? 232 : 76) + insets.left,
          paddingLeft: spacing.md + insets.left,
          paddingTop: spacing.lg + insets.top,
          paddingBottom: spacing.lg + insets.bottom,
        },
      ]}
    >
      <View style={[styles.marca, !mostrarRotulos && styles.marcaCompacta]}>
        {mostrarRotulos ? (
          <BrandLogotype width={104} />
        ) : (
          <View style={styles.pontoMarca} />
        )}
      </View>

      {limpo && indice >= 0 && yFio != null && (
        <View
          pointerEvents="none"
          style={[
            styles.fioAtivo,
            {
              left: spacing.md + insets.left,
              transform: [{ translateY: yFio }],
              transitionProperty: 'transform',
              transitionDuration: reduzir ? '0ms' : duracaoFio,
              transitionTimingFunction: curvaCss,
            } as object,
          ]}
        />
      )}

      <View style={styles.grupo} onLayout={(e) => medirGrupo('grupo', e.nativeEvent.layout.y)}>
        {itens.map((item) => (
          <View key={item.rota} onLayout={(e) => medirItem(item.rota, e.nativeEvent.layout.y)}>
            <ItemBarra
              item={item}
              ativo={item.rota === 'assistente' ? assistenteAtivo : rotaAtiva === item.rota}
              mostrarRotulo={mostrarRotulos}
              limpo={limpo}
              onPress={() => onNavegar(item.rota)}
            />
          </View>
        ))}
      </View>

      {rodape && rodape.length > 0 && (
        <View style={styles.rodape} onLayout={(e) => medirGrupo('rodape', e.nativeEvent.layout.y)}>
          {rodape.map((item) => (
            <View key={item.rota} onLayout={(e) => medirItem(item.rota, e.nativeEvent.layout.y)}>
              <ItemBarra
                item={item}
                ativo={rotaAtiva === item.rota}
                mostrarRotulo={mostrarRotulos}
                limpo={limpo}
                onPress={() => onNavegar(item.rota)}
              />
            </View>
          ))}
        </View>
      )}
    </View>
  );
}

function ItemBarra({
  item,
  ativo,
  mostrarRotulo,
  limpo = false,
  onPress,
}: {
  item: ItemNav;
  ativo: boolean;
  mostrarRotulo: boolean;
  limpo?: boolean;
  onPress: () => void;
}) {
  const cor = ativo ? theme.accent2 : theme.inkFaint;
  const reduzirMovimento = useReducedMotion();
  /* Só a cor do texto e do ícone muda no hover; com movimento reduzido, a
     troca é imediata. */
  const duracaoCor = `${TEMPO?.menu ?? 150}ms`;
  const curvaCss = UI_OUT_CSS ?? `cubic-bezier(${UI_OUT.join(', ')})`;
  const transicaoCor = limpo && !reduzirMovimento
    ? ({
        transitionProperty: 'color',
        transitionDuration: duracaoCor,
        transitionTimingFunction: curvaCss,
      } as object)
    : null;
  const [sobre, setSobre] = useState(false);
  const corVisivel = limpo && sobre && !ativo ? theme.ink : cor;

  return (
    <AppPressable
      onPress={(event) => {
        // O href preserva abrir em nova aba/copiar link. No clique comum,
        // somente o roteador deve navegar: a navegacao padrao recarrega o
        // documento e descarta os contextos, incluindo Dados de exemplo.
        const mouse = event as typeof event & { metaKey?: boolean; ctrlKey?: boolean; shiftKey?: boolean; altKey?: boolean; button?: number };
        if (mouse.metaKey || mouse.ctrlKey || mouse.shiftKey || mouse.altKey || (mouse.button != null && mouse.button !== 0)) return;
        event.preventDefault();
        onPress();
      }}
      /* `assistente` é AÇÃO, não destino: ele abre a conversa sobre a tela
         atual em vez de navegar, e por isso não recebe `href` na linha abaixo.
         Anunciar isso como `link` prometia ao leitor de tela uma navegação que
         não acontece. O botão central da barra compacta já resolvia assim
         (app/(app)/_layout.tsx:246) — era o mesmo controle com dois papéis
         diferentes dependendo da largura da janela. */
      accessibilityRole={item.rota === 'assistente' ? 'button' : 'link'}
      accessibilityState={
        item.rota === 'assistente'
          ? { expanded: ativo }
          : ativo ? { selected: true } : {}
      }
      /* Com o rótulo escondido (trilho de 76px) o botão fica só com o ícone,
         e um botão só de ícone sem nome é invisível para leitor de tela. */
      accessibilityLabel={item.rotulo}
      href={item.rota === 'assistente' ? undefined : item.rota === 'index' ? '/' : `/${item.rota}`}
      scaleOnPress={false}
      onHoverIn={limpo ? () => setSobre(true) : undefined}
      onHoverOut={limpo ? () => setSobre(false) : undefined}
      style={({ hovered }) => [
        styles.item,
        !mostrarRotulo && styles.itemCompacto,
        !limpo && hovered && !ativo && styles.itemHover,
        !limpo && ativo && styles.itemAtivo,
      ]}
    >
      {item.rota === 'assistente' ? (
        <Granabo3D tamanho={24} variante="nav" estado={ativo ? 'feliz' : 'repouso'} />
      ) : (
        <IconeGrana nome={item.icone} tamanho={20} cor={corVisivel} preenchimento={ativo ? 'rgba(174,255,227,0.20)' : 'none'} />
      )}
      {mostrarRotulo && (
        <Text style={[styles.rotulo, { color: corVisivel }, ativo && styles.rotuloAtivo, transicaoCor]} numberOfLines={1}>
          {item.rotulo}
        </Text>
      )}
    </AppPressable>
  );
}

/* 44px de altura: o mesmo mínimo de alvo de toque do celular. Um monitor
   tem cursor preciso e toleraria menos, mas a mesma janela pode estar
   num tablet com dedo — e reduzir aqui não compraria nada visualmente. */
const ALTURA = 44;
const INTERVALO = 2;
const styles = StyleSheet.create({
  /* `paddingLeft`/`paddingTop`/`paddingBottom` e a largura vêm do componente,
     somados aos insets — ver o comentário lá. Aqui fica só o `paddingRight`,
     que nunca encosta em recorte de tela (o trilho está colado na borda
     esquerda; a direita dele é conteúdo do app). */
  barra: {
    height: '100%',
    backgroundColor: theme.paperRaised,
    borderRightWidth: 1,
    borderRightColor: theme.rule,
    paddingRight: spacing.md,
    gap: spacing.xl,
  },
  marca: { paddingHorizontal: spacing.sm, paddingBottom: spacing.xs },
  marcaCompacta: { alignItems: 'center', paddingHorizontal: 0 },
  pontoMarca: { width: 10, height: 10, borderRadius: 5, backgroundColor: theme.accent2 },
  grupo: { gap: INTERVALO, flex: 1 },
  rodape: { gap: INTERVALO, borderTopWidth: 1, borderTopColor: theme.rule, paddingTop: spacing.md },
  item: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.md,
    height: ALTURA,
    paddingHorizontal: spacing.md,
    borderRadius: radius.md,
  },
  itemCompacto: { justifyContent: 'center', paddingHorizontal: 0 },
  itemHover: { backgroundColor: theme.hover },
  itemAtivo: { backgroundColor: 'rgba(174,255,227,0.16)' },
  /* Web larga: o trilho fica no fundo da página, separado do conteúdo só pelo
     fio da direita. */
  barraLimpa: { backgroundColor: theme.paper },
  /* Fio de 2 px do item ativo em menta viva (#aeffe3 = theme.accent2). */
  fioAtivo: {
    position: 'absolute',
    left: 0,
    top: 10,
    height: ALTURA - 20,
    width: 2,
    borderRadius: 1,
    backgroundColor: theme.accent2,
  },
  rotulo: { fontSize: type.corpo, letterSpacing: tracking.corpo, fontFamily: fonts.regular, flexShrink: 1 },
  rotuloAtivo: {},
});
