/**
 * Une as duas últimas palavras com espaço não separável, para a última linha
 * nunca ficar com uma palavra só (regra 29 do AGENTS.md).
 *
 * Serve para texto fixo da landing onde `text-wrap: balance` não resolve,
 * medido em 24/10/2026 (auditoria Leis de UI): título de três palavras cujas
 * duas linhas já têm a mesma largura ("Contas com / vencimento"), e parágrafo
 * com mais de 6 linhas, em que o Chromium não aplica `balance`. Não é para
 * colar em todo texto do app: lá a regra 29 manda reescrever a frase.
 */
export function semViuva(texto: string): string {
  /* Só une quando o par cabe em coluna estreita. Em 20/12/2026 o par longo
     ("limites definidos", "categorias diferentes.") virou um bloco que não
     quebra e, no cartão de conquista de 124 px, o navegador partiu a palavra
     no meio. Palavra cortada é pior que viúva: par acima do teto fica solto. */
  return texto.replace(/(\S+)\s+(\S+)\s*$/, (tudo, penultima: string, ultima: string) =>
    penultima.length + 1 + ultima.length <= PAR_MAXIMO ? `${penultima} ${ultima}` : tudo.trimEnd());
}

/** Teto, em caracteres, do par unido (cabe nos cartões de 2 por linha a 130%). */
export const PAR_MAXIMO = 14;
