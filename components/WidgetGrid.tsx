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
  /** Distância da borda direita até a alça. Padrão `spacing.lg`. O card que
      tem controle encostado na borda direita do cabeçalho (o "Ver todos" de
      Últimos lançamentos na web larga) passa aqui a largura dele, e a alça
      fica ao lado do controle em vez de por cima. */
  alcaDireita?: number;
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
          direita={w.alcaDireita}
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
     `dense` encaixa o próximo bloco no primeiro vão que couber, e o vão que
     sobrar embaixo de um card (antes de um bloco largo) é preenchido
     esticando a moldura dele. Ver `GradeCss`. */
  if (Platform.OS === 'web' && colunas === 3) {
    return <GradeCss widgets={widgets} envolver={envolver} />;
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
    Densidade compacta (07/12/2026): Categorias rápidas vira faixa fina de
    largura toda (12), e Comprometimento futuro (4) divide a última faixa com
    Últimos lançamentos (8). Na ordem padrão cada faixa soma 12. */
const PESOS: Record<string, number> = {
  saldo: 4, cofrinhos: 8, atalhos: 12, fluxo: 8, categoria: 4, orcamento: 4,
  credito: 4, boletos: 4, timeline: 4, lancamentos: 8,
};
export function pesoNaGrade(chave: string): number {
  return PESOS[chave] ?? 4;
}

export type LugarNaGrade = { chave: string; colunas: number; faixa: number };

/** Faixas da web larga a partir SÓ dos blocos ativos, na ordem da pessoa
    (adendo 15 da densidade, 07/12/2026). Os pesos fixos só fechavam 12 na
    ordem padrão: com Cofrinhos e Atalhos desligados sobrava coluna vazia e
    um card esticava centenas de px. Aqui cada bloco entra na faixa atual
    enquanto couber; a faixa fecha em 12 e, se sobrar espaço, os blocos dela
    crescem na proporção do peso (dois de 4 viram 6 e 6; um sozinho vira 12).
    Pura, para testar. */
export function montarFaixas(chaves: string[]): LugarNaGrade[] {
  const lugares: LugarNaGrade[] = [];
  let atual: string[] = [];
  let soma = 0;
  let faixa = 0;
  const fechar = () => {
    if (!atual.length) return;
    const exatas = atual.map((c) => (pesoNaGrade(c) * 12) / soma);
    const colunas = exatas.map(Math.floor);
    let resto = 12 - colunas.reduce((a, b) => a + b, 0);
    for (let i = 0; resto > 0; i = (i + 1) % colunas.length, resto--) colunas[i]++;
    atual.forEach((chave, i) => lugares.push({ chave, colunas: colunas[i], faixa }));
    faixa++;
    atual = [];
    soma = 0;
  };
  for (const chave of chaves) {
    const peso = Math.min(12, pesoNaGrade(chave));
    if (soma + peso > 12) fechar();
    atual.push(chave);
    soma += peso;
  }
  fechar();
  return lugares;
}

export type CaixaNaGrade = { esquerda: number; direita: number; topo: number; base: number };

/** Quanto esticar cada bloco para fechar o vão embaixo dele: até o topo do
    bloco de baixo que divide alguma coluna com ele, menos o respiro; sem
    bloco embaixo, até a base da grade (a base fica reta). `base` é a altura
    NATURAL, sem esticar. Blocos de altura zero (ocultos por flag) não contam.
    Na grade em faixas o vizinho de baixo começa na base da faixa mais o
    respiro, então todo card da faixa fica com a altura do mais alto dela,
    com qualquer combinação de blocos (item 16; antes havia trava de 40 px).
    Pura, para testar. */
export function sobrasParaEsticar(caixas: CaixaNaGrade[], respiro: number): number[] {
  const visiveis = caixas.filter((c) => c.base > c.topo);
  if (!visiveis.length) return caixas.map(() => 0);
  const fundo = Math.max(...visiveis.map((c) => c.base));
  return caixas.map((c, i) => {
    if (c.base <= c.topo) return 0;
    const abaixo = caixas.filter(
      (o, j) => j !== i && o.base > o.topo && o.topo >= c.base - 1 && o.esquerda < c.direita - 1 && c.esquerda < o.direita - 1
    );
    const alvo = abaixo.length ? Math.min(...abaixo.map((o) => o.topo)) - respiro : fundo;
    return Math.max(0, Math.floor(alvo - c.base));
  });
}

/** A moldura visível do bloco: o primeiro descendente (pela linha dos
    primeiros filhos) com borda. Todos os blocos da Início na web larga têm
    o card padrão (styles.card ou equivalente). */
function molduraDe(miolo: HTMLElement | null): HTMLElement | null {
  let no = miolo?.firstElementChild as HTMLElement | null;
  for (let nivel = 0; no && nivel < 6; nivel++) {
    if (getComputedStyle(no).borderTopWidth === '1px') return no;
    no = no.firstElementChild as HTMLElement | null;
  }
  return null;
}

/** Conteúdo de um bloco que cresceu além de 8 colunas fica na largura de 8:
    a moldura enche a faixa, mas linhas de lista e de valor não atravessam
    1100 px (adendo 15). Marca o que limitou para desfazer na próxima passada.
    Filho marcado com `data-largura-cheia` (o cabeçalho de Últimos lançamentos,
    com o "Ver todos" na borda direita) não é limitado. */
function limitarConteudo(moldura: HTMLElement | null, limite: number | null) {
  if (!moldura) return;
  for (const filho of Array.from(moldura.children) as HTMLElement[]) {
    if (filho.dataset.limiteGrade) { filho.style.maxWidth = ''; delete filho.dataset.limiteGrade; }
    if (limite !== null && !filho.dataset.larguraCheia && getComputedStyle(filho).position !== 'absolute') {
      filho.style.maxWidth = `${limite}px`;
      filho.dataset.limiteGrade = '1';
    }
  }
}

/** Linhas opcionais de um bloco (marcadas com `dataSet={{ opcionalGrade: '1' }}`
    e escondidas por padrão): dado real que só aparece no espaço que o card
    ganhou ao esticar até a base da faixa, como as próximas contas em Vence
    esta semana e o vencimento de cada fatura (item 16). Nunca aumentam a
    faixa: entram uma a uma, na ordem, enquanto o bloco couber na altura que
    já teria. */
function opcionaisDe(miolo: HTMLElement | null): HTMLElement[] {
  return miolo ? (Array.from(miolo.querySelectorAll('[data-opcional-grade]')) as HTMLElement[]) : [];
}

function alturaNatural(no: HTMLElement | null): number {
  if (!no) return 0;
  return Math.max(no.offsetHeight ?? 0, Math.ceil(no.getBoundingClientRect().height));
}

/**
 * A grade CSS da web larga, em faixas (densidade compacta, 07/12/2026): cada
 * linha da grade tem a altura do bloco mais alto dela, e os blocos da mesma
 * faixa começam na mesma altura. Antes eram linhas de 1 px (alvenaria), e um
 * bloco 16 px mais alto que o vizinho empurrava a faixa de baixo para outra
 * coluna. Uma passada só, síncrona, faz tudo sem laço:
 * 1. tira o esticamento anterior das molduras;
 * 2. mede a altura natural de cada miolo (altura zero = oculto por flag);
 * 3. mede onde cada bloco caiu e estica a moldura até o vizinho de baixo,
 *    ou seja, até a base da faixa. Esticar a moldura não muda a altura da
 *    faixa (o mais alto não estica), então não há laço.
 * O ResizeObserver e o MutationObserver (sem
 * `attributes`, para ignorar hover e o próprio `minHeight`) rodam a passada
 * quando o conteúdo muda; depois de uma passada os tamanhos finais são os
 * mesmos, então o observador estabiliza sem disparar outra.
 */
function GradeCss({ widgets, envolver }: { widgets: Widget[]; envolver: (w: Widget) => ReactNode }) {
  const gradeRef = useRef<View>(null);
  const [alturas, setAlturas] = useState<Record<string, number>>({});
  const chaves = widgets.map((w) => w.chave).join('|');
  const passada = useRef<() => void>(() => {});
  passada.current = () => {
    const grade = gradeRef.current as unknown as HTMLElement | null;
    if (!grade || typeof grade.getBoundingClientRect !== 'function') return;
    const miolos = Array.from(grade.children).map((celula) => celula.firstElementChild as HTMLElement | null);
    const molduras = miolos.map(molduraDe);
    for (const m of molduras) if (m) m.style.minHeight = '';
    const opcionais = miolos.map(opcionaisDe);
    for (const lista of opcionais) for (const o of lista) o.style.display = '';
    /* Largura de 8 colunas, para o conteúdo dos blocos que cresceram além do
       próprio peso (a faixa de Categorias rápidas nasce com 12 e não limita). */
    const coluna = (grade.clientWidth - 11 * screenRhythm.gap) / 12;
    const oitoColunas = 8 * coluna + 7 * screenRhythm.gap;
    miolos.forEach((m, i) => {
      const moldura = molduras[i];
      if (!m || !moldura) return;
      const s = getComputedStyle(moldura);
      const recuo = parseFloat(s.paddingLeft) + parseFloat(s.paddingRight) + 2;
      const cresceu = pesoNaGrade(widgets[i]?.chave ?? '') < 12 && m.getBoundingClientRect().width > oitoColunas + 1;
      limitarConteudo(moldura, cresceu ? Math.floor(oitoColunas - recuo) : null);
    });
    const naturais = miolos.map(alturaNatural);
    const alturasMoldura = molduras.map(alturaNatural);
    const novas: Record<string, number> = {};
    widgets.forEach((w, i) => { if (miolos[i]) novas[w.chave] = naturais[i]; });
    setAlturas((atuais) => (widgets.every((w) => atuais[w.chave] === novas[w.chave]) ? atuais : novas));
    const caixas = miolos.map((m, i) => {
      const b = m ? m.getBoundingClientRect() : { left: 0, right: 0, top: 0 };
      return { esquerda: b.left, direita: b.right, topo: b.top, base: b.top + naturais[i] };
    });
    sobrasParaEsticar(caixas, screenRhythm.gap).forEach((sobra, i) => {
      const moldura = molduras[i];
      if (moldura && sobra > 0) {
        const limite = naturais[i] + sobra + 0.5;
        for (const o of opcionais[i]) {
          o.style.display = 'flex';
          if (alturaNatural(miolos[i]) > limite) { o.style.display = ''; break; }
        }
        moldura.style.minHeight = `${alturasMoldura[i] + sobra}px`;
      }
    });
  };
  useEffect(() => {
    const grade = gradeRef.current as unknown as HTMLElement | null;
    if (!grade || typeof ResizeObserver === 'undefined') return;
    let quadro = 0;
    const agendar = () => {
      if (quadro || typeof requestAnimationFrame === 'undefined') return;
      quadro = requestAnimationFrame(() => {
        quadro = 0;
        passada.current();
      });
    };
    const observador = new ResizeObserver(() => passada.current());
    observador.observe(grade);
    Array.from(grade.children).forEach((celula) => { if (celula.firstElementChild) observador.observe(celula.firstElementChild); });
    const mutacoes = typeof MutationObserver !== 'undefined'
      ? new MutationObserver(agendar)
      : null;
    mutacoes?.observe(grade, { childList: true, subtree: true, characterData: true });
    passada.current();
    return () => {
      if (quadro && typeof cancelAnimationFrame !== 'undefined') cancelAnimationFrame(quadro);
      mutacoes?.disconnect();
      observador.disconnect();
    };
  }, [chaves]);
  /* Depois que os `span` mudam, os blocos trocam de lugar sem mudar de
     tamanho: o observador não vê, então a passada roda de novo aqui. */
  useEffect(() => { passada.current(); }, [alturas]);
  /* Faixas só com os blocos que aparecem: os desligados em Personalizar
     Início já não chegam aqui, e os ocultos por flag (altura zero) saem. */
  const lugares = new Map(montarFaixas(widgets.filter((w) => alturas[w.chave] !== 0).map((w) => w.chave)).map((l) => [l.chave, l]));
  return (
    <View ref={gradeRef} style={styles.gradeCss}>
      {widgets.map((w) => {
        const altura = alturas[w.chave];
        const lugar = lugares.get(w.chave);
        return (
          <View
            key={w.chave}
            style={[
              styles.celulaCss,
              altura === 0
                ? ({ display: 'none' } as any)
                : ({ gridColumn: `span ${lugar?.colunas ?? 12}`, gridRowStart: (lugar?.faixa ?? 0) + 1 } as any),
            ]}
          >
            <View>{envolver(w)}</View>
          </View>
        );
      })}
    </View>
  );
}

function Alca({
  responder,
  ativo,
  topo = spacing.lg,
  direita,
  visivel,
}: {
  responder: ReturnType<typeof PanResponder.create>;
  ativo: boolean;
  topo?: number;
  direita?: number;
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
        direita !== undefined && { right: direita },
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
    gridAutoFlow: 'row',
    columnGap: screenRhythm.gap,
    rowGap: screenRhythm.gap,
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
