/**
 * Chaves da landing nova (prévia aprovada pelo Gabriel em 24/12/2026).
 *
 * Tudo que muda de um dia para o outro (loja aberta, preço à mostra, dobra do
 * iPhone) mora aqui. A página só desenha o que está ligado: texto desligado não
 * vai nem escondido no HTML.
 */

/** `hoje`: assinatura pela web, loja "Em breve". `play`: depois que o app abrir na Play Store. */
export type FaseLanding = 'hoje' | 'play';
export const FASE: FaseLanding = 'hoje' as FaseLanding;

/**
 * Preço à mostra na página. Ligado por decisão do Gabriel em 25/12/2026
 * ("preço pode ficar"). Vale para a fase `hoje`; na `play`, ligar só com os
 * preços da loja decididos.
 */
export const MOSTRAR_PRECO: boolean = FASE === 'hoje';

/**
 * Opção grátis na dobra de planos, enquanto ela ainda não existe (só fase `hoje`).
 * `destaque`: cartão acima dos planos, como estava. `discreto`: uma linha depois
 * dos planos. `fora`: só na dúvida do fim da página. Fica `discreto`, decisão
 * definitiva do Gabriel em 25/12/2026.
 */
export type GratisHoje = 'destaque' | 'discreto' | 'fora';
export const GRATIS_HOJE: GratisHoje = 'discreto' as GratisHoje;

/**
 * Dobra "Quer que a gente te avise?" e o link do topo. Só ligar com a função
 * `registrar-lead` no ar e conferida, junto com o texto novo da Política.
 */
export const AVISO_IPHONE: boolean = true;
/** Versão do texto que a pessoa viu. Precisa existir na lista da função. */
export const VERSAO_AVISO_IPHONE = 'iphone-2026-12-24';

/** Endereço do app na loja. Sem ele, nenhum botão da Play Store aparece. */
export const URL_PLAY_STORE: string | null = null;

export type PlanoWeb = 'mensal' | 'semestral' | 'anual';
export const COMPRA_WEB: Record<PlanoWeb, string> = {
  mensal: 'https://pay.cakto.com.br/esgddv2_1096987',
  anual: 'https://pay.cakto.com.br/323b2rs',
  semestral: 'https://pay.cakto.com.br/okspr8o',
};

/**
 * Total que a pessoa paga, com a taxa de serviço, igual ao checkout (conferido em
 * 25/12/2026). Semestral e anual são o valor à vista: parcelado no cartão, entram
 * juros. Plano sem valor aqui aparece sem preço.
 */
export const VALORES: Partial<Record<PlanoWeb | 'gratis', number>> = { mensal: 9.9, semestral: 54.9, anual: 97.9 };
