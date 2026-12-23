import 'react-native-get-random-values';
import * as aesjs from 'aes-js';
import AsyncStorage from '@react-native-async-storage/async-storage';
import * as SecureStore from 'expo-secure-store';
import { createClient } from '@supabase/supabase-js';
import { criarClienteSessaoLocal } from './cliente-sessao-local';
import { AppState, Platform } from 'react-native';
import { comPrazo } from './fetch-com-prazo';
import { MODO_TESTE, RedeDesligadaNoTeste } from './modo-teste';
import { avisarAcessoNegado, respostaNegaAcesso } from './vigia-acesso';

// Namespace reservado para chaves que o SecureStore não aceita literalmente.
// As chaves legadas da sessão e do PKCE começam com "sb-" e seguem intactas.
const PREFIXO_CHAVE_SEGURA = 'grana-session-key-v1.';
function chaveNoSecureStore(chave: string): string {
  if (/^[\w.-]+$/.test(chave) && !chave.startsWith(PREFIXO_CHAVE_SEGURA)) return chave;
  let codificada = PREFIXO_CHAVE_SEGURA;
  // Quatro dígitos por unidade UTF-16 mantêm a codificação injetiva.
  for (let i = 0; i < chave.length; i++) {
    codificada += chave.charCodeAt(i).toString(16).padStart(4, '0');
  }
  return codificada;
}

/**
 * expo-secure-store não guarda valores acima de ~2048 bytes, e a sessão do
 * Supabase (access token + refresh token + metadados) costuma passar disso.
 * Este adapter é o padrão oficial da Supabase para Expo: gera uma chave
 * AES-256 por item, guarda só a CHAVE (pequena) no SecureStore, e o valor
 * criptografado (sem limite de tamanho) no AsyncStorage. Nada sensível fica
 * em texto plano em nenhum dos dois.
 */
class LargeSecureStore {
  /* Cópia do que já foi lido ou gravado neste processo (21/12/2026). O
     `auth-js` lê a sessão do armazenamento em TODA consulta ao banco, e cada
     leitura passava pelo SecureStore e pela decifragem AES em JavaScript:
     medido no Pixel_8, umas 37 leituras por troca de aba, de 15 a 50 ms cada,
     na mesma linha de execução que desenha a tela. A cópia só nasce de uma
     leitura ou de uma gravação que terminou, e toda escrita a invalida antes
     de começar; se a gravação falhar, a próxima leitura volta ao disco. O
     valor decifrado já vive na memória do app enquanto a sessão está em uso,
     então guardar a cópia aqui não expõe nada novo. */
  private memoria = new Map<string, string | null>();
  private versoes = new Map<string, number>();

  private async _encrypt(key: string, value: string) {
    const encryptionKey = crypto.getRandomValues(new Uint8Array(256 / 8));

    const cipher = new aesjs.ModeOfOperation.ctr(encryptionKey, new aesjs.Counter(1));
    const encryptedBytes = cipher.encrypt(aesjs.utils.utf8.toBytes(value));

    await SecureStore.setItemAsync(chaveNoSecureStore(key), aesjs.utils.hex.fromBytes(encryptionKey));

    return aesjs.utils.hex.fromBytes(encryptedBytes);
  }

  private async _decrypt(key: string, value: string) {
    const encryptionKeyHex = await SecureStore.getItemAsync(chaveNoSecureStore(key));
    if (!encryptionKeyHex) {
      return null;
    }

    const cipher = new aesjs.ModeOfOperation.ctr(aesjs.utils.hex.toBytes(encryptionKeyHex), new aesjs.Counter(1));
    const decryptedBytes = cipher.decrypt(aesjs.utils.hex.toBytes(value));

    return aesjs.utils.utf8.fromBytes(decryptedBytes);
  }

  async getItem(key: string) {
    if (this.memoria.has(key)) return this.memoria.get(key) ?? null;
    const versao = this.versoes.get(key) ?? 0;
    const encrypted = await AsyncStorage.getItem(key);
    const valor = encrypted ? await this._decrypt(key, encrypted) : encrypted;
    if ((this.versoes.get(key) ?? 0) === versao) this.memoria.set(key, valor);
    return valor;
  }

  async removeItem(key: string) {
    const versao = this.invalidar(key);
    await AsyncStorage.removeItem(key);
    await SecureStore.deleteItemAsync(chaveNoSecureStore(key));
    if (this.versoes.get(key) === versao) this.memoria.set(key, null);
  }

  async setItem(key: string, value: string) {
    const versao = this.invalidar(key);
    const encrypted = await this._encrypt(key, value);
    await AsyncStorage.setItem(key, encrypted);
    if (this.versoes.get(key) === versao) this.memoria.set(key, value);
  }

  /* Escrita em andamento: ninguém lê a cópia antiga, e uma leitura do disco
     que começou antes dela não pode guardar o valor que ela substituiu. */
  private invalidar(key: string): number {
    const versao = (this.versoes.get(key) ?? 0) + 1;
    this.versoes.set(key, versao);
    this.memoria.delete(key);
    return versao;
  }
}

const supabaseUrl = process.env.EXPO_PUBLIC_SUPABASE_URL;
const supabaseAnonKey = process.env.EXPO_PUBLIC_SUPABASE_ANON_KEY;

if (!supabaseUrl || !supabaseAnonKey) {
  console.warn(
    '[supabase] EXPO_PUBLIC_SUPABASE_URL / EXPO_PUBLIC_SUPABASE_ANON_KEY não configurados. ' +
    'Copie .env.example para .env e preencha com os dados do seu projeto Supabase.'
  );
}

/* expo-secure-store não existe na web (não há Keychain/Keystore num
   navegador) — lá a própria Supabase recomenda usar o localStorage do
   navegador. No nativo (iOS/Android), onde os dados realmente moram no
   aparelho do usuário, seguimos com o LargeSecureStore (criptografado).

   Exportado porque `lib/sessao-offline.ts` precisa ler a MESMA gaveta que o
   cliente do Supabase escreve. Sem rede e com o token de acesso vencido,
   `getSession()` devolve `null` mesmo com a sessão intacta no disco — ler o
   registro direto é a única forma de o app continuar de pé. */
/* Na renderização estática da web (`expo export`, `"output": "static"`) este
   módulo roda no Node, onde não existe `localStorage`, e a leitura da sessão
   quebrava com "getItem de undefined" (fase 3, 07/12/2026). Lá a gaveta é
   vazia e descartável: a página estática sai sem sessão, e o navegador lê a
   gaveta de verdade ao hidratar. No navegador e no nativo nada muda. */
function gavetaVaziaDoServidor() {
  const itens = new Map<string, string>();
  return {
    getItem: (chave: string) => itens.get(chave) ?? null,
    setItem: (chave: string, valor: string) => { itens.set(chave, valor); },
    removeItem: (chave: string) => { itens.delete(chave); },
  };
}
const localStorageDisponivel = typeof globalThis.localStorage?.getItem === 'function';
const armazenamentoFisicoSessao =
  Platform.OS === 'web'
    ? (localStorageDisponivel ? globalThis.localStorage : gavetaVaziaDoServidor())
    : new LargeSecureStore();

/* A mesma chave que o `supabase-js` montaria sozinho: `sb-<primeiro rótulo do
   host>-auth-token`. Passada explicitamente para deixar de ser detalhe interno
   da biblioteca: `lib/sessao-offline.ts` depende dela, e uma versão futura que
   mudasse o padrão em silêncio viraria logout em massa. O valor calculado aqui
   é idêntico ao padrão atual, então nenhuma instalação existente perde a
   sessão ao atualizar. */
export const CHAVE_SESSAO = `sb-${(supabaseUrl ?? '')
  .replace(/^https?:\/\//, '')
  .split('.')[0]}-auth-token`;

/**
 * Repete uma vez quando o servidor recusa o token por relógio.
 *
 * O `supabase-js` renova o token de acesso sozinho; o GoTrue o emite com
 * `iat` = agora pelo relógio DELE, e o PostgREST que valida roda noutra
 * máquina. Quando esses dois relógios estão a um ou dois segundos de
 * distância, o primeiro pedido feito com um token recém-emitido é recusado
 * com "JWT issued at future" — e o mesmo token passa instantes depois, sem
 * nada ter mudado.
 *
 * O sintoma para quem usa é um erro que aparece sozinho e some ao trocar de
 * janela e voltar (porque voltar refaz o pedido). Como a condição é sabidamente
 * temporária e some com o tempo passando, tentar de novo depois de uma pausa
 * curta é a resposta certa — e é melhor que mostrar à pessoa uma mensagem em
 * inglês sobre JWT, que não sugere nenhuma ação possível.
 *
 * Uma tentativa só, e apenas para este erro: se o token estivesse de fato
 * inválido, repetir em laço só adiaria o erro real e esconderia a causa.
 */
const RECUSA_POR_RELOGIO = /issued at future|jwt.*(not yet valid|iat)/i;

/* Gravação recusada por falta de acesso (403 com `42501`) faz o app perguntar
   de novo pela assinatura (lib/vigia-acesso.ts). Lê uma cópia do corpo por
   fora, sem atrasar a resposta de quem chamou. */
function vigiarRecusaDeAcesso(resposta: Response, input: RequestInfo | URL) {
  const url = typeof input === 'string' ? input : input instanceof URL ? input.href : input.url;
  resposta
    .clone()
    .text()
    .then((corpo) => {
      if (respostaNegaAcesso(resposta.status, url, corpo)) avisarAcessoNegado();
    })
    .catch((erro) => console.warn('[acesso] corpo da recusa ilegível', (erro as { name?: string })?.name ?? 'erro'));
}

async function fetchComRetentativaDeRelogio(
  input: RequestInfo | URL,
  init?: RequestInit
): Promise<Response> {
  /* Modo teste da landing (lib/modo-teste.ts): nada do que a pessoa faz ali sai
     do navegador. Recusar aqui cobre leitura, gravação, RPC, auth e funções. */
  if (MODO_TESTE) throw new RedeDesligadaNoTeste();
  const resposta = await fetch(input, init);
  if (resposta.status === 403) vigiarRecusaDeAcesso(resposta, input);
  if (resposta.status !== 401) return resposta;

  /* O corpo só pode ser lido uma vez; o clone preserva a resposta original
     para quem chamou, caso não seja este caso e ela precise seguir adiante. */
  const copia = resposta.clone();
  let corpo = '';
  try {
    corpo = await copia.text();
  } catch {
    return resposta;
  }
  if (!RECUSA_POR_RELOGIO.test(corpo)) return resposta;

  await new Promise((r) => setTimeout(r, 1200));
  return fetch(input, init);
}

const clienteLocal = criarClienteSessaoLocal(armazenamentoFisicoSessao, CHAVE_SESSAO, (storage, sdkKey, detectarUrl) => createClient(supabaseUrl ?? '', supabaseAnonKey ?? '', {
  /* O prazo fica POR FORA da repetição por relógio: a segunda tentativa cabe
     no mesmo prazo, em vez de somar outro. O auth usa este mesmo fetch, então
     a renovação do token também deixa de poder pendurar para sempre. */
  global: { fetch: comPrazo(fetchComRetentativaDeRelogio) },
  auth: {
    storage,
    storageKey: sdkKey,
    autoRefreshToken: true,
    persistSession: true,
    /* PKCE devolve somente um código curto, de uso único e com validade de
       minutos. Access/refresh tokens nunca atravessam a URL do navegador ou
       um custom scheme; o callback troca o código usando o verifier guardado
       localmente por este cliente. */
    flowType: 'pkce',
    detectSessionInUrl: Platform.OS === 'web' && detectarUrl,
  },
}));

export let supabase = clienteLocal.cliente;
clienteLocal.aoTrocar(cliente => { supabase = cliente; });
export const armazenamentoSessao = clienteLocal.controle.leituraAtual;
export const controleSessaoLocal = clienteLocal.controle;
export const iniciarSaidaLocal = clienteLocal.iniciarSaidaLocal;

/* Só web: `storage` dispara nas OUTRAS abas do mesmo endereço quando uma delas
   grava a marca de saída. Sem isto, quem saía numa aba deixava os dados na tela
   da outra até recarregar (23/12/2026). No nativo não há outra aba. */
if (Platform.OS === 'web' && localStorageDisponivel && typeof globalThis.addEventListener === 'function') {
  globalThis.addEventListener('storage', (evento: StorageEvent) => {
    clienteLocal.saidaEmOutraAba(evento.key, evento.newValue);
  });
}

/* Supabase só deve tentar renovar o token enquanto o app está em primeiro
   plano — evita chamadas de rede desnecessárias com o app em segundo plano. */
AppState.addEventListener('change', (state) => {
  if (state === 'active') {
    supabase.auth.startAutoRefresh();
  } else {
    supabase.auth.stopAutoRefresh();
  }
});
