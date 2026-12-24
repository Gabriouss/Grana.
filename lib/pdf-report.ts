/**
 * Relatório Executivo em PDF — Épico 4 do PLANO_DE_EVOLUCAO.md.
 *
 * O PDF é gerado a partir de um HTML renderizado pela engine nativa do
 * expo-print (WebKit no iOS, Chromium no Android). Duas consequências
 * moldaram o template abaixo:
 *
 *  - Nada de recursos externos. Sem fonte web, sem imagem remota, sem CSS de
 *    CDN: a renderização acontece offline e um recurso que não carrega vira
 *    um buraco no relatório. As "barras" de categoria são divs com largura
 *    percentual, não um gráfico — assim não há dependência nenhuma.
 *  - Cores impressas em papel branco. A paleta do app é escura, e reproduzi-la
 *    no PDF gastaria tinta e ficaria ilegível impresso. O relatório usa fundo
 *    claro com os tons de acento do Grana. como destaque.
 */

import { Platform } from 'react-native';
import * as Print from 'expo-print';
import * as Sharing from 'expo-sharing';
import { Directory, File, Paths } from 'expo-file-system';
import { formatMoney, MONTH_NAMES } from './format';
import type { Bill, Transaction } from './types';
import type { MonthlyWrapped } from './monthly-wrapped';

import { montarHtml, type DadosRelatorio } from './pdf-report-html';
export type { DadosRelatorio } from './pdf-report-html';

export type OrigemRelatorioPdf = { dono: string | null; demo: boolean; sinal: AbortSignal };

/* `printToFileAsync` não cancela: a impressão abandonada segue no nativo. Uma
   nova espera ela terminar, para não empilhar documentos em memória, mas só até
   o prazo: estourou, o relatório falha com erro visível em vez de ficar parado. */
let impressaoNativa: Promise<void> | null = null;
export const PRAZO_FILA_IMPRESSAO_MS = 60_000;

async function esperarImpressaoAnterior(): Promise<void> {
  if (!impressaoNativa) return;
  let cortar: ReturnType<typeof setTimeout> | undefined;
  const estouro = new Promise<never>((_, recusar) => {
    cortar = setTimeout(() => recusar(new Error('O relatório anterior ainda está sendo gerado. Tente de novo em instantes.')), PRAZO_FILA_IMPRESSAO_MS);
  });
  try {
    while (impressaoNativa) await Promise.race([impressaoNativa, estouro]);
  } finally {
    clearTimeout(cortar);
  }
}

export class RelatorioPdfBloqueado extends Error {
  constructor() {
    super('O navegador bloqueou a janela do relatório. Permita pop-ups para este site e tente de novo.');
    this.name = 'RelatorioPdfBloqueado';
  }
}

export class RelatorioPdfCancelado extends Error {
  constructor() {
    super('A conta ou a tela mudou durante a exportação.');
    this.name = 'RelatorioPdfCancelado';
  }
}

export function conferirOrigemRelatorio(origem: OrigemRelatorioPdf, transactions: readonly Transaction[], bills: readonly Bill[] = []): void {
  if (!origem || origem.sinal.aborted || (!origem.demo && (!origem.dono ||
    transactions.some(t => t.user_id !== origem.dono) || bills.some(b => b.user_id !== origem.dono)))) {
    throw new RelatorioPdfCancelado();
  }
}

function cabecalhoDaFonte(): { base: string; faces: string } {
  if (Platform.OS !== 'web' || typeof document === 'undefined') return { base: '', faces: '' };
  const regras = document.getElementById('expo-generated-fonts')?.textContent ?? '';
  const faces = regras.match(/@font-face\s*\{[^}]*NeueMachina[^}]*\}/g);
  if (!faces?.length) return { base: '', faces: '' };
  return { base: `<base href="${globalThis.location?.origin ?? ''}/" />`, faces: faces.join('\n') };
}

/* Teto da espera: numa rede ruim a fonte pode não chegar. O texto já está todo
   na página (o `document.write` é síncrono), então vale imprimir com a fonte
   reserva em vez de deixar a pessoa sem relatório. */
const LIMITE_DA_ESPERA_MS = 8000;

/* Consulta o estado em vez de ouvir `load`: depois do `document.close()` o
   navegador pode já ter dado a página por pronta, e o evento não volta. As
   fontes são pedidas aqui porque `fonts.ready` sozinho pode responder antes de
   o navegador começar a baixá-las. */
async function esperarPaginaEFontes(janela: Window, sinal: AbortSignal): Promise<void> {
  const limite = Date.now() + LIMITE_DA_ESPERA_MS;
  const { fonts } = janela.document;
  let fontesProntas = !fonts;
  if (fonts) {
    const pedidos: Promise<unknown>[] = [];
    fonts.forEach((fonte) => pedidos.push(fonte.load()));
    void Promise.allSettled(pedidos).then(() => fonts.ready).then(() => { fontesProntas = true; });
  }
  while (!sinal.aborted && !janela.closed && Date.now() < limite
    && (janela.document.readyState !== 'complete' || !fontesProntas)) {
    await new Promise<void>((resolve) => setTimeout(resolve, 50));
  }
}

/**
 * Abre a janela do relatório na web. Quem chama do toque chama ANTES de
 * qualquer espera: depois de uma rede lenta o navegador não reconhece mais o
 * toque e bloqueia a janela, e o Safari é o mais rígido nisso.
 */
export function abrirJanelaDoRelatorio(): Window | null {
  if (Platform.OS !== 'web') return null;
  /* Sem `noopener` aqui: com ele o navegador abre a janela mas devolve `null`,
     e o relatório caía sempre no aviso de pop-up bloqueado. O isolamento vem
     de `opener = null`, antes de qualquer conteúdo entrar na janela. */
  const janela = globalThis.window?.open('', '_blank', 'width=900,height=1200');
  if (!janela) throw new RelatorioPdfBloqueado();
  janela.opener = null;
  const { base, faces } = cabecalhoDaFonte();
  janela.document.open();
  janela.document.write(`<!doctype html><html lang="pt-BR"><head><meta charset="utf-8">${base}<title>Relatório Grana.</title><style>${faces} body{margin:0;min-height:100vh;display:grid;place-items:center;font:300 18px NeueMachina-Light,sans-serif;color:#333;background:#fff}</style></head><body><p role="status">Preparando seu relatório…</p></body></html>`);
  janela.document.close();
  return janela;
}

export async function gerarRelatorioPdf(dados: DadosRelatorio, origem: OrigemRelatorioPdf, janelaAberta?: Window | null): Promise<{ uri: string; compartilhado: boolean }> {
  const conferir = () => conferirOrigemRelatorio(origem, dados.transactions, dados.bills);
  conferir();
  const html = montarHtml(dados, cabecalhoDaFonte());
  conferir();

  /* Web tem caminho próprio porque o shim de web do expo-print IGNORA o HTML:
     `printToFileAsync()` lá é literalmente `window.print()` (ver
     node_modules/expo-print/build/ExponentPrint.web.js). O efeito era que, no
     navegador, o botão "Exportar relatório" imprimia a TELA — com barra
     lateral, navegação e os valores mascarados do modo privacidade — em vez
     do relatório montado acima, e ainda devolvia `uri: undefined`, que o
     chamador exibia num alerta como "o arquivo ficou em: undefined".

     A saída é uma janela nova com o HTML do relatório e o print dela. Janela,
     e não iframe: a CSP do vercel.json não declara `frame-src`, então cai no
     `default-src 'self'` e um iframe `srcdoc`/`blob:` seria bloqueado — uma
     janela aberta a partir do clique não passa por essa restrição. */
  if (Platform.OS === 'web') {
    const janela = janelaAberta ?? abrirJanelaDoRelatorio()!;
    // Fechada pela pessoa enquanto os dados chegavam: ela desistiu.
    if (janela.closed) return { uri: '', compartilhado: true };
    const cancelar = () => janela.close();
    origem.sinal.addEventListener('abort', cancelar, { once: true });
    try {
      conferir();
      janela.document.open();
      janela.document.write(html);
      janela.document.close();
    } catch (erro) {
      origem.sinal.removeEventListener('abort', cancelar);
      cancelar();
      throw erro;
    }
    /* Sem esperar, o Safari abre a caixa de impressão com a página ainda em
       branco. O botão não fica preso à espera: ela segue por conta própria, e o
       cancelamento por troca de conta continua valendo até a impressão. */
    void (async () => {
      try {
        await esperarPaginaEFontes(janela, origem.sinal);
        conferir();
        if (janela.closed) return;
        janela.focus();
        conferir();
        janela.print();
      } catch {
        cancelar();
        console.warn('[pdf-report] impressão cancelada.');
      } finally {
        origem.sinal.removeEventListener('abort', cancelar);
      }
    })();
    return { uri: '', compartilhado: true };
  }

  let arquivo: File | undefined;
  let uriGerada: string | undefined;
  const limparArquivoProprio = () => {
    if (!uriGerada) return;
    try {
      (arquivo ?? new File(uriGerada)).delete();
    } catch {
      console.warn('[pdf-report] falha ao remover arquivo da exportação interrompida.');
    }
  };
  try {
    conferir();
    await esperarImpressaoAnterior();
    conferir(); // a tela pode ter saído durante a espera
    const impressao = Print.printToFileAsync({ html, base64: false });
    const soltar = () => { if (impressaoNativa === marca) impressaoNativa = null; };
    const marca: Promise<void> = impressao.then(soltar, soltar);
    impressaoNativa = marca;
    const impresso = await impressao;
    uriGerada = impresso.uri;
    arquivo = new File(impresso.uri);
    conferir();
    /* O UUID fica na pasta, não no nome enviado. Cada geração tem sua própria
       pasta para não substituir um PDF que ainda está sendo compartilhado. Se o
       arquivo não puder ser movido, o PDF com nome feio ainda é melhor que
       nenhum PDF: segue com o original, e a falha fica no log. */
    let uri = impresso.uri;
    try {
      const pasta = new Directory(Paths.cache, 'relatorios-grana', arquivo.name.replace(/\.pdf$/i, ''));
      pasta.create({ intermediates: true });
      await arquivo.move(new File(pasta, `Grana-relatorio-${dados.periodo ? `${dados.periodo.inicio}-a-${dados.periodo.fim}` : `${dados.ano}-${String(dados.mes + 1).padStart(2, '0')}`}.pdf`));
      uri = arquivo.uri;
    } catch {
      console.warn('[pdf-report] nome descritivo não aplicado, usando o arquivo original');
    }
    conferir();

    const disponivel = await Sharing.isAvailableAsync();
    conferir();
    if (!disponivel) {
      // O chamador ainda precisa entregar a URI; uma troca nesse intervalo também limpa.
      origem.sinal.addEventListener('abort', limparArquivoProprio, { once: true });
      return { uri, compartilhado: false };
    }

    await Sharing.shareAsync(uri, {
      mimeType: 'application/pdf',
      dialogTitle: dados.periodo ? `Relatório Grana. de ${dados.periodo.inicio} a ${dados.periodo.fim}` : `Relatório Grana. de ${MONTH_NAMES[dados.mes]} de ${dados.ano}`,
      UTI: 'com.adobe.pdf',
    });
    conferir();
    return { uri, compartilhado: true };
  } catch (erro) {
    // Nunca apague a pasta compartilhada nem arquivos de outra exportação.
    limparArquivoProprio();
    throw erro;
  }
}

