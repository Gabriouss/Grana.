/**
 * Textos de recibo do lançamento por voz: UM catálogo para o botão do app e
 * para o widget (regra 13). A mesma fala, com o mesmo desfecho, mostra o mesmo
 * título e o mesmo corpo nas duas entradas. Só muda a instrução de ação da
 * superfície: a notificação acrescenta "Toque para revisar." porque é tocando
 * nela que se abre a revisão (`ACAO_DA_NOTIFICACAO`).
 *
 * Até 26/09/2026 cada entrada escrevia o próprio texto, e o mesmo desfecho
 * aparecia de dois jeitos (achado V1 do Watchtower): a revisão no app dizia
 * "Confira os dados..." e no widget "Ouvi: ... Toque para revisar e salvar.";
 * o sucesso no widget ganhava "· salvo no Grana."; os dois recibos sem rede
 * tinham títulos e corpos diferentes.
 *
 * Dois textos daqui também são mostrados pelo Kotlin do widget, antes de
 * existir JavaScript (`naoOuvi` e `falaGuardada`). Eles são repetidos em
 * `modules/grana-voice-widget/android/src/main/res/values/strings.xml`, e
 * `__tests__/voz-recibos-paridade.cjs` falha se as duas cópias divergirem.
 *
 * As falhas de transcrição continuam em `mensagemDeErroVoz` (lib/voz.ts), que
 * já era compartilhada.
 */
export type ReciboVoz = { titulo: string; texto: string };

export const RECIBOS_VOZ = {
  /** Lançamento gravado. `resumo` é a linha do que foi salvo (ex.: "Alimentação · hoje"). */
  sucesso: (titulo: string, resumo: string): ReciboVoz => ({ titulo, texto: `${resumo}. Salvo no Grana.` }),

  /** Nada foi salvo: falta uma escolha da pessoa. `titulo` diz qual (ex.: "Qual cartão?"). */
  revisao: (titulo: string, transcricao: string): ReciboVoz => {
    /* O reconhecedor devolve a frase com ponto final ("Mercado R$ 120 no
       débito."), e o recibo saía com `."` seguido de outro ponto (achado B3
       do Harbor, 26/09/2026). A pontuação final sai antes das aspas. */
    const ouvido = transcricao.trim().replace(/[\s.!?…,;:]+$/u, '');
    return {
      titulo,
      texto: ouvido ? `Ouvi: "${ouvido}". Confira os dados antes de salvar.` : 'Confira os dados antes de salvar.',
    };
  },

  /** Gravado na fila do aparelho: faltou rede na hora de salvar. */
  salvoLocal: {
    titulo: 'Lançamento salvo no aparelho',
    texto: 'Será sincronizado com sua conta quando houver conexão.',
  } as ReciboVoz,

  /** O áudio ficou guardado: faltou rede para transcrever. */
  pendenteOffline: {
    titulo: 'Áudio guardado no aparelho',
    texto: 'O reconhecimento será retomado quando houver conexão.',
  } as ReciboVoz,

  /** Gravação curta demais para ser fala (toque duplo, arquivo vazio). Nada foi enviado. */
  naoOuvi: {
    titulo: 'Não ouvi nada',
    texto: 'Nada foi lançado. Toque no microfone e fale o gasto.',
  } as ReciboVoz,

  /** O widget gravou, mas não conseguiu entregar o áudio ao app. A fala ficou guardada. */
  /** Fala GUARDADA que o reconhecimento não entendeu. Não é apagada: fica à
      espera de a pessoa revisar, tentar de novo ou descartar (26/09/2026). */
  falaGuardadaSemEntender: (transcricao: string): ReciboVoz => {
    const ouvido = transcricao.trim().replace(/[\s.!?…,;:]+$/u, '');
    return {
      titulo: 'Não entendi a fala guardada',
      texto: ouvido
        ? `Ouvi: "${ouvido}". Nada foi lançado, e a fala continua guardada até você decidir.`
        : 'Nada foi lançado, e a fala continua guardada até você decidir.',
    };
  },

  falaGuardada: {
    titulo: 'Fala guardada no aparelho',
    texto: 'Não deu para processar agora. A fala será retomada quando houver conexão.',
  } as ReciboVoz,

  noSino: (titulo: string, transcricao: string): ReciboVoz => {
    const ouvido = transcricao.trim().replace(/[\s.!?…,;:]+$/u, '');
    return { titulo, texto: [ouvido ? 'Ouvi: "' + ouvido + '".' : '', 'Confira este lançamento no sino do Grana.'].filter(Boolean).join(' ') };
  },
  caixaIndisponivel: {
    titulo: 'Não consegui enviar a fala ao sino',
    texto: 'Abra o Grana. para conferir a fila de voz.',
  } as ReciboVoz,
  caixaIndisponivelSemCopia: {
    titulo: 'Não consegui enviar a fala ao sino',
    texto: 'A gravação não ficou guardada. Toque no microfone para gravar novamente.',
  } as ReciboVoz,
  prazoDaTarefa: (guardada: boolean): ReciboVoz => ({
    titulo: 'O processamento da fala demorou demais',
    texto: guardada
      ? 'A gravação ficou guardada. Abra a fila de voz no Grana.'
      : 'Confira seus lançamentos antes de gravar novamente.',
  }),
  repetir: (titulo: string, transcricao: string): ReciboVoz => {
    const ouvido = transcricao.trim().replace(/[\s.!?…,;:]+$/u, '');
    return { titulo, texto: `${ouvido ? `Ouvi: "${ouvido}". ` : ''}Nada foi lançado. Toque no microfone e fale o lançamento completo.` };
  },
  capturaInterrompida: {
    titulo: 'O microfone foi interrompido',
    texto: 'Nada foi lançado. Toque no microfone e repita a fala.',
  } as ReciboVoz,
  problemaServico: (mensagem: string): ReciboVoz => ({
    titulo: 'Lançamento aguardando o serviço',
    texto: `${mensagem} Não repita este lançamento.`,
  }),
};

/** O recibo da fala guardada que o reconhecimento não entendeu, com a
    transcrição só quando ela diz algo. Ponto ÚNICO para o widget (ao guardar) e
    para o "Revisar" (ao republicar), no app e no widget (regra 13). Só some a
    transcrição sem letra nem número (o "." de ruído guardado antes do filtro
    de 07fb951, V09): "roupa" ou "manicure", sem valor mas com sentido, seguem
    aparecendo para a pessoa completar. Frase sem relação com dinheiro já é
    barrada na origem, em `processar` (`transcricaoForaDeContexto`). */
export function reciboDaFalaGuardada(transcricao: string): ReciboVoz & { transcricao?: string } {
  const util = /[\p{L}\p{N}]/u.test(transcricao) ? transcricao : '';
  return { ...RECIBOS_VOZ.falaGuardadaSemEntender(util), ...(util ? { transcricao: util } : null) };
}

/** A instrução que só a notificação tem, porque é nela que se toca. */
export const ACAO_DA_NOTIFICACAO = { revisao: 'Toque para revisar.' };
