/* AsyncStorage em memória para testes de voz que carregam o sino real.
 *
 * Desde 50bf909e a revisão de voz não sai mais por `notificarRevisao`: a tarefa
 * guarda a fala no sino (`lib/avisos-banco/caixa-voz.ts`, chave
 * `grana_avisos_voz:<dono>`), e só o widget recebe aviso do Android. Os testes
 * que contavam revisões pelo aviso passam a contar pelo sino: `aoRevisar` é
 * chamado uma vez por revisão NOVA que o sino gravou como pendente, com o
 * título e a fala, na ordem em que foram gravadas.
 */
const PREFIXO_SINO = 'grana_avisos_voz:';

function sinoEmMemoria(aoRevisar = () => {}) {
  const dados = new Map();
  const vistas = new Set();
  const armazenamento = {
    getItem: async (chave) => (dados.has(chave) ? dados.get(chave) : null),
    setItem: async (chave, valor) => {
      dados.set(chave, valor);
      if (!chave.startsWith(PREFIXO_SINO)) return;
      for (const [requestId, registro] of Object.entries(JSON.parse(valor))) {
        const marca = chave + '\u0000' + requestId;
        if (registro?.estado !== 'pendente' || vistas.has(marca)) continue;
        vistas.add(marca);
        aoRevisar(registro.item.titulo, registro.item.transcricao, registro.item);
      }
    },
    removeItem: async (chave) => { dados.delete(chave); },
    getAllKeys: async () => [...dados.keys()],
    multiGet: async (chaves) => chaves.map((chave) => [chave, dados.has(chave) ? dados.get(chave) : null]),
    multiRemove: async (chaves) => { for (const chave of chaves) dados.delete(chave); },
    clear: async () => { dados.clear(); },
  };
  return { __esModule: true, default: armazenamento, dados };
}

module.exports = { sinoEmMemoria, PREFIXO_SINO };
