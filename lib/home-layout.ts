import type { User } from '@supabase/supabase-js';
import { supabase } from './supabase';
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

// A mesma geometria desenha as miniaturas e a grade. No celular vale a ordem de leitura.
export const FAIXAS: Record<HomePreset, [HomeBlockKey, number][][]> = {
  essencial: [[['saldo', 6], ['categoria', 6]], [['atalhos', 12]], [['lancamentos', 12]]],
  metas: [
    [['saldo', 4], ['cofrinhos', 8]],
    [['orcamento', 4], ['categoria', 4], ['boletos', 4]],
  ],
  completo: [
    [['saldo', 4], ['cofrinhos', 8]],
    [['atalhos', 12]],
    [['fluxo', 8], ['categoria', 4]],
    [['orcamento', 4], ['credito', 4], ['boletos', 4]],
    [['timeline', 4], ['lancamentos', 8]],
  ],
};

const chaves = (modelo: HomePreset) => FAIXAS[modelo].flat().map(([key]) => key);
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
   aparelho/navegador), porque cada AsyncStorage é isolado por dispositivo. */
const CHAVE_METADATA = 'home_layout';

export function layoutPadrao(): HomeBlockConfig[] {
  return layoutDoPreset('completo');
}

export function layoutDoUsuario(user: Pick<User, 'user_metadata'> | null | undefined): HomeBlockConfig[] {
  const salvo = user?.user_metadata?.[CHAVE_METADATA];
  return Array.isArray(salvo) ? layoutDoPreset(modeloDoLayout(salvo)) : layoutPadrao();
}

/**
 * O layout como está gravado no aparelho, sem falar com o servidor.
 *
 * A personalização mora em `user_metadata`, que o auth-js grava junto da
 * sessão no disco. Ler dali responde na hora, com ou sem rede e com o token
 * vencido, e é o que deixa a Início desenhar os blocos já na primeira pintura.
 */
export async function carregarLayoutHomeLocal(): Promise<HomeBlockConfig[]> {
  return layoutDoUsuario((await lerSessaoDoDisco())?.user);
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
export async function carregarLayoutHome(): Promise<HomeBlockConfig[]> {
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
  if (!user) user = (await lerSessaoDoDisco())?.user ?? null;
  return layoutDoUsuario(user);
}

/**
 * Aplica o layout em duas etapas: primeiro o do aparelho (imediato), depois o
 * do servidor quando chegar. Uma falha numa etapa deixa na tela o que já está
 * lá, com log — nunca esvazia a Início.
 */
export async function carregarLayoutHomeEmEtapas(aplicar: (layout: HomeBlockConfig[]) => void): Promise<void> {
  try {
    aplicar(await carregarLayoutHomeLocal());
  } catch (erro) {
    console.warn('[home-layout] layout do aparelho não foi lido', (erro as { name?: string })?.name ?? 'erro');
  }
  try {
    aplicar(await carregarLayoutHome());
  } catch (erro) {
    console.warn('[home-layout] layout da conta não chegou, mantendo o da tela', (erro as { name?: string })?.name ?? 'erro');
  }
}

export async function salvarLayoutHome(config: HomeBlockConfig[]): Promise<void> {
  const { error } = await supabase.auth.updateUser({ data: { [CHAVE_METADATA]: config } });
  if (error) throw error;
}
