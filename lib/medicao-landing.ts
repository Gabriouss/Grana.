import { CLARITY_PROJECT_ID_PADRAO, criarClarity, transporteClarityWeb } from './clarity';
import { consentimentoMarketingAtual } from './consentimento-marketing';
import { criarPixel, limparEnderecoDaMedicao, paginaPublicaLimpa, transportePixelWeb } from './meta-pixel';

/** Limpa antes de perguntar: as tags só ligam com o endereço e a origem já sem dado de fora da lista. */
export function paginaMedivel(): boolean {
  limparEnderecoDaMedicao(window, document);
  return paginaPublicaLimpa(window.location, document.referrer);
}

type Medicao = {
  /** A tela da landing montou e passou a cuidar de escolha, rota e prazo. */
  assumida: boolean;
  permitido: () => boolean;
  pixel: ReturnType<typeof criarPixel>;
  clarity: ReturnType<typeof criarClarity>;
};

function criarMedicao(): Medicao {
  const medicao: Medicao = {
    assumida: false,
    permitido: consentimentoMarketingAtual,
    pixel: criarPixel({ id: process.env.EXPO_PUBLIC_META_PIXEL_ID, liberado: process.env.EXPO_PUBLIC_META_PIXEL_ATIVO === 'true' },
      () => medicao.permitido(),
      paginaMedivel,
      // Consentimento lido quando o script fica pronto: quem aceita no painel conta a visita em que aceitou.
      transportePixelWeb(window, document, () => { if (medicao.permitido()) medicao.pixel.evento('PageView'); }),
      () => window.crypto.randomUUID()),
    clarity: criarClarity(
      process.env.EXPO_PUBLIC_CLARITY_PROJECT_ID || CLARITY_PROJECT_ID_PADRAO,
      () => medicao.permitido(),
      paginaMedivel,
      transporteClarityWeb(window, document)),
  };
  return medicao;
}

/** Uma medição por página aberta, guardada na janela: sair da landing e voltar não conta a visita de novo. */
export function medicaoDaLanding(): Medicao {
  const win = window as unknown as { granaMedicao?: Medicao };
  return win.granaMedicao ??= criarMedicao();
}
