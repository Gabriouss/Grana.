import { useEffect, useRef, useState, type ReactNode } from 'react';
import { PanResponder, Platform, StyleSheet, View, type LayoutRectangle } from 'react-native';
import Ionicons from '@expo/vector-icons/Ionicons';
import { screenRhythm, theme, radius, spacing } from '@/lib/theme';
import { useBreakpoint } from '@/lib/breakpoints';

const ALTURA_ALCA = 26;

/* Folga que um cabeçalho abre à direita para a alça caber ao lado do controle
   dele. A conta: a alça começa a 16 da borda e tem ~32 de largura, então
   ocupa até 48 — a folga precisa passar disso com uma margem visível, ou o
   controle fica encostado nela. Com 52 sobravam 4px e o resultado parecia
   colado; 68 deixa 20px de respiro. */
export const ESPACO_ALCA = 68;

export type Widget = {
  chave: string;
  conteudo: ReactNode;
  /**
   * Distância do topo do bloco até a alça. O padrão alinha com a primeira
   * linha de texto DENTRO de um card, que começa depois do padding de 16.
   * Blocos que são seção (rótulo solto, sem moldura — "Cofrinhos & metas",
   * "Últimos lançamentos") têm o texto começando em y=0, e nesses a alça
   * precisa subir para ficar na mesma linha do rótulo em vez de flutuar
   * sobre o conteúdo abaixo dele.
   */
  alcaTopo?: number;
};

/**
 * Grade de widgets da Início: distribui os cards em colunas quando há largura
 * e, na web, deixa reordená-los arrastando.
 *
 * No celular (e em qualquer tamanho no app nativo) devolve a pilha vertical de
 * sempre, sem alça de arraste e sem View extra — o app publicado não muda.
 *
 * **Por que arrastar por uma alça, e não pelo card inteiro.** Os cards contêm
 * botões, chips de categoria e carrosséis horizontais. Se o card todo captasse
 * o gesto, arrastar competiria com rolar o carrossel e com tocar num botão, e
 * o resultado seria um card que às vezes se move quando você queria clicar. A
 * alça aparece no hover, no canto do card, e é a única região que inicia o
 * arraste.
 *
 * **Alternativa sem arrastar.** Arraste nunca é o único caminho: o botão
 * "Personalizar Início" continua reordenando pela lista. Isso não é zelo
 * extra — a WCAG 2.2 exige uma alternativa de ponteiro único para toda
 * operação de arrastar, e quem usa teclado ou tem dificuldade motora fina
 * depende dela.
 */
export default function WidgetGrid({
  widgets,
  onReordenar,
}: {
  widgets: Widget[];
  onReordenar: (chavesNaNovaOrdem: string[]) => void;
}) {
  const { colunas } = useBreakpoint();
  const podeArrastar = Platform.OS === 'web' && colunas > 1;

  const refs = useRef<Record<string, View | null>>({});
  const areas = useRef<Record<string, LayoutRectangle>>({});
  const [arrastando, setArrastando] = useState<string | null>(null);
  const [alvo, setAlvo] = useState<string | null>(null);
  const [sobreVoo, setSobreVoo] = useState<string | null>(null);

  /* Hover escutado direto no nó do DOM, não via Pressable.
     Motivo: vários cards JÁ são Pressable (o de faturas abre a tela de
     Crédito ao clicar). Um Pressable dentro de outro absorve o evento de
     hover e não o repassa ao pai, então a alça não aparecia exatamente nos
     cards clicáveis — que são a maioria. `mouseenter`/`mouseleave` ligados
     ao elemento não dependem de propagação nem de bubbling, então funcionam
     igual em card clicável e em card estático. */
  useEffect(() => {
    if (!podeArrastar) return;
    const limpezas: (() => void)[] = [];
    for (const w of widgets) {
      const node = refs.current[w.chave] as unknown as HTMLElement | null;
      if (!node || typeof node.addEventListener !== 'function') continue;
      const entrar = () => setSobreVoo(w.chave);
      const sair = () => setSobreVoo((atual) => (atual === w.chave ? null : atual));
      node.addEventListener('mouseenter', entrar);
      node.addEventListener('mouseleave', sair);
      /* `focusin`/`focusout` (que sobem, ao contrário de `focus`/`blur`) fazem
         o mesmo pelo teclado: chegar na alça com Tab a revela, igual ao mouse.
         Sem isso ela ficava focável e invisível, que é pior do que não existir
         — o anel de foco pousaria num retângulo em branco. */
      node.addEventListener('focusin', entrar);
      node.addEventListener('focusout', sair);
      limpezas.push(() => {
        node.removeEventListener('mouseenter', entrar);
        node.removeEventListener('mouseleave', sair);
        node.removeEventListener('focusin', entrar);
        node.removeEventListener('focusout', sair);
      });
    }
    return () => limpezas.forEach((f) => f());
  }, [podeArrastar, widgets.map((w) => w.chave).join('|')]);

  /* Medido uma vez por arraste, e não a cada movimento: as posições não mudam
     enquanto o gesto acontece (nada reflui até soltar), então remedir a cada
     frame seria trabalho jogado fora no meio de uma animação. */
  function medirTudo(): Promise<void> {
    const pendentes = widgets.map(
      (w) =>
        new Promise<void>((resolve) => {
          const node = refs.current[w.chave];
          if (!node) return resolve();
          node.measureInWindow((x, y, width, height) => {
            areas.current[w.chave] = { x, y, width, height };
            resolve();
          });
        })
    );
    return Promise.all(pendentes).then(() => undefined);
  }

  function chaveSob(px: number, py: number): string | null {
    for (const [chave, r] of Object.entries(areas.current)) {
      if (px >= r.x && px <= r.x + r.width && py >= r.y && py <= r.y + r.height) return chave;
    }
    return null;
  }

  function criarResponder(chave: string) {
    return PanResponder.create({
      onStartShouldSetPanResponder: () => true,
      onMoveShouldSetPanResponder: () => true,
      onPanResponderGrant: () => {
        setArrastando(chave);
        medirTudo();
      },
      onPanResponderMove: (_e, gesto) => {
        setAlvo(chaveSob(gesto.moveX, gesto.moveY));
      },
      onPanResponderRelease: (_e, gesto) => {
        const destino = chaveSob(gesto.moveX, gesto.moveY);
        setArrastando(null);
        setAlvo(null);
        if (!destino || destino === chave) return;

        const ordem = widgets.map((w) => w.chave);
        const de = ordem.indexOf(chave);
        const para = ordem.indexOf(destino);
        if (de < 0 || para < 0) return;
        // Troca de verdade — só os dois índices envolvidos mudam. A versão
        // anterior (splice tira-e-insere) empurrava todo mundo entre os dois
        // pontos uma posição, então soltar o card 0 sobre o card 3 também
        // deslocava os cards 1 e 2, que não tinham nada a ver com o gesto.
        [ordem[de], ordem[para]] = [ordem[para], ordem[de]];
        onReordenar(ordem);
      },
      onPanResponderTerminate: () => {
        setArrastando(null);
        setAlvo(null);
      },
    });
  }

  const envolver = (w: Widget) => (
    <View
      key={w.chave}
      ref={(node) => {
        refs.current[w.chave] = node;
      }}
      style={[
        podeArrastar && styles.slot,
        arrastando === w.chave && styles.slotArrastando,
        alvo === w.chave && arrastando && arrastando !== w.chave && styles.slotAlvo,
      ]}
    >
      {w.conteudo}
      {/* A alça é RENDERIZADA sempre e só some por opacidade. Enquanto ela só
          existia no hover, reordenar arrastando era invisível para quem não usa
          mouse: não dava para chegar nela com Tab, porque um elemento que não
          está no DOM não está na ordem de tabulação. A WCAG 2.2 já estava
          satisfeita pelo caminho alternativo ("Personalizar Início"), mas
          descobrir que o arraste existe dependia de passar o ponteiro por cima
          — e ninguém passa o ponteiro à toa. */}
      {podeArrastar && (
        <Alca
          responder={criarResponder(w.chave)}
          ativo={arrastando === w.chave}
          topo={w.alcaTopo}
          visivel={sobreVoo === w.chave || arrastando === w.chave}
        />
      )}
    </View>
  );

  if (colunas === 1) {
    return <>{widgets.map(envolver)}</>;
  }

  /* Web larga: grade CSS de 12 colunas (polimento de 07/12/2026). As linhas
     fixas da fase 2 começavam todas no mesmo y e cada uma tinha a altura do
     seu bloco mais alto, então um card curto ao lado de um alto deixava um
     vão até a linha seguinte. Aqui cada bloco ocupa 4, 8 ou 12 colunas e
     tantas linhas de 1 px quanto a altura real dele mais o respiro; o
     `dense` encaixa o próximo bloco no primeiro vão que couber. */
  if (Platform.OS === 'web' && colunas === 3) {
    return (
      <View style={styles.gradeCss}>
        {widgets.map((w) => (
          <CelulaDaGrade key={w.chave} peso={pesoNaGrade(w.chave)}>
            {envolver(w)}
          </CelulaDaGrade>
        ))}
      </View>
    );
  }

  const baldes: Widget[][] = Array.from({ length: colunas }, () => []);
  widgets.forEach((w, i) => baldes[i % colunas].push(w));

  return (
    <View style={styles.linha}>
      {baldes.map((balde, i) => (
        <View key={i} style={styles.coluna}>
          {balde.map(envolver)}
        </View>
      ))}
    </View>
  );
}

/** Colunas de cada bloco da Início numa régua de 12 (só web larga). Só 4, 8
    e 12: as divisões verticais de cima caem nas mesmas linhas das de baixo.
    Comprometimento futuro e Últimos lançamentos ocupam a largura toda: com 8,
    o terço da direita ficava vazio ao lado deles (Faturas e Vence esta semana
    terminam bem antes), um vão de ~300 px medido a 1440. */
const PESOS: Record<string, number> = {
  saldo: 4, cofrinhos: 8, atalhos: 4, fluxo: 8, categoria: 4, orcamento: 4,
  credito: 4, boletos: 4, timeline: 12, lancamentos: 12,
};
export function pesoNaGrade(chave: string): number {
  return PESOS[chave] ?? 4;
}

/** Altura usada antes da primeira medida (export estático e 1º quadro). */
const ALTURA_ANTES_DA_MEDIDA = 240;

/** Linhas de 1 px que um bloco ocupa: a altura real do conteúdo mais o
    respiro até o bloco de baixo. O respiro fica FORA da medida, então a
    medida não depende do tamanho da célula e não há laço de redimensionar. */
export function linhasDaCelula(altura: number | null, respiro: number = screenRhythm.gap): number {
  return Math.max(1, Math.ceil((altura ?? ALTURA_ANTES_DA_MEDIDA) + respiro));
}

/** Uma célula da grade CSS: mede a altura do miolo com ResizeObserver e
    reserva só as linhas que ele usa. */
function CelulaDaGrade({ peso, children }: { peso: number; children: ReactNode }) {
  const mioloRef = useRef<View>(null);
  const [altura, setAltura] = useState<number | null>(null);
  useEffect(() => {
    const no = mioloRef.current as unknown as HTMLElement | null;
    if (!no || typeof no.getBoundingClientRect !== 'function' || typeof ResizeObserver === 'undefined') return;
    const medir = () => {
      const h = Math.ceil(no.getBoundingClientRect().height);
      setAltura((anterior) => (anterior === h ? anterior : h));
    };
    medir();
    const observador = new ResizeObserver(medir);
    observador.observe(no);
    return () => observador.disconnect();
  }, []);
  return (
    <View style={[styles.celulaCss, { gridColumn: `span ${peso}`, gridRowEnd: `span ${linhasDaCelula(altura)}` } as any]}>
      <View ref={mioloRef}>{children}</View>
    </View>
  );
}

function Alca({
  responder,
  ativo,
  topo = spacing.lg,
  visivel,
}: {
  responder: ReturnType<typeof PanResponder.create>;
  ativo: boolean;
  topo?: number;
  visivel: boolean;
}) {
  return (
    <View
      {...responder.panHandlers}
      accessible
      accessibilityRole="adjustable"
      accessibilityLabel="Arrastar para reordenar. Também é possível reordenar em Personalizar Início."
      style={[
        styles.alca,
        { top: topo },
        ativo && styles.alcaAtiva,
        !visivel && styles.alcaOculta,
        { cursor: ativo ? 'grabbing' : 'grab' } as any,
      ]}
    >
      <Ionicons name="reorder-two-outline" size={16} color={ativo ? theme.paper : theme.inkFaint} />
    </View>
  );
}

const styles = StyleSheet.create({
  linha: { flexDirection: 'row', alignItems: 'flex-start', gap: screenRhythm.gap },
  /* flexBasis 0: colunas de largura igual mesmo com conteúdos de larguras
     naturais diferentes. Sem isso o flex reparte a sobra proporcionalmente ao
     conteúdo e as colunas saem desiguais. */
  coluna: { flex: 1, flexBasis: 0, minWidth: 0, gap: screenRhythm.gap },
  /* `display: grid` e as propriedades `grid*` passam direto para o CSS no
     react-native-web; o tipo do RN não as conhece, daí o `as any`. */
  gradeCss: {
    display: 'grid',
    gridTemplateColumns: 'repeat(12, minmax(0, 1fr))',
    gridAutoRows: '1px',
    gridAutoFlow: 'dense',
    columnGap: screenRhythm.gap,
    rowGap: 0,
    alignItems: 'start',
  } as any,
  celulaCss: { width: '100%', minWidth: 0 },
  slot: { position: 'relative' },
  slotArrastando: { opacity: 0.45 },
  slotAlvo: {
    borderRadius: radius.lg,
    borderWidth: 2,
    borderColor: theme.accent2,
    borderStyle: 'dashed',
  },
  alca: {
    position: 'absolute',
    /* Dentro do card, no canto superior direito. Os cabeçalhos que já tinham
       controle nesse canto abrem um recuo (ESPACO_ALCA) para a alça caber ao
       lado, em vez de por cima — foi assim que o "Ver todos", o "+ Definir" e
       o selo de nível pararam de ser cobertos. */
    right: spacing.lg,
    height: ALTURA_ALCA,
    paddingHorizontal: spacing.sm,
    borderRadius: radius.sm,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: theme.paperRaised,
    borderWidth: 1,
    borderColor: theme.rule,
  },
  alcaAtiva: { backgroundColor: theme.accent2, borderColor: theme.accent2 },
  /* Invisível, mas ainda focável. `pointerEvents: 'none'` é obrigatório junto:
     um elemento com opacidade zero continua interceptando clique, e a alça
     mora no canto superior direito do card, exatamente onde vivem o "Ver
     todos" e o "+ Definir". Sem isso ela roubaria o clique deles. O ponteiro
     entrando no card já a torna visível antes de qualquer clique valer. */
  alcaOculta: { opacity: 0, pointerEvents: 'none' },
});
