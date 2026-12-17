/* Cores do cartão de crédito (DS 2.2.1, adendo da Onda 3, aprovado em
   14/12/2026).

   O cartão guarda UMA cor em `credit_cards.color` (coluna que já existe; a
   fase 2 com acabamento e bandeira não foi aprovada e não ganha coluna). Esta
   cor é a do banco ("Cor do banco", o padrão) ou um dos 8 tons de
   `paletaCartao`. Daqui saem as demais: o fundo escuro do corpo, o tom de
   destaque do traço e do fio de limite, e a borda.

   Compatibilidade com o APK antigo (Regra 9): a build antiga só lê `color`
   para a borda e a bolinha, então um tom da paleta aparece lá sem quebrar
   nada; e ela grava sempre a cor do banco ao editar, o que aqui volta a ser
   "Cor do banco". Uma cor desconhecida (dado antigo ou digitado por fora)
   nunca vira um tom inventado: cai para o banco. */
import { paletaCartao } from './theme';
import { BANKS, type BankInfo } from './types';

export type IdPaletaCartao = (typeof paletaCartao)[number]['id'];
/** O que a janela de personalização oferece: o banco ou um tom fixo. */
export type EscolhaCorCartao = 'banco' | IdPaletaCartao;

export type CoresDoCartao = {
  /** Traço ao lado do nome, fio de limite e bolinha. Nunca cor de texto. */
  destaque: string;
  /** Início do gradiente do corpo (termina no fundo do app). */
  escuro: string;
  /** Borda do vidro; mais clara nos bancos de cor quase preta. */
  borda: string;
  origem: 'banco' | 'paleta';
};

const FUNDO_APP = '#052229';
const BORDA_PADRAO = 'rgba(255, 255, 255, 0.14)';
const BORDA_CLARA = 'rgba(255, 255, 255, 0.24)';

/* Bancos cuja cor some sobre #052229: C6 (#242424) e BTG (#001e62) ganham um
   tom de destaque legível e borda mais clara. "Outro Banco" já é cinza
   neutro e fica como está. */
const DESTAQUE_LEGIVEL: Record<string, string> = {
  c6: '#9aa1a6',
  btg: '#5e83d6',
};

function normalizar(cor: string | null | undefined): string {
  return String(cor ?? '').trim().toLowerCase();
}

export function bancoDoCartao(bankId: string | null | undefined): BankInfo {
  return BANKS.find((b) => b.id === bankId) ?? BANKS.find((b) => b.id === 'outro')!;
}

/** Qual opção da janela corresponde a uma cor gravada. Cor desconhecida = banco. */
export function escolhaDaCor(cor: string | null | undefined): EscolhaCorCartao {
  const alvo = normalizar(cor);
  const tom = paletaCartao.find((t) => t.cor === alvo);
  return tom ? tom.id : 'banco';
}

/** Cor que vai para `credit_cards.color` ao salvar. "Cor do banco" acompanha o banco atual. */
export function corParaSalvar(escolha: EscolhaCorCartao, bankId: string): string {
  if (escolha !== 'banco') {
    const tom = paletaCartao.find((t) => t.id === escolha);
    if (tom) return tom.cor;
  }
  return bancoDoCartao(bankId).color;
}

/** Cores derivadas para desenhar o cartão. */
export function coresDoCartao(cor: string | null | undefined, bankId: string | null | undefined): CoresDoCartao {
  const tom = paletaCartao.find((t) => t.cor === normalizar(cor));
  if (tom) return { destaque: tom.cor, escuro: tom.escuro, borda: BORDA_PADRAO, origem: 'paleta' };
  const banco = bancoDoCartao(bankId);
  const legivel = DESTAQUE_LEGIVEL[banco.id];
  return {
    destaque: legivel ?? banco.color,
    escuro: banco.bgDark,
    borda: legivel ? BORDA_CLARA : BORDA_PADRAO,
    origem: 'banco',
  };
}

export const FUNDO_CARTAO_FIM = FUNDO_APP;
