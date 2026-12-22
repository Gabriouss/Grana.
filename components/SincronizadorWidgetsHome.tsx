import { useCallback, useEffect, useRef } from 'react';
import { AppState, Platform } from 'react-native';
import { useSession } from '@/lib/auth-context';
import { usePrivacy } from '@/lib/privacy-context';
import { useWidgetPrivacy } from '@/lib/widget-privacy-context';
import { observarDadosDosWidgets } from '@/lib/widgets-home-events';
import {
  definirPrivacidadeWidgets,
  limparSnapshotWidgets,
  sincronizarWidgetsHome,
} from '@/lib/widgets-home-sync';
import { widgetDisponivel } from '@/modules/grana-voice-widget';

/** Mantém os RemoteViews atualizados sem renderizar nada dentro do app. */
export default function SincronizadorWidgetsHome() {
  const { session } = useSession();
  const { hidden } = usePrivacy();
  const { valoresVisiveis } = useWidgetPrivacy();
  /* Oculta se QUALQUER um dos dois disser pra ocultar: o modo privacidade
     geral do app, ou a pessoa nunca ter optado por mostrar valor no widget
     especificamente (nasce oculto — ver lib/widget-privacy-context.tsx). */
  const ocultarNoWidget = hidden || !valoresVisiveis;
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const userId = session?.user.id;
  /* Lida na hora de buscar: trocar a privacidade não religa os ouvintes. */
  const ocultar = useRef(ocultarNoWidget);
  useEffect(() => { ocultar.current = ocultarNoWidget; }, [ocultarNoWidget]);

  const sincronizar = useCallback(() => {
    if (!userId) return;
    void sincronizarWidgetsHome(userId, ocultar.current);
  }, [userId]);

  const agendar = useCallback(() => {
    if (timer.current) clearTimeout(timer.current);
    timer.current = setTimeout(sincronizar, 450);
  }, [sincronizar]);

  useEffect(() => {
    if (Platform.OS !== 'android' || !widgetDisponivel) return;
    if (!userId) {
      limparSnapshotWidgets();
      return;
    }

    sincronizar();
    const pararDeObservar = observarDadosDosWidgets(agendar);
    const appState = AppState.addEventListener('change', (estado) => {
      if (estado === 'active') sincronizar();
    });
    return () => {
      pararDeObservar();
      appState.remove();
      if (timer.current) clearTimeout(timer.current);
    };
  }, [agendar, sincronizar, userId]);

  /* Privacidade (22/12/2026): o aviso ao widget sai logo depois do desenho, para
     não disputar o quadro do toque no olho. Ocultar basta avisar: a preferência
     nativa manda no que o widget mostra. Só mostrar pede dado novo, e com a
     mesma espera dos outros eventos, porque a pessoa pode alternar rápido. */
  const anterior = useRef(ocultarNoWidget);
  useEffect(() => {
    if (Platform.OS !== 'android' || !widgetDisponivel) return;
    setTimeout(() => definirPrivacidadeWidgets(ocultarNoWidget), 0);
    if (anterior.current && !ocultarNoWidget) agendar();
    anterior.current = ocultarNoWidget;
  }, [agendar, ocultarNoWidget]);

  return null;
}
