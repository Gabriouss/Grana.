import type { User } from '@supabase/supabase-js';
import { supabase } from './supabase';
import type { NomeIconeGrana } from '@/components/IconeGrana';
import { lerSessaoDoDisco, PRAZO_DONO_PADRAO_MS, sessaoDoCliente, sessaoEstaTravada } from './sessao-offline';

export type HomeBlockKey =
  | 'saldo'
  | 'cofrinhos'
  | 'atalhos'
  | 'fluxo'
  | 'categoria'
  | 'orcamento'
  | 'credito'
  | 'boletos'
  | 'timeline'
  | 'lancamentos';

export type HomeBlockConfig = { key: HomeBlockKey; visible: boolean };

/* Rótulo, ícone e descrição do editor do celular (HomeCustomizerModal). Ficam
   juntos para um bloco novo ser descrito num lugar só. */
export const HOME_BLOCK_LABELS: Record<HomeBlockKey, string> = {
  saldo: 'Livre para gastar',
  cofrinhos: 'Cofrinhos e metas',
  atalhos: 'Atalhos rápidos por categoria',
  fluxo: 'Gráfico de fluxo financeiro',
  categoria: 'Gastos por categoria',
  orcamento: 'Orçamentos do mês',
  credito: 'Resumo de faturas de crédito',
  boletos: 'Próximos boletos a vencer',
  timeline: 'Comprometimento futuro',
  lancamentos: 'Últimos lançamentos',
};

export const HOME_BLOCK_ICONS: Record<HomeBlockKey, NomeIconeGrana> = {
  saldo: 'saldo',
  cofrinhos: 'cofre',
  atalhos: 'novo',
  fluxo: 'grafico',
  categoria: 'rosca',
  orcamento: 'limite',
  credito: 'credito',
  boletos: 'boleto',
  timeline: 'calendario',
  lancamentos: 'recibo',
};

export const HOME_BLOCK_DESCRIPTIONS: Record<HomeBlockKey, string> = {
  saldo: 'Quanto ainda dá para gastar por dia: o saldo do mês, menos o que você guardou nos cofrinhos.',
  cofrinhos: 'Suas metas de economia, com progresso e atalho para guardar.',
  atalhos: 'Atalhos por categoria para lançar uma saída em um toque.',
  fluxo: 'Entradas e saídas ao longo do mês, da semana ou do ano.',
  categoria: 'Quanto você gastou em cada categoria.',
  orcamento: 'Limite definido por categoria e o quanto já foi usado.',
  credito: 'Fatura atual dos seus cartões, com atalho para o detalhe.',
  boletos: 'Contas fixas que vencem nos próximos dias.',
  timeline: 'Projeção dos próximos 6 meses, incluindo parcelas futuras.',
  lancamentos: 'As 5 movimentações mais recentes, para editar ou excluir.',
};

export type HomePreset = 'essencial' | 'metas' | 'completo';
export const MODELOS: { key: HomePreset; label: string; desc: string }[] = [
  { key: 'essencial', label: 'Essencial', desc: 'Livre para gastar, gastos por categoria, atalhos e últimos lançamentos.' },
  { key: 'metas', label: 'Metas e limites', desc: 'Livre para gastar, cofrinhos, orçamentos, gastos por categoria e boletos.' },
  { key: 'completo', label: 'Completo', desc: 'Todos os blocos, incluindo fluxo, faturas e compromissos futuros.' },
];

/* Geometria do computador: desenha a grade de 12 colunas e as miniaturas dos
   modelos. A ordem do celular fica em ORDEM_CELULAR, logo abaixo: mudar uma
   faixa aqui nunca muda o celular nem o que é gravado para o APK. */
export const FAIXAS: Record<HomePreset, [HomeBlockKey, number][][]> = {
  essencial: [[['atalhos', 12]], [['saldo', 6], ['categoria', 6]], [['lancamentos', 12]]],
  metas: [
    [['saldo', 5], ['cofrinhos', 7]],
    [['orcamento', 4], ['categoria', 4], ['boletos', 4]],
  ],
  completo: [
    [['atalhos', 12]],
    [['saldo', 5], ['cofrinhos', 7]],
    [['fluxo', 7], ['categoria', 5]],
    [['orcamento', 4], ['credito', 4], ['boletos', 4]],
    [['timeline', 4], ['lancamentos', 8]],
  ],
};

/** Ordem de leitura de cada modelo no celular, e a que é gravada em `home_layout`. */
const ORDEM_CELULAR: Record<HomePreset, HomeBlockKey[]> = {
  essencial: ['saldo', 'categoria', 'atalhos', 'lancamentos'],
  metas: ['saldo', 'cofrinhos', 'orcamento', 'categoria', 'boletos'],
  completo: ['saldo', 'cofrinhos', 'atalhos', 'fluxo', 'categoria', 'orcamento', 'credito', 'boletos', 'timeline', 'lancamentos'],
};

const chaves = (modelo: HomePreset) => ORDEM_CELULAR[modelo];
const todas = chaves('completo');

export function layoutDoPreset(modelo: HomePreset): HomeBlockConfig[] {
  const ativos = chaves(modelo);
  // O APK anterior reativa blocos ausentes. Enviar também os ocultos.
  return [...ativos, ...todas.filter(key => !ativos.includes(key))]
    .map(key => ({ key, visible: ativos.includes(key) }));
}

export function modeloDoLayout(config: HomeBlockConfig[]): HomePreset {
  const visiveis = config.filter(b => b?.visible === true && todas.includes(b.key)).map(b => b.key);
  if (!visiveis.length) return 'completo';
  // Menor modelo que ainda mostra tudo que a pessoa usava, inclusive nos modelos antigos.
  return MODELOS.find(({ key }) => visiveis.every(k => chaves(key).includes(k)))?.key ?? 'completo';
}

/* Guardado em user_metadata do Supabase Auth — mesmo padrão de
   lib/diagnostico.ts e lib/profile.ts — em vez de AsyncStorage local. A
   personalização é por CONTA, não por aparelho: guardar só localmente fazia
   a organização dos cards sumir ao deslogar e entrar de novo (ou trocar de
   aparelho/navegador), porque cada AsyncStorage é isolado por dispositivo.

   São duas escolhas independentes desde 22/12/2026: a ordem e os blocos do
   celular em `home_layout` (o formato que o APK anterior já lê) e o modelo da
   grade do computador em `home_layout_web`. Salvar uma nunca regrava a outra. */
const CHAVE_METADATA = 'home_layout';
const CHAVE_WEB = 'home_layout_web';

const ehModelo = (valor: unknown): valor is HomePreset => MODELOS.some(({ key }) => key === valor);

export function layoutPadrao(): HomeBlockConfig[] {
  return layoutDoPreset('completo');
}

/**
 * A Início do celular: a ordem e a visibilidade exatamente como foram salvas.
 * Chave que o app não conhece sai, repetida conta uma vez, e bloco que a pessoa
 * nunca configurou entra visível no fim. Quem só escolheu um modelo no
 * computador começa por ele.
 */
export function layoutDoUsuario(user: Pick<User, 'user_metadata'> | null | undefined): HomeBlockConfig[] {
  const salvo = user?.user_metadata?.[CHAVE_METADATA];
  const layout: HomeBlockConfig[] = [];
  for (const b of Array.isArray(salvo) ? salvo : []) {
    if (todas.includes(b?.key) && !layout.some(({ key }) => key === b.key)) {
      layout.push({ key: b.key, visible: b.visible === true });
    }
  }
  if (!layout.length) {
    const web = user?.user_metadata?.[CHAVE_WEB];
    return ehModelo(web) ? layoutDoPreset(web) : layoutPadrao();
  }
  return [...layout, ...todas.filter(key => !layout.some(b => b.key === key)).map(key => ({ key, visible: true }))];
}

/** O modelo da grade do computador. Sem escolha própria, o mais próximo do celular. */
export function modeloWebDoUsuario(user: Pick<User, 'user_metadata'> | null | undefined): HomePreset {
  const web = user?.user_metadata?.[CHAVE_WEB];
  if (ehModelo(web)) return web;
  const salvo = user?.user_metadata?.[CHAVE_METADATA];
  return Array.isArray(salvo) ? modeloDoLayout(salvo) : 'completo';
}

/**
 * O layout como está gravado no aparelho, sem falar com o servidor.
 *
 * A personalização mora em `user_metadata`, que o auth-js grava junto da
 * sessão no disco. Ler dali responde na hora, com ou sem rede e com o token
 * vencido, e é o que deixa a Início desenhar os blocos já na primeira pintura.
 */
async function donoNoAparelho(): Promise<User | null> {
  return (await lerSessaoDoDisco())?.user ?? null;
}

/**
 * O layout da conta, com prazo.
 *
 * Até 07/11/2026 isto chamava `supabase.auth.getSession()` cru. Com o token
 * vencido e a rede ruim ele renova antes de responder e fica preso de 25 a 40
 * segundos (ver `lib/sessao-offline.ts`), e a Início ficava sem nenhum bloco
 * esse tempo todo, porque a lista nascia vazia e só esta função a preenchia.
 * Agora usa o mesmo caminho com prazo do resto do app e cai para o disco.
 */
async function donoDaConta(): Promise<User | null> {
  let user: User | null = null;
  /* Renovação já presa: perguntar de novo só esperaria o prazo outra vez. */
  if (!sessaoEstaTravada()) {
    try {
      const { data, error } = await sessaoDoCliente(PRAZO_DONO_PADRAO_MS);
      if (!error) user = data.session?.user ?? null;
    } catch {
      // Estourou o prazo ou a rede falhou: o disco responde logo abaixo.
    }
  }
  return user ?? donoNoAparelho();
}

/**
 * Aplica o layout em duas etapas: primeiro o do aparelho (imediato), depois o
 * do servidor quando chegar. Uma falha numa etapa deixa na tela o que já está
 * lá, com log — nunca esvazia a Início.
 */
export async function carregarLayoutHomeEmEtapas(
  aplicar: (layout: HomeBlockConfig[], modeloWeb: HomePreset) => void,
): Promise<void> {
  const aplicarDe = (user: User | null) => aplicar(layoutDoUsuario(user), modeloWebDoUsuario(user));
  try {
    aplicarDe(await donoNoAparelho());
  } catch (erro) {
    console.warn('[home-layout] layout do aparelho não foi lido', (erro as { name?: string })?.name ?? 'erro');
  }
  try {
    aplicarDe(await donoDaConta());
  } catch (erro) {
    console.warn('[home-layout] layout da conta não chegou, mantendo o da tela', (erro as { name?: string })?.name ?? 'erro');
  }
}

export async function salvarLayoutHome(config: HomeBlockConfig[]): Promise<void> {
  const { error } = await supabase.auth.updateUser({ data: { [CHAVE_METADATA]: config } });
  if (error) throw error;
}

export async function salvarModeloWeb(modelo: HomePreset): Promise<void> {
  const { error } = await supabase.auth.updateUser({ data: { [CHAVE_WEB]: modelo } });
  if (error) throw error;
}
