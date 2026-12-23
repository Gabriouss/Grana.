import { Platform } from 'react-native';

/* Só a landing usa este arquivo. Ele repete o tema do app e troca apenas `type`
   pela escala que a página de vendas já tinha, para os tamanhos dela não mudarem
   quando a escala do app muda. Tela do app importa de `lib/theme`. */
export * from './theme';

export const type = Platform.select({
  ios: {
    micro: 11, legenda: 12, nota: 13, apoio: 15, corpo: 17,
    titulo: 20, destaque: 22, cabecalho: 24, marca: 28, valor: 32,
  },
  android: {
    micro: 12, legenda: 12, nota: 14, apoio: 14, corpo: 16,
    titulo: 20, destaque: 22, cabecalho: 24, marca: 28, valor: 32,
  },
  default: {
    micro: 12, legenda: 14, nota: 15, apoio: 16, corpo: 18,
    titulo: 20, destaque: 22, cabecalho: 24, marca: 28, valor: 32,
  },
})!;
