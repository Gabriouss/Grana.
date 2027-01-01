import { limparEnderecoDaMedicao } from './meta-pixel';

/* Efeito de importação, chamado por index.js. No Android e no iOS, e ao gerar o HTML, não há documento. */
if (typeof window !== 'undefined' && typeof document !== 'undefined' && window.location) {
  limparEnderecoDaMedicao(window, document);
}
