import { useRef, useState, type ReactNode } from 'react';
import { StyleSheet, Text, View, type StyleProp, type TextStyle, type ViewStyle } from 'react-native';
import { spacing } from '@/lib/theme';

/* Rótulo e valor (ou ação) na mesma linha. Se não cabem lado a lado, o valor
   desce inteiro, encostado à direita, e o rótulo fica inteiro em uma linha.
   Sozinho e ainda maior que a linha, o rótulo quebra entre palavras.

   Na web o flex-wrap resolve sozinho (base pelo texto). No Android o Yoga
   encolhe o rótulo em vez de descer o valor, então o rótulo avisa pelo
   onTextLayout quando quebrou e a linha empilha. Mudou a largura, reavalia.
   Ocupa a largura toda do pai: use como único filho da linha. */
type Props = {
  rotulo: string;
  rotuloStyle?: StyleProp<TextStyle>;
  style?: StyleProp<ViewStyle>;
  children: ReactNode;
};

export default function RotuloQueEmpilha({ rotulo, rotuloStyle, style, children }: Props) {
  const [empilhado, setEmpilhado] = useState(false);
  const largura = useRef(0);
  return (
    <View
      style={[styles.linha, style, empilhado && styles.linhaEmpilhada]}
      onLayout={(e) => {
        const w = Math.round(e.nativeEvent.layout.width);
        if (largura.current && Math.abs(w - largura.current) > 1) setEmpilhado(false);
        largura.current = w;
      }}
    >
      <Text
        key={empilhado ? 'empilhado' : 'na-linha'}
        style={[rotuloStyle, styles.rotulo, empilhado && styles.rotuloEmpilhado]}
        onTextLayout={(e) => {
          if (!empilhado && e.nativeEvent.lines.length > 1) setEmpilhado(true);
        }}
      >
        {rotulo}
      </Text>
      <View style={empilhado ? styles.valorEmpilhado : styles.valorNaLinha}>{children}</View>
    </View>
  );
}

const styles = StyleSheet.create({
  linha: { width: '100%', flexDirection: 'row', flexWrap: 'wrap', alignItems: 'center', rowGap: spacing.xs },
  linhaEmpilhada: { flexDirection: 'column', alignItems: 'stretch' },
  /* `flex: 0` anula um `flex: 1` vindo do estilo do rótulo: com ele o Yoga
     usa base 0 e o rótulo nunca empurra o valor para baixo. */
  rotulo: { flex: 0, flexGrow: 1, flexShrink: 1, flexBasis: 'auto' },
  rotuloEmpilhado: { flexGrow: 0 },
  valorNaLinha: { flexShrink: 0, marginLeft: 'auto' },
  valorEmpilhado: { width: '100%', flexDirection: 'row', justifyContent: 'flex-end' },
});
