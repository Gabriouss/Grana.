import { useEffect, useMemo, useRef, useState } from 'react';
import { guardarTela, lerTela } from './cache-de-tela';
import { lancamentosDaCarteira } from './creditoFaturas';
import { mesmoValor } from './mesmo-valor';
import { privacidadeConhecida } from './privacy-context';
import { calcularSafeToSpend, type SafeToSpend } from './projections';
import { sobraLancadaNoMes, sobraParaOLivre, type EstadoSobra } from './sobra-do-mes';
import type { CreditCard, Goal, Transaction } from './types';

/**
 * Retrato do Livre para gastar (22/12/2026). Enquanto uma recarga acontece, o
 * card mostra o último conjunto COMPLETO de lançamentos, cofrinhos e sobra, em
 * vez de apagar. Na abertura do app o retrato vem do aparelho.
 *
 * Guarda as FONTES, não o resultado: trocar de carteira ou virar o dia refaz a
 * conta com elas, pelas mesmas funções da Início. Nunca junta lista nova com
 * cofrinho antigo: o retrato só é trocado inteiro, quando a rodada fecha.
 */
export type RetratoDoLivre = {
  dono: string; mes: string; principalId: string | null;
  transactions: Transaction[]; creditCards: CreditCard[]; goals: Goal[]; sobraDoMes: EstadoSobra | null;
};

const CHAVE_DO_DISCO = 'livre-retrato';

/** Nulo quando alguma linha é de outra conta (ou dos dados de exemplo): troca de conta em curso. */
export function tirarRetrato(fontes: RetratoDoLivre): RetratoDoLivre | null {
  const alheia = (x: { user_id: string }) => x.user_id !== fontes.dono && x.user_id !== 'local'; // 'local': pendente da fila
  if (fontes.transactions.some(alheia) || fontes.goals.some(alheia)) return null;
  // O Livre é só do mês vigente (regra 20); o histórico não precisa ir junto.
  return { ...fontes, transactions: fontes.transactions.filter((t) => String(t.occurred_on).startsWith(`${fontes.mes}-`)) };
}

/** A mesma conta do `safeToSpend` da Início (paridade em `__tests__/retrato-livre.cjs`). */
export function livreDoRetrato(r: RetratoDoLivre | null, dono: string | undefined, carteiraId: string, hoje: string): SafeToSpend | null {
  const mes = hoje.slice(0, 7);
  if (!r || !dono || r.dono !== dono || r.mes !== mes) return null;
  const lista = lancamentosDaCarteira(r.transactions, r.creditCards, carteiraId, r.principalId);
  const cofrinhos = carteiraId === 'total' ? r.goals : r.goals.filter((g) => (g.wallet_id ?? r.principalId) === carteiraId);
  const livre = calcularSafeToSpend(lista, cofrinhos, new Date(`${hoje}T12:00:00`), {
    sobraConfirmada: sobraParaOLivre(r.sobraDoMes, dono, mes, carteiraId, r.principalId),
  });
  const lancada = sobraLancadaNoMes(r.sobraDoMes, lista, dono, mes);
  return lancada > 0 ? { ...livre, sobraConfirmada: Math.round((livre.sobraConfirmada + lancada) * 100) / 100 } : livre;
}

/**
 * O Livre a mostrar enquanto a rodada atual não fecha; nulo fora da espera e
 * quando não há retrato. Falha de verdade joga o retrato fora: o card avisa, e a
 * nova tentativa mostra o esqueleto, não um número que já não se confirma.
 */
export function useRetratoDoLivre({ dono, hoje, carteiraId, carteiraConhecida, carregando, semFonte, principalId, transactions, creditCards, goals, sobraDoMes }: {
  /** Ausente nos dados de exemplo e sem sessão. */
  dono: string | undefined;
  hoje: string; carteiraId: string;
  /** A carteira escolhida já foi lida do aparelho: antes disso, "Total" é só o valor inicial. */
  carteiraConhecida: boolean;
  carregando: boolean; semFonte: boolean;
} & Omit<RetratoDoLivre, 'dono' | 'mes'>): SafeToSpend | null {
  /* Numa referência: tirar o retrato não desenha a Início de novo. */
  const retrato = useRef<RetratoDoLivre | null>(null);
  const [, redesenhar] = useState(0);
  /* Dono cuja rodada já fechou nesta montagem: o disco não vale mais para ele. */
  const fechado = useRef<string | null>(null);

  useEffect(() => {
    if (!dono) return;
    let vivo = true;
    /* O número só aparece depois de saber se os valores estão ocultos. */
    void Promise.all([lerTela<RetratoDoLivre>(CHAVE_DO_DISCO), privacidadeConhecida]).then(([guardado]) => {
      if (!vivo || fechado.current === dono || guardado?.dados.dono !== dono) return;
      retrato.current = guardado.dados;
      redesenhar((n) => n + 1);
    });
    return () => { vivo = false; };
  }, [dono]);

  useEffect(() => {
    if (!dono || carregando) return;
    fechado.current = dono;
    const novo = semFonte ? null : tirarRetrato({ dono, mes: hoje.slice(0, 7), principalId, transactions, creditCards, goals, sobraDoMes });
    if (mesmoValor(retrato.current, novo)) return;
    retrato.current = novo;
    if (novo) void guardarTela(CHAVE_DO_DISCO, novo, dono);
  }, [dono, hoje, carregando, semFonte, principalId, transactions, creditCards, goals, sobraDoMes]);

  const atual = retrato.current;
  return useMemo(
    () => (carregando && carteiraConhecida ? livreDoRetrato(atual, dono, carteiraId, hoje) : null),
    [carregando, carteiraConhecida, atual, dono, carteiraId, hoje],
  );
}
