import { useState } from 'react';
import { Platform, ScrollView, StyleSheet, Text, View, type GestureResponderEvent } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { theme, spacing, radius, type, fonts, tracking, card, lh } from '@/lib/theme';
import { useBreakpoint } from '@/lib/breakpoints';
import { ALTURA_FAIXA_TOPO, LARGURA_BARRA, RESPIRO_MOLDURA } from '@/lib/painel-lateral';
import { useSession } from '@/lib/auth-context';
import { partesDaSaudacao } from '@/lib/format';
import { ROTA_INICIO } from '@/lib/rota-inicio';
import SuperficieVidro from './SuperficieVidro';
import AuroraCalma from './AuroraCalma';
import BrandLogotype from './BrandLogotype';
import AppPressable from './AppPressable';
import Granabo3D from './Granabo3D';
import IconeGrana, { type NomeIconeGrana } from './IconeGrana';
import { TEMPO, UI_OUT, UI_OUT_CSS, useReducedMotion } from '@/lib/motion';

/* Endereço dos links da Início. Só a web usa `href`. */
const ENDERECO_INICIO = Platform.OS === 'web' ? ROTA_INICIO : '/';

export type ItemNav = {
  /** Nome da rota no expo-router (o mesmo usado em <Tabs.Screen name=...>). */
  rota: string;
  rotulo: string;
  icone: NomeIconeGrana;
};

type SideNavProps = {
  itens: ItemNav[];
  rotaAtiva: string;
  onNavegar: (rota: string) => void;
  /** Clique na logo (só web): abre a Início ou, se já for ela, volta ao topo. */
  onMarca?: () => void;
  /** Itens fixados na base (Perfil), separados do bloco principal. */
  rodape?: ItemNav[];
  assistenteAtivo?: boolean;
};

/**
 * Navegação lateral em janela média/ampla.
 *
 * Substitui a barra flutuante quando a janela passa de 768px — não por
 * preferência estética, mas porque as premissas mudam. Uma barra colada no
 * rodapé existe para ficar ao alcance do polegar; num monitor ela vira uma
 * faixa distante no canto inferior, longe de onde o olho e o cursor estão.
 * Na horizontal também acaba o aperto por espaço: cabem rótulos junto dos
 * ícones, e cabem mais de cinco destinos.
 *
 * Todos os destinos de uso diário cabem na barra, e Perfil continua separado
 * no rodapé por ser configuração.
 *
 * Na web (23/12/2026) ela é um bloco como os outros da tela, com a logo fora
 * dele, na faixa do topo. No tablet nativo segue o trilho colado de sempre.
 */
export default function SideNav(props: SideNavProps) {
  return Platform.OS === 'web' ? <BarraWeb {...props} /> : <TrilhoNativo {...props} />;
}

function TrilhoNativo({ itens, rotaAtiva, onNavegar, rodape, assistenteAtivo = false }: SideNavProps) {
  const { ehAmplo: mostrarRotulos } = useBreakpoint();
  /* O inset esquerdo cobre o notch em paisagem. */
  const insets = useSafeAreaInsets();

  return (
    <View
      nativeID="barra-lateral"
      style={[
        styles.barra,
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

      <View style={styles.grupo}>
        {itens.map((item) => (
          <ItemBarra
            key={item.rota}
            item={item}
            ativo={item.rota === 'assistente' ? assistenteAtivo : rotaAtiva === item.rota}
            mostrarRotulo={mostrarRotulos}
            onPress={() => onNavegar(item.rota)}
          />
        ))}
      </View>

      {rodape && rodape.length > 0 && (
        <View style={styles.rodape}>
          {rodape.map((item) => (
            <ItemBarra
              key={item.rota}
              item={item}
              ativo={rotaAtiva === item.rota}
              mostrarRotulo={mostrarRotulos}
              onPress={() => onNavegar(item.rota)}
            />
          ))}
        </View>
      )}
    </View>
  );
}

/**
 * Barra da web: coluna com a logo na faixa do topo (a linha de baixo continua
 * a do cabeçalho das telas) e, embaixo dela, um bloco com o mesmo acabamento e
 * o mesmo topo e base dos outros. O respiro da direita é o recuo que as telas
 * já têm. Uma pílula só desliza entre os destinos por `transform`, sem medir
 * nada: todo item tem a mesma altura e o mesmo intervalo.
 */
function BarraWeb({ itens, rotaAtiva, onNavegar, onMarca, rodape }: SideNavProps) {
  const { ehAmplo: mostrarRotulos } = useBreakpoint();
  const reduzir = useReducedMotion();
  const insets = useSafeAreaInsets();
  const { session } = useSession();
  const meta = session?.user.user_metadata;
  const nome = (typeof meta?.nome === 'string' && meta.nome.trim()) || session?.user.email?.split('@')[0] || '';
  const { periodo, primeiro } = partesDaSaudacao(nome);
  const indice = itens.findIndex((i) => i.rota === rotaAtiva);
  const curvaCss = UI_OUT_CSS ?? `cubic-bezier(${UI_OUT.join(', ')})`;
  const largura = mostrarRotulos ? LARGURA_BARRA.nomes : LARGURA_BARRA.icones;

  return (
    <View style={[styles.coluna, { width: RESPIRO_MOLDURA + largura + insets.left, paddingLeft: insets.left }]}>
      <AuroraCalma daJanela={0} />
      <View style={[styles.faixa, { height: ALTURA_FAIXA_TOPO + insets.top, paddingTop: insets.top }]}>
        <AppPressable
          href={ENDERECO_INICIO}
          accessibilityRole="link"
          accessibilityLabel="Grana, ir para a Início"
          scaleOnPress={false}
          onPress={aoClicarNoLink(() => onMarca?.())}
          style={[styles.linkMarca, mostrarRotulos ? styles.linkMarcaLogo : { width: largura }]}
        >
          <View aria-hidden>
            {mostrarRotulos ? <BrandLogotype width={104} /> : <View style={styles.pontoMarca} />}
          </View>
        </AppPressable>
      </View>

      {/* O Granabô flutuante mede a barra por este id para pousar num vão livre
          dela, fora do conteúdo. */}
      <SuperficieVidro nativeID="barra-lateral" variante="heroi" raio={card.radius} semPadding style={[styles.bloco, { marginBottom: RESPIRO_MOLDURA + insets.bottom }]}>
        <ScrollView style={styles.lista} contentContainerStyle={styles.listaConteudo} showsVerticalScrollIndicator={false}>
          <View
            pointerEvents="none"
            style={[
              styles.pilulaAtiva,
              {
                opacity: indice >= 0 ? 1 : 0,
                transform: [{ translateY: Math.max(indice, 0) * (ALTURA + INTERVALO_WEB) }],
                transitionProperty: 'transform, opacity',
                transitionDuration: reduzir ? '0ms' : `${TEMPO?.entrada ?? 180}ms`,
                transitionTimingFunction: curvaCss,
              } as object,
            ]}
          />
          {itens.map((item) => (
            <ItemBarra
              key={item.rota}
              item={item}
              ativo={rotaAtiva === item.rota}
              mostrarRotulo={mostrarRotulos}
              naWeb
              onPress={() => onNavegar(item.rota)}
            />
          ))}
        </ScrollView>

        {rodape && rodape.length > 0 && (
          <View style={styles.rodapeWeb}>
            {rodape.map((item) => (
              <ItemBarra
                key={item.rota}
                item={item}
                ativo={rotaAtiva === item.rota}
                mostrarRotulo={mostrarRotulos}
                naWeb
                fundoProprio
                saudacao={primeiro ? { periodo: `${periodo},`, nome: primeiro } : undefined}
                onPress={() => onNavegar(item.rota)}
              />
            ))}
          </View>
        )}
      </SuperficieVidro>
    </View>
  );
}

/**
 * O href preserva abrir em nova aba/copiar link. No clique comum, somente o
 * roteador deve navegar: a navegação padrão recarrega o documento e descarta os
 * contextos, incluindo Dados de exemplo.
 */
function aoClicarNoLink(navegar: () => void) {
  return (event: GestureResponderEvent) => {
    const mouse = event as typeof event & { metaKey?: boolean; ctrlKey?: boolean; shiftKey?: boolean; altKey?: boolean; button?: number };
    if (mouse.metaKey || mouse.ctrlKey || mouse.shiftKey || mouse.altKey || (mouse.button != null && mouse.button !== 0)) return;
    event.preventDefault();
    navegar();
  };
}

function ItemBarra({
  item,
  ativo,
  mostrarRotulo,
  naWeb = false,
  fundoProprio = false,
  saudacao,
  onPress,
}: {
  item: ItemNav;
  ativo: boolean;
  mostrarRotulo: boolean;
  /** Barra da web: nome e ícone brancos em repouso, menta no ativo. */
  naWeb?: boolean;
  /** Item fora da lista: pinta o próprio destaque, porque a pílula não chega nele. */
  fundoProprio?: boolean;
  /** Troca o rótulo por saudação e nome; o nome acessível é o texto visível mais o do item. */
  saudacao?: { periodo: string; nome: string };
  onPress: () => void;
}) {
  const cor = ativo ? theme.accent2 : naWeb ? theme.ink : theme.inkFaint;
  const reduzirMovimento = useReducedMotion();
  const transicaoFundo = naWeb && !reduzirMovimento
    ? ({
        transitionProperty: 'background-color',
        transitionDuration: `${TEMPO?.menu ?? 150}ms`,
        transitionTimingFunction: UI_OUT_CSS ?? `cubic-bezier(${UI_OUT.join(', ')})`,
      } as object)
    : null;

  return (
    <AppPressable
      onPress={aoClicarNoLink(onPress)}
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
      accessibilityLabel={mostrarRotulo && saudacao ? `${saudacao.periodo} ${saudacao.nome}, ${item.rotulo}` : item.rotulo}
      href={item.rota === 'assistente' ? undefined : item.rota === 'index' ? ENDERECO_INICIO : `/${item.rota}`}
      scaleOnPress={false}
      style={({ hovered }) => [
        styles.item,
        !mostrarRotulo && styles.itemCompacto,
        naWeb && styles.itemWeb,
        hovered && !ativo && styles.itemHover,
        ativo && !naWeb && styles.itemAtivo,
        ativo && fundoProprio && theme.seletorAtivo,
        transicaoFundo,
      ]}
    >
      {item.rota === 'assistente' ? (
        <Granabo3D tamanho={24} variante="nav" estado={ativo ? 'feliz' : 'repouso'} />
      ) : (
        <IconeGrana nome={item.icone} tamanho={20} cor={cor} preenchimento={ativo ? 'rgba(174,255,227,0.20)' : 'none'} />
      )}
      {mostrarRotulo && (saudacao ? (
        <View style={styles.pessoa}>
          <Text style={[styles.saudacao, ativo && styles.saudacaoAtiva]} numberOfLines={1}>{saudacao.periodo}</Text>
          <Text style={[styles.rotulo, styles.nome, { color: cor }]} numberOfLines={1}>{saudacao.nome}</Text>
        </View>
      ) : (
        <Text style={[styles.rotulo, { color: cor }]} numberOfLines={1}>
          {item.rotulo}
        </Text>
      ))}
    </AppPressable>
  );
}

/* 44px de altura: o mesmo mínimo de alvo de toque do celular. Um monitor
   tem cursor preciso e toleraria menos, mas a mesma janela pode estar
   num tablet com dedo — e reduzir aqui não compraria nada visualmente. */
const ALTURA = 44;
const INTERVALO = 2;
const INTERVALO_WEB = spacing.md;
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
  rotulo: { fontSize: type.corpo, letterSpacing: tracking.corpo, fontFamily: fonts.regular, flexShrink: 1 },

  coluna: { height: '100%', backgroundColor: theme.paper },
  /* Mesma linha do cabeçalho das telas: as duas se emendam na borda da coluna. */
  faixa: { justifyContent: 'center', borderBottomWidth: 1, borderBottomColor: theme.rule },
  /* Alvo de 44 px com a logo parada em x=16: a folga do foco sai da margem. */
  linkMarca: { height: ALTURA, marginLeft: RESPIRO_MOLDURA, alignItems: 'center', justifyContent: 'center', borderRadius: radius.md },
  linkMarcaLogo: { alignSelf: 'flex-start', marginLeft: RESPIRO_MOLDURA - spacing.sm, paddingHorizontal: spacing.sm },
  bloco: { flex: 1, minHeight: 0, marginTop: RESPIRO_MOLDURA, marginLeft: RESPIRO_MOLDURA },
  lista: { flex: 1 },
  listaConteudo: { padding: spacing.md, gap: INTERVALO_WEB },
  rodapeWeb: { padding: spacing.md, borderTopWidth: 1, borderTopColor: theme.rule },
  /* Borda reservada em todos, para o destaque do Perfil não empurrar o texto. */
  itemWeb: { borderWidth: 1, borderColor: 'transparent', paddingHorizontal: spacing.md - 1 },
  pilulaAtiva: {
    position: 'absolute',
    top: spacing.md,
    left: spacing.md,
    right: spacing.md,
    height: ALTURA,
    borderRadius: radius.md,
    borderWidth: 1,
    ...theme.seletorAtivo,
  },
  pessoa: { flexShrink: 1, minWidth: 0 },
  saudacao: { color: theme.inkFaint, fontSize: type.legenda, lineHeight: lh(type.legenda, 'apoio'), letterSpacing: tracking.pequeno, fontFamily: fonts.light },
  /* Sobre a pílula sólida da transparência reduzida o apagado cai para 3,9:1. */
  saudacaoAtiva: { color: theme.inkSoft },
  nome: { lineHeight: lh(type.corpo, 'apoio') },
});
