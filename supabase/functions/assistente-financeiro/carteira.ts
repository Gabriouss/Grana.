/** Escopo validado antes de consumir cota ou consultar o provedor. */
export type CarteiraAssistente = { id: string; name: string; is_default: boolean };
export type CartaoCarteira = { id: string; wallet_id: string | null };
export type EscopoCarteira = {
  id: string;
  principalId: string | null;
  carteiras: CarteiraAssistente[];
  cartoes: CartaoCarteira[];
};

export function normalizarCarteira(valor: unknown): string {
  if (valor === undefined || valor === null || valor === 'total') return 'total';
  if (typeof valor !== 'string' || !/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(valor)) {
    throw new Error('Carteira inválida.');
  }
  return valor.toLowerCase();
}

/** Mesma precedência de lancamentosDaCarteira, inclusive cartão excluído. */
export function pertenceACarteira(
  linha: { card_id?: string | null; wallet_id?: string | null },
  escopo: EscopoCarteira,
): boolean {
  if (escopo.id === 'total') return true;
  const cartao = linha.card_id ? escopo.cartoes.find((c) => c.id === linha.card_id) : undefined;
  const carteira = cartao ? cartao.wallet_id : linha.wallet_id;
  return (carteira ?? escopo.principalId) === escopo.id;
}

export function incluiSobra(escopo: EscopoCarteira): boolean {
  return escopo.id === 'total' || escopo.id === escopo.principalId;
}

type Linha = Record<string, unknown>;
type Resultado = { data: Linha[] | Linha | null; error: unknown };
// A interface dinâmica fica restrita à borda do construtor PostgREST.
// deno-lint-ignore no-explicit-any
type Construtor = any;
type Banco = { from: (tabela: string) => Construtor };
const COLUNAS: Record<string, string> = {
  transactions: 'id,wallet_id,card_id', credit_cards: 'id,wallet_id',
  goals: 'id,wallet_id', bills: 'id,wallet_id',
  credit_card_invoices: 'id,card_id', sobra_do_mes: 'mes', budgets: 'category',
};
// Ordem estável da paginação pela chave real de cada tabela (com user_id já fixo):
// budgets tem PK (user_id, category) e sobra_do_mes (user_id, mes); não há coluna id.
const ORDEM: Record<string, string> = { sobra_do_mes: 'mes', budgets: 'category' };

/**
 * Leitor financeiro local ao assistente. Pagina antes de filtrar e só então
 * aplica limite/range, evitando totais truncados e páginas vazias prematuras.
 * Nunca intercepta escrita, RPC, memória ou as consultas do núcleo de voz.
 */
export function bancoDaCarteira<T extends Banco>(banco: T, userId: string, escopo: EscopoCarteira): T {
  return new Proxy(banco, { get(alvo, propriedade) {
    if (propriedade !== 'from') return Reflect.get(alvo, propriedade);
    return (tabela: string) => {
      if (!COLUNAS[tabela]) return alvo.from(tabela);
      const operacoes: Array<[string, unknown[]]> = [];
      let limite: number | undefined;
      let intervalo: [number, number] | undefined;
      let unico = false;
      let resultado: Promise<Resultado> | undefined;
      const ler = async (): Promise<Resultado> => {
        let linhas: Linha[] = [];
        for (let de = 0;; de += 1000) {
          let q = alvo.from(tabela);
          for (const [metodo, args] of operacoes) q = q[metodo](...args);
          q = q.eq('user_id', userId).order(ORDEM[tabela] ?? 'id').range(de, de + 999);
          const res = await q;
          if (res.error) return { data: null, error: res.error };
          const pagina = (res.data ?? []) as Linha[];
          linhas.push(...pagina);
          if (pagina.length < 1000) break;
        }
        linhas = linhas.filter((linha) => {
          if (tabela === 'budgets') return escopo.id === 'total';
          if (tabela === 'sobra_do_mes') return incluiSobra(escopo);
          if (tabela === 'credit_cards') return pertenceACarteira({ wallet_id: linha.wallet_id as string | null }, escopo);
          if (tabela === 'credit_card_invoices') {
            const cartao = escopo.cartoes.find((c) => c.id === linha.card_id);
            return !!cartao && pertenceACarteira({ wallet_id: cartao.wallet_id }, escopo);
          }
          return pertenceACarteira(linha as { card_id?: string; wallet_id?: string }, escopo);
        });
        if (intervalo) linhas = linhas.slice(intervalo[0], intervalo[1] + 1);
        if (limite !== undefined) linhas = linhas.slice(0, limite);
        if (unico && linhas.length > 1) return { data: null, error: new Error('Resultado não único.') };
        return { data: unico ? linhas[0] ?? null : linhas, error: null };
      };
      const consulta: Construtor = new Proxy({}, { get(_alvo, metodo: string) {
        if (metodo === 'then') return (ok: (r: Resultado) => unknown, falha: (e: unknown) => unknown) =>
          (resultado ??= ler()).then(ok, falha);
        return (...args: unknown[]) => {
          if (metodo === 'select') {
            const colunas = String(args[0] ?? '*');
            args[0] = colunas === '*' ? '*' : [...new Set((colunas + ',' + COLUNAS[tabela]).split(','))].join(',');
          } else if (metodo === 'limit') { limite = Number(args[0]); return consulta; }
          else if (metodo === 'range') { intervalo = [Number(args[0]), Number(args[1])]; return consulta; }
          else if (metodo === 'maybeSingle' || metodo === 'single') { unico = true; return consulta; }
          else if (['insert', 'update', 'delete', 'upsert'].includes(metodo)) throw new Error('Leitor financeiro não aceita escrita.');
          operacoes.push([metodo, args]);
          return consulta;
        };
      } });
      return consulta;
    };
  } });
}

export async function resolverEscopo(banco: Banco, userId: string, valor: unknown): Promise<EscopoCarteira> {
  const id = normalizarCarteira(valor);
  if (id !== 'total') {
    const carteira = await banco.from('wallets').select('id').eq('id', id).eq('user_id', userId).maybeSingle();
    if (carteira.error || !carteira.data) throw new Error('Carteira inválida.');
  }
  const ler = async (tabela: string, colunas: string) => {
    const linhas: Construtor[] = [];
    for (let de = 0;; de += 1000) {
      const { data, error } = await banco.from(tabela).select(colunas).eq('user_id', userId).order('id').range(de, de + 999);
      if (error) throw error;
      linhas.push(...(data ?? []));
      if ((data ?? []).length < 1000) return linhas;
    }
  };
  const carteiras = await ler('wallets', 'id,name,is_default') as CarteiraAssistente[];
  if (id !== 'total' && !carteiras.some((c) => c.id === id)) throw new Error('Carteira inválida.');
  const cartoes = await ler('credit_cards', 'id,wallet_id') as CartaoCarteira[];
  return { id, principalId: carteiras.find((c) => c.is_default)?.id ?? null, carteiras, cartoes };
}

/** Chaves versionadas isolam fatos, vocabulário e planos sem alterar a RPC. */
export function memoriaDaCarteira<T extends Banco & { rpc: Construtor }>(banco: T, escopo: EscopoCarteira): T {
  const prefixo = `v3:${escopo.id}:`;
  // Spec aprovada: memória legada (sem escopo, anterior à v63) vale só no Total.
  // Estados internos legados (`__*`) não comprovam escopo e ficam de fora.
  const noTotal = escopo.id === 'total';
  const legado = (valor: string) => noTotal && !valor.startsWith('v3:') && !valor.startsWith('__');
  const filtroLeitura = noTotal ? `chave.like.${prefixo}*,chave.like.categoria:*,chave.not.like.v3:*` : `chave.like.${prefixo}*,chave.like.categoria:*`;
  const chave = (valor: string, categoriaGlobal = false) => categoriaGlobal && valor.startsWith('categoria:') ? valor : prefixo + valor;
  const filtrar = (linhas: Linha[], categoriaGlobal = false) => {
    const escopadas: Linha[] = [];
    const legadas: Linha[] = [];
    for (const r of linhas) {
      if (typeof r.chave !== 'string') continue;
      // Categorias pertencem ao usuário, não à carteira. Mantém o vocabulário
      // compartilhado com a voz; nomes de cartão/carteira permanecem isolados.
      if (categoriaGlobal && r.chave.startsWith('categoria:')) { escopadas.push(r); continue; }
      if (!r.chave.startsWith(prefixo)) { if (legado(r.chave)) legadas.push(r); continue; }
      try {
        const payload = JSON.parse(String(r.valor));
        if (payload.versao !== 3 || payload.escopo !== escopo.id || typeof payload.conteudo !== 'string') continue;
        escopadas.push({ ...r, chave: r.chave.slice(prefixo.length), valor: payload.conteudo });
      } catch { /* Payload inválido não comprova escopo. */ }
    }
    // A gravação nova do Total vence a legada de mesma chave, sem duplicar.
    const vistas = new Set(escopadas.map((r) => r.chave));
    return [...escopadas, ...legadas.filter((r) => !vistas.has(r.chave))];
  };
  return new Proxy(banco, { get(alvo, propriedade) {
    if (propriedade === 'rpc') return async (nome: string, args: Record<string, unknown>) => {
      if (nome === 'registrar_memoria_assistente') {
        const global = args.p_tipo === 'vocabulario' && String(args.p_chave).startsWith('categoria:');
        args = { ...args, p_chave: chave(String(args.p_chave), global), p_valor: global ? args.p_valor :
          JSON.stringify({ versao: 3, escopo: escopo.id, conteudo: args.p_valor }) };
        // A chave usa índice btree. Não corta texto nem cria colisões silenciosas.
        if (new TextEncoder().encode(String(args.p_chave)).length > 2000) return { data: null, error: { code: 'chave_extensa' } };
      }
      if (nome === 'buscar_exemplos_similares') {
        const res = await alvo.from('assistant_memory').select('chave,valor')
          .eq('user_id', args.p_user_id).eq('tipo', 'exemplo')
          .or(noTotal ? `chave.like.${prefixo}*,chave.not.like.v3:*` : `chave.like.${prefixo}*`)
          .order('usos', { ascending: false }).order('atualizado_em', { ascending: false }).limit(100);
        if (res.error) return res;
        const termos = String(args.p_pergunta ?? '').toLowerCase().split(/\s+/).filter((t) => t.length > 2);
        const candidatos = filtrar(res.data ?? []).map((r) => ({ ...r,
          afinidade: termos.filter((t) => String(r.chave).toLowerCase().includes(t)).length,
        })).filter((r) => r.afinidade > 0).sort((a, b) => b.afinidade - a.afinidade);
        return { ...res, data: candidatos.slice(0, Number(args.p_limite ?? 5)) };
      }
      const res = await alvo.rpc(nome, args);
      return res;
    };
    if (propriedade !== 'from') return Reflect.get(alvo, propriedade);
    return (tabela: string) => {
      if (tabela !== 'assistant_memory') return alvo.from(tabela);
      let q = alvo.from(tabela);
      let unico = false;
      let categoriaGlobal = false;
      const consulta: Construtor = new Proxy({}, { get(_alvo, metodo: string) {
        if (metodo === 'then') return (ok: (r: Resultado) => unknown, falha: (e: unknown) => unknown) =>
          Promise.resolve(q).then((res: Construtor) => {
            if (res.error) return res;
            const linhas = filtrar(res.data ?? [], categoriaGlobal);
            return { ...res, data: unico ? linhas[0] ?? null : linhas };
          }).then(ok, falha);
        return (...args: unknown[]) => {
          if (metodo === 'maybeSingle' || metodo === 'single') { unico = true; return consulta; }
          if (metodo === 'select' && args[0] !== '*') args[0] = [...new Set((String(args[0]) + ',chave').split(','))].join(',');
          if (metodo === 'eq' && args[0] === 'tipo') categoriaGlobal = args[1] === 'vocabulario';
          if (['eq', 'neq'].includes(metodo) && args[0] === 'chave') {
            const bruta = String(args[1]);
            const escopada = chave(bruta, categoriaGlobal);
            // No Total, a chave legada de mesmo nome também vale (leitura e exclusão).
            if (escopada !== bruta && legado(bruta)) {
              q = metodo === 'eq' ? q.in('chave', [escopada, bruta]) : q.neq('chave', escopada).neq('chave', bruta);
              return consulta;
            }
            args[1] = escopada;
          }
          q = q[metodo](...args);
          if (metodo === 'select' || metodo === 'delete') q = q.or(filtroLeitura);
          return consulta;
        };
      } });
      return consulta;
    };
  } });
}
