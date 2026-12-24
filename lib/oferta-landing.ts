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

/** Preço à mostra na página. Desligado por decisão do Gabriel. */
export const MOSTRAR_PRECO: boolean = false;

/**
 * Dobra "Quer que a gente te avise?" e o link do topo. Só ligar com a função
 * `registrar-lead` no ar e conferida, junto com o texto novo da Política.
 */
export const AVISO_IPHONE: boolean = true;
/** Versão do texto que a pessoa viu. Precisa existir na lista da função. */
export const VERSAO_AVISO_IPHONE = 'iphone-2026-12-24';

/** Endereço do app na loja. Sem ele, nenhum botão da Play Store aparece. */
export const URL_PLAY_STORE: string | null = null;

export type PlanoWeb = 'mensal' | 'anual';
export const COMPRA_WEB: Record<PlanoWeb, string> = {
  mensal: 'https://pay.cakto.com.br/esgddv2_1096987',
  anual: 'https://pay.cakto.com.br/323b2rs',
};

/** Valores de cada plano. Para mostrar, ligar `MOSTRAR_PRECO` e preencher aqui: desligado, nem o código da página os carrega. */
export const VALORES: Record<PlanoWeb | 'semestral' | 'gratis', string> | null = null;
