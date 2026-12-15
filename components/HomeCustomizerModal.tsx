import { useEffect, useState } from 'react';
import { StyleSheet, Text, View } from 'react-native';
import Ionicons from '@expo/vector-icons/Ionicons';
import { FAIXAS, MODELOS, layoutDoPreset, modeloDoLayout, type HomeBlockConfig, type HomePreset } from '@/lib/home-layout';
import { semViuva } from '@/lib/sem-viuva';
import { fonts, lh, radius, spacing, theme, touchTarget, type, tracking } from '@/lib/theme';
import AppModal from './AppModal';
import AppPressable from './AppPressable';
import Sheet from './Sheet';

export function ModelosInicio({ escolha, selecionar, salvando }: {
  escolha: HomePreset;
  selecionar: (modelo: HomePreset) => void;
  salvando: boolean;
}) {
  return (
    <View style={styles.lista}>
      {MODELOS.map(({ key, label, desc }) => {
        const ativo = key === escolha;
        return (
          <AppPressable
            key={key}
            accessibilityRole="radio"
            accessibilityState={{ checked: ativo, disabled: salvando }}
            accessibilityLabel={label + '. ' + desc}
            disabled={salvando}
            onPress={() => selecionar(key)}
            style={({ hovered }) => [styles.opcao, hovered && styles.hover, ativo && styles.ativa]}
          >
            <View style={styles.miniatura} aria-hidden>
              {FAIXAS[key].map(linha => (
                <View key={linha[0][0]} style={styles.faixa}>
                  {linha.map(([bloco, peso]) => (
                    <View key={bloco} style={[styles.bloco, { flex: peso }, bloco === 'saldo' && styles.saldo]} />
                  ))}
                </View>
              ))}
            </View>
            <View style={styles.textos}>
              <View style={styles.nome}>
                <Text style={[styles.rotulo, ativo && styles.menta]}>{semViuva(label)}</Text>
                <Ionicons name={ativo ? 'checkmark-circle' : 'ellipse-outline'}
                  size={18} color={ativo ? theme.accent2 : theme.inkFaint} aria-hidden />
              </View>
              <Text style={styles.resumo}>{semViuva(desc)}</Text>
            </View>
          </AppPressable>
        );
      })}
    </View>
  );
}

export default function HomeCustomizerModal({ visible, config, onChange, onClose }: {
  visible: boolean;
  config: HomeBlockConfig[];
  onChange: (novo: HomeBlockConfig[]) => Promise<void>;
  onClose: () => void;
}) {
  const atual = modeloDoLayout(config);
  const [escolha, selecionar] = useState(atual);
  const [salvando, setSalvando] = useState(false);
  const [falhou, setFalhou] = useState(false);
  useEffect(() => {
    if (!visible) {
      selecionar(atual);
      setFalhou(false);
    }
  }, [visible, atual]);

  async function salvar() {
    if (salvando) return;
    setSalvando(true);
    try {
      await onChange(layoutDoPreset(escolha));
      onClose();
    } catch {
      setFalhou(true);
    } finally {
      setSalvando(false);
    }
  }

  const fechar = () => { if (!salvando) onClose(); };
  return (
    <AppModal visible={visible} transparent onRequestClose={fechar}>
      <Sheet onClose={fechar} contentStyle={styles.painel}>
        <View style={styles.nome}>
          <Text style={styles.titulo}>{semViuva('Personalizar Início')}</Text>
          <AppPressable accessibilityLabel="Fechar" hitSlop={10} onPress={fechar} disabled={salvando}>
            <Ionicons name="close" size={22} color={theme.ink} />
          </AppPressable>
        </View>
        <Text style={styles.resumo}>{semViuva('Você pode trocar de modelo quando quiser.')}</Text>
        <ModelosInicio escolha={escolha} salvando={salvando} selecionar={key => {
          selecionar(key);
          setFalhou(false);
        }} />
        {falhou && <Text accessibilityRole="alert" style={styles.resumo}>
          {semViuva('Não foi possível salvar. Seu modelo anterior continua em uso.')}
        </Text>}
        <AppPressable disabled={salvando} onPress={salvar} style={({ hovered }) => [styles.botao, hovered && styles.botaoHover]}>
          <Text style={styles.acao}>{salvando ? 'Salvando…' : falhou ? 'Tentar novamente' : 'Usar este modelo'}</Text>
        </AppPressable>
      </Sheet>
    </AppModal>
  );
}

const styles = StyleSheet.create({
  painel: { gap: spacing.md },
  lista: { gap: spacing.sm },
  opcao: { flexDirection: 'row', alignItems: 'center', gap: spacing.md, padding: spacing.md,
    borderRadius: radius.lg, borderWidth: 1, borderColor: theme.rule },
  hover: { borderColor: theme.ruleStrong, backgroundColor: theme.hover },
  ativa: { borderColor: theme.accent2, backgroundColor: theme.hover },
  miniatura: { width: '22%', maxWidth: 84, aspectRatio: 1, padding: spacing.xs,
    backgroundColor: theme.paper, borderRadius: radius.sm, gap: 3 },
  faixa: { flex: 1, flexDirection: 'row', gap: 3 },
  bloco: { borderRadius: 2, backgroundColor: theme.ruleStrong },
  saldo: { backgroundColor: theme.accent2 },
  textos: { flex: 1, minWidth: 0, gap: spacing.xs },
  nome: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', gap: spacing.xs },
  titulo: { fontFamily: fonts.regular, fontSize: type.titulo, letterSpacing: tracking.titulo, color: theme.ink, flexShrink: 1 },
  rotulo: { fontFamily: fonts.regular, fontSize: type.apoio, letterSpacing: tracking.rotulo, color: theme.ink, flexShrink: 1 },
  menta: { color: theme.accent2 },
  resumo: { fontFamily: fonts.light, fontSize: type.legenda, letterSpacing: tracking.pequeno, lineHeight: lh(type.legenda, 'apoio'), color: theme.inkSoft },
  botao: { borderRadius: radius.lg, backgroundColor: theme.accent2, minHeight: touchTarget,
    justifyContent: 'center', alignItems: 'center' },
  botaoHover: { backgroundColor: theme.ink },
  acao: { fontFamily: fonts.regular, fontSize: type.apoio, letterSpacing: tracking.rotulo, color: theme.paper },
});
