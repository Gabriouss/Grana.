import { memo } from 'react';
import { Platform, type StyleProp, type ViewStyle } from 'react-native';
import Svg, { Path } from 'react-native-svg';
import { theme } from '@/lib/theme';

export interface DefinicaoIconeGrana {
  readonly rotulo: string;
  readonly d: string;
  readonly espessura?: number;
}

/** Biblioteca vetorial oficial do Design System 2.2.1 (61 ícones em grade 24x24). */
export const ICONES_GRANA = {
  inicio: { rotulo: "Início", d: "M3 10 10.6 3.6Q12 2.5 13.4 3.6L21 10V19Q21 21 19 21H15V15Q15 14 14 14H10Q9 14 9 15V21H5Q3 21 3 19Z" },
  carteira: { rotulo: "Débito e Pix", d: "M20 9V8Q20 6 18 6H5Q3 6 3 8V18Q3 21 6 21H18Q20 21 20 19V17M4 6 15 3Q17 2.5 17 5V6M21 11H16A2.5 2.5 0 0 0 16 16H21ZM16.7 13.5h.1" },
  credito: { rotulo: "Crédito", d: "M3 7Q3 4 6 4H18Q21 4 21 7V17Q21 20 18 20H6Q3 20 3 17ZM3 9H21M7 15H10M16 15h1" },
  boleto: { rotulo: "Boletos", d: "M5 21V4Q5 3 6 3H18Q19 3 19 4V21L15.5 18 12 21 8.5 18ZM8 7H16M8 11V14M11 11V14M15 11V14" },
  grafico: { rotulo: "Gráficos", d: "M3 4V18Q3 21 6 21H21M8 16V11M13 16V5M18 16V8" },
  trofeu: { rotulo: "Desafios", d: "M7 3H17V10A5 5 0 0 1 7 10ZM7 5H3V7Q3 11 7 11M17 5H21V7Q21 11 17 11M12 15V19M8 21Q12 18 16 21" },
  perfil: { rotulo: "Perfil", d: "M16 7A4 4 0 1 1 8 7 4 4 0 1 1 16 7ZM4 21C4 12 20 12 20 21" },
  chat: { rotulo: "Granabô", d: "M4 20 5 16A9 8 0 1 1 9 19ZM9 10v2M15 10v2" },
  entrada: { rotulo: "Entrada", d: "M12 3V15M7 10 12 15 17 10M3 15V18Q3 21 6 21H18Q21 21 21 18V15" },
  saida: { rotulo: "Saída", d: "M12 15V3M7 8 12 3 17 8M3 15V18Q3 21 6 21H18Q21 21 21 18V15" },
  pix: { rotulo: "Pix", d: "M3 10 10 3Q12 1 14 3L21 10Q23 12 21 14L14 21Q12 23 10 21L3 14Q1 12 3 10ZM4 9H8L14 15H20M4 15H8L14 9H20" },
  cofre: { rotulo: "Cofrinho", d: "M6 7Q10 3 16 6L20 4 19 9 21 11H22V15H19L17 17V20H14L13 18H9L8 20H5V16Q1 12 6 7ZM9 8H12M16.5 11h.1M3.7 11Q1 11 2 8" },
  recibo: { rotulo: "Comprovante", d: "M8 5H6Q4 5 4 7V19Q4 21 6 21H18Q20 21 20 19V7Q20 5 18 5H16M8 3H16V7H8ZM8 11H16M8 15H13" },
  transferir: { rotulo: "Transferência", d: "M3 8H20L15 3M21 16H4L9 21" },
  banco: { rotulo: "Banco", d: "M2 8 12 3 22 8ZM5 11V17M12 11V17M19 11V17M3 21H21" },
  dinheiro: { rotulo: "Dinheiro", d: "M2 6H22V18H2ZM15 12A3 3 0 1 1 9 12 3 3 0 1 1 15 12ZM5 10V14M19 10V14" },
  mercado: { rotulo: "Mercado", d: "M2 4H5L8 16H18L21 8H6M11 8V5M16 8V4M10 20h.3M17 20h.3" },
  casa: { rotulo: "Moradia", d: "M4 21H20M6 21V4Q6 3 7 3H17Q18 3 18 4V21M10 7h.3M14 7h.3M10 11h.3M14 11h.3M10 21V16H14V21" },
  energia: { rotulo: "Energia", d: "M14 2 4 14H11L10 22 20 10H13Z" },
  cafe: { rotulo: "Alimentação", d: "M3 9H17V13A7 7 0 0 1 3 13ZM17 10H19A3 3 0 0 1 16 16M7 3V5M12 3V5" },
  lazer: { rotulo: "Lazer", d: "M3 6H21V10A2 2 0 0 0 21 14V18H3V14A2 2 0 0 0 3 10ZM15 6V8M15 11V13M15 16V18" },
  viagem: { rotulo: "Viagem", d: "M4 7H20Q22 7 22 9V17Q22 19 20 19H4Q2 19 2 17V9Q2 7 4 7ZM9 7V4H15V7M7 7V19M17 7V19" },
  saude: { rotulo: "Saúde", d: "M12 21C-6 9 6 -2 12 7 18 -2 30 9 12 21ZM9 12H15M12 9V15" },
  transporte: { rotulo: "Transporte", d: "M3 12 6 5H18L21 12V19H3ZM3 12H21M7 15h1M16 15h1M5 19V21M19 19V21" },
  meta: { rotulo: "Meta", d: "M20.5 10A9 9 0 1 1 14 3.3M16.5 12A4.5 4.5 0 1 1 12 7.5M12 12 21 3M17 3V7H21" },
  rosca: { rotulo: "Categorias", d: "M10 3A9 9 0 1 0 21 14H14A3 3 0 1 1 10 10ZM14 3V10H21Q20 4 14 3Z" },
  saldo: { rotulo: "Evolução", d: "M3 18 9 11 13 14 21 5M15 5H21V11" },
  limite: { rotulo: "Limite", d: "M3 18A10 10 0 1 1 21 18M12 15 17 9M6 14H7M12 8V7" },
  calendario: { rotulo: "Calendário", d: "M5 5H19Q21 5 21 7V19Q21 21 19 21H5Q3 21 3 19V7Q3 5 5 5ZM7 3V7M17 3V7M3 10H21M8 14h1M13 14h1M8 17h1" },
  relogio: { rotulo: "Vencimento", d: "M21 12A9 9 0 1 1 3 12 9 9 0 1 1 21 12ZM12 7V12L16 14" },
  repetir: { rotulo: "Recorrência", d: "M4 10Q4 6 9 6H20L17 3M20 6 17 9M20 14Q20 18 15 18H4L7 21M4 18 7 15" },
  aviso: { rotulo: "Notificações", d: "M5 14V10A7 7 0 0 1 19 10V14L21 17H3ZM10 20Q12 22 14 20" },
  voz: { rotulo: "Voz", d: "M9 6A3 3 0 0 1 15 6V11A3 3 0 0 1 9 11ZM5 11A7 7 0 0 0 19 11M12 18V21M9 21H15" },
  audio: { rotulo: "Áudio", d: "M3 10V14M7.5 6V18M12 3V21M16.5 8V16M21 10V14" },
  camera: { rotulo: "Câmera", d: "M3 7H7L9 4H15L17 7H21V20H3ZM16 13A4 4 0 1 1 8 13 4 4 0 1 1 16 13Z" },
  buscar: { rotulo: "Buscar", d: "M17 10A7 7 0 1 1 3 10 7 7 0 1 1 17 10ZM15 15 21 21" },
  filtros: { rotulo: "Filtros", d: "M3 7H7M11 7H21M3 17H13M17 17H21M11 7A2 2 0 1 1 7 7 2 2 0 1 1 11 7ZM17 17A2 2 0 1 1 13 17 2 2 0 1 1 17 17Z" },
  novo: { rotulo: "Adicionar", d: "M5 12H19M12 5V19" },
  fechar: { rotulo: "Fechar", d: "M6 6 18 18M6 18 18 6" },
  editar: { rotulo: "Editar", d: "M4 16 16 4Q18 2 20 4T20 8L8 20 3 21ZM14 6 18 10" },
  excluir: { rotulo: "Excluir", d: "M3 6H21M9 6V3H15V6M5 6 6 21H18L19 6M10 10V17M14 10V17" },
  copiar: { rotulo: "Copiar", d: "M8 8H21V21H8ZM4 16H3V3H16V4" },
  menu: { rotulo: "Menu", d: "M3 6H21M3 12H17M3 18H21" },
  voltar: { rotulo: "Voltar", d: "M15 5 8 12 15 19" },
  aproximacao: { rotulo: "Aproximação", d: "M7 8.5Q9.5 12 7 15.5M11 6Q14.5 12 11 18M15 3.5Q20 12 15 20.5" },
  avancar: { rotulo: "Avançar", d: "M9 5 16 12 9 19" },
  expandir: { rotulo: "Expandir", d: "M5 9 12 16 19 9" },
  abrir: { rotulo: "Abrir", d: "M5 19 19 5M7 5H19V17" },
  desfazer: { rotulo: "Desfazer", d: "M8 4 3 9 8 14M3 9H15A5 5 0 0 1 15 19H10" },
  ok: { rotulo: "Confirmar", d: "M4 12 9 17 20 6" },
  pago: { rotulo: "Pago", d: "M21 12A9 9 0 1 1 3 12 9 9 0 1 1 21 12ZM8 12 11 15 16 9" },
  erro: { rotulo: "Atenção", d: "M11 4Q12 2 13 4L22 19Q22 20 20 20H4Q2 20 2 19ZM12 9V13M12 16h.1" },
  ver: { rotulo: "Mostrar", d: "M2 12Q12 -3 22 12 12 27 2 12ZM15 12A3 3 0 1 1 9 12 3 3 0 1 1 15 12Z" },
  ocultar: { rotulo: "Ocultar", d: "M3 3 21 21M9 5Q16 3 22 12L19 16M5 8 2 12Q8 21 16 18M10 10Q8 16 14 14" },
  cadeado: { rotulo: "Privacidade", d: "M5 10H19V21H5ZM8 10V7A4 4 0 0 1 16 7V10M12 14V17" },
  enviar: { rotulo: "Enviar", d: "M3 4 22 12 3 20 6 12ZM6 12H21" },
  baixar: { rotulo: "Baixar", d: "M12 3V16M6 10 12 16 18 10M4 20H20" },
  pausa: { rotulo: "Pausa", d: "M8 5V19M16 5V19" },
  play: { rotulo: "Reproduzir", d: "M6 4 20 12 6 20Z" },
  outros: { rotulo: "Outros", d: "M5 12h.5M12 12h.5M19 12h.5", espessura: 3.2 },
  assinatura: { rotulo: "Assinatura", d: "M3 18 2 6 8 11 12 3 16 11 22 6 21 18ZM5 21H19" },
} as const satisfies Record<string, DefinicaoIconeGrana>;

export type NomeIconeGrana = keyof typeof ICONES_GRANA;

export const NOMES_ICONE_GRANA = Object.keys(ICONES_GRANA) as NomeIconeGrana[];

export const CAMINHOS_ICONE_GRANA: Readonly<Record<NomeIconeGrana, string>> = Object.fromEntries(
  NOMES_ICONE_GRANA.map((k) => [k, ICONES_GRANA[k].d]),
) as Record<NomeIconeGrana, string>;

export interface IconeGranaProps {
  nome: NomeIconeGrana;
  tamanho?: number;
  cor?: string;
  espessura?: number;
  /** Preenchimento translúcido do traço fechado (estado ativo da navegação). */
  preenchimento?: string;
  accessibilityLabel?: string;
  style?: StyleProp<ViewStyle>;
}

function IconeGranaBase({
  nome,
  tamanho = 20,
  cor = theme.ink,
  espessura,
  preenchimento = 'none',
  accessibilityLabel,
  style,
}: IconeGranaProps) {
  const item: DefinicaoIconeGrana = ICONES_GRANA[nome];
  const traco = espessura ?? item.espessura ?? 1.75;
  const decorativo = !accessibilityLabel;
  /* Na web o `react-native-svg` repassa as props ao `<svg>` do DOM, e as
     props nativas de acessibilidade viravam atributos desconhecidos (erro no
     console a cada ícone). Lá o equivalente é `aria-hidden` ou `role`+rótulo. */
  const acessibilidade =
    Platform.OS === 'web'
      ? decorativo
        ? { 'aria-hidden': true }
        : { role: 'img', 'aria-label': accessibilityLabel }
      : {
          accessible: !decorativo,
          accessibilityRole: decorativo ? undefined : ('image' as const),
          accessibilityLabel,
          accessibilityElementsHidden: decorativo,
          importantForAccessibility: decorativo ? ('no-hide-descendants' as const) : ('yes' as const),
        };
  return (
    <Svg
      width={tamanho}
      height={tamanho}
      viewBox="0 0 24 24"
      fill="none"
      style={style}
      {...(acessibilidade as object)}
    >
      <Path
        d={item.d}
        fill={preenchimento}
        stroke={cor}
        strokeWidth={traco}
        strokeLinecap="round"
        strokeLinejoin="round"
      />
    </Svg>
  );
}

const IconeGrana = memo(IconeGranaBase);
export default IconeGrana;
