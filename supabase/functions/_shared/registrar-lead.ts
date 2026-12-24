// registrar-lead (24/12/2026): guarda o contato de quem quer o aviso do app de
// iPhone. Função SEM login (verify_jwt desligado só nela): quem chama é a landing.
// Proposta: marketing/Projetos/pacote-grana-openbot/Landing nova 2026-12-24/banco-de-contatos.md
//
// Barreiras, nesta ordem: origem do site, limitador em memória por origem de
// rede, corpo de até 4 KB, campo desconhecido, campo escondido e tempo mínimo (robô
// recebe sucesso e nada é gravado), validação, e o limite de 30/hora e 100/dia por
// origem de rede (IPv4 inteiro, IPv6 por /64) mais o teto global de 1000/dia,
// contados no banco (leads_limite), dentro de registrar_lead.
//
// O IP nunca sai daqui: vira HMAC-SHA256 do IP com o dia, com a chave de serviço
// como segredo (nenhum segredo novo). O log leva só status e motivo, nunca nome,
// e-mail, celular, UTM, IP nem o corpo. A resposta é a mesma para e-mail novo
// ou repetido.
import { lerCorpoLimitado } from './request-body.ts';
import { criarRateLimiter } from './seguranca.ts';

export const ORIGENS_LEAD = new Set(['https://www.granaponto.com.br', 'https://granaponto.com.br']);
// Versões dos textos que a pessoa viu. Lista fixa; o navegador só escolhe entre elas.
export const VERSOES_AVISO = ['iphone-2026-12-24'];
export const VERSAO_NOVIDADES = 'novidades-2026-12-24';
export const SISTEMAS = ['iphone', 'android', 'computador', 'outro'];
// Mesmas chaves e regra de valor de lib/consentimento-marketing.ts (o teste confere a paridade).
export const CHAVES_CAMPANHA = ['utm_source', 'utm_medium', 'utm_campaign', 'utm_term', 'utm_content', 'gclid', 'fbclid'];
export function valorDeCampanhaValido(valor: unknown): valor is string {
  return typeof valor === 'string' && valor.length <= 512 && /^[a-zA-Z0-9_-]+$/.test(valor) && !/^\d{8,}$/.test(valor);
}

const CAMPOS = new Set(['nome', 'email', 'celular', 'novidades', 'sistema', 'utm', 'medir', 'website', 'tempo_ms', 'versao']);
const MAX_BYTES = 4096;
const TEMPO_MINIMO_MS = 2000;
const PRAZO_TOTAL_MS = 8000;
const MAX_UTM_TOTAL = 1200;
const CONTROLE = /[\u0000-\u001f\u007f-\u009f\u2028\u2029]/;

export type ArgsRegistrarLead = {
  p_chave: string; p_nome: string; p_email: string; p_celular: string | null; p_novidades: boolean;
  p_sistema: string; p_utm: Record<string, string>; p_aviso_texto: string; p_novidades_texto: string | null;
};
export type DependenciasLead = {
  segredo: string | undefined;
  configurado: boolean;
  rpc: (args: ArgsRegistrarLead, signal: AbortSignal) => PromiseLike<{ data: unknown; error: { code?: string } | null }>;
  log: (linha: string) => void;
  agora?: () => number;
};

// IPv6 conta pela rede /64 (achado M1 do Auditor): quem tem uma /64 troca de
// endereço a cada envio, e contar o endereço inteiro anularia o limite.
function redeIpv6(hostname: string): string | null {
  const h = hostname.replace(/^\[|\]$/g, '');
  const partes = h.split('::');
  if (partes.length > 2) return null;
  const esq = partes[0] ? partes[0].split(':') : [];
  const dir = partes.length === 2 && partes[1] ? partes[1].split(':') : [];
  const faltam = 8 - esq.length - dir.length;
  if (faltam < 0 || (partes.length === 1 && faltam !== 0)) return null;
  const grupos = [...esq, ...Array(faltam).fill('0'), ...dir].map((g) => parseInt(g, 16));
  if (grupos.length !== 8 || grupos.some((g) => !Number.isInteger(g) || g < 0 || g > 0xffff)) return null;
  // IPv4 dentro de IPv6 (::ffff:a.b.c.d) conta como o IPv4.
  if (grupos.slice(0, 5).every((g) => g === 0) && grupos[5] === 0xffff) {
    return [grupos[6] >> 8, grupos[6] & 255, grupos[7] >> 8, grupos[7] & 255].join('.');
  }
  return `${grupos.slice(0, 4).map((g) => g.toString(16)).join(':')}::/64`;
}
function normalizarIp(valor: string | null | undefined): string | null {
  const ip = valor?.trim() ?? '';
  if (!ip || ip.length > 64) return null;
  if (/^(?:\d{1,3}\.){3}\d{1,3}$/.test(ip) && ip.split('.').every((v) => Number(v) <= 255)) return ip.split('.').map(Number).join('.');
  if (ip.includes(':')) {
    try { return redeIpv6(new URL(`http://[${ip}]/`).hostname.toLowerCase()); } catch { return null; }
  }
  return null;
}
// Mesma leitura de admin-autorizacao.ts: o gateway reescreve X-Forwarded-For e a
// primeira entrada é o cliente; um CF-Connecting-IP forjado é recusado pela Cloudflare.
function ipDoPedido(req: Request): string {
  const cf = normalizarIp(req.headers.get('cf-connecting-ip'));
  if (cf) return cf;
  const xff = req.headers.get('x-forwarded-for');
  if (!xff || xff.length > 256) return 'sem-ip';
  return normalizarIp(xff.split(',')[0]) ?? 'sem-ip';
}

async function hmacHex(segredo: string, mensagem: string): Promise<string> {
  const cod = new TextEncoder();
  const chave = await crypto.subtle.importKey('raw', cod.encode(segredo), { name: 'HMAC', hash: 'SHA-256' }, false, ['sign']);
  const assinatura = new Uint8Array(await crypto.subtle.sign('HMAC', chave, cod.encode(mensagem)));
  return Array.from(assinatura, (b) => b.toString(16).padStart(2, '0')).join('');
}

type Validado = Omit<ArgsRegistrarLead, 'p_chave'>;
// Devolve o nome do campo com problema, ou os argumentos prontos.
function validar(c: Record<string, unknown>): { campo: string } | { args: Validado } {
  const nome = typeof c.nome === 'string' ? c.nome.trim().replace(/\s+/g, ' ') : '';
  if ([...nome].length < 2 || [...nome].length > 80 || !/\p{L}/u.test(nome) || CONTROLE.test(nome)) return { campo: 'nome' };

  const email = typeof c.email === 'string' ? c.email.trim().toLowerCase() : '';
  if (!email || email.length > 254 || CONTROLE.test(email) || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) return { campo: 'email' };

  let celular: string | null = null;
  if (c.celular !== undefined && c.celular !== null && c.celular !== '') {
    if (typeof c.celular !== 'string' || c.celular.length > 20) return { campo: 'celular' };
    const digitos = c.celular.replace(/\D/g, '');
    if (!/^[1-9]{2}9[0-9]{8}$/.test(digitos)) return { campo: 'celular' };
    celular = digitos;
  }

  if (c.novidades !== undefined && typeof c.novidades !== 'boolean') return { campo: 'novidades' };
  const novidades = c.novidades === true;

  if (c.sistema !== undefined && (typeof c.sistema !== 'string' || !SISTEMAS.includes(c.sistema))) return { campo: 'sistema' };
  const sistema = (c.sistema as string | undefined) ?? 'outro';

  if (c.versao !== undefined && (typeof c.versao !== 'string' || !VERSOES_AVISO.includes(c.versao))) return { campo: 'versao' };
  const versao = (c.versao as string | undefined) ?? VERSOES_AVISO[VERSOES_AVISO.length - 1];

  if (c.medir !== undefined && typeof c.medir !== 'boolean') return { campo: 'medir' };
  if (c.utm !== undefined && (c.utm === null || typeof c.utm !== 'object' || Array.isArray(c.utm))) return { campo: 'utm' };
  const utm: Record<string, string> = {};
  // UTM só com a medição permitida; chave ou valor fora da regra é descartado em silêncio.
  // Soma dos valores limitada (achado B4): 7 valores de 512 estourariam o teto de 2048 bytes da coluna.
  if (c.medir === true && c.utm) {
    const entrada = c.utm as Record<string, unknown>;
    let total = 0;
    for (const chave of CHAVES_CAMPANHA) {
      if (!Object.prototype.hasOwnProperty.call(entrada, chave) || !valorDeCampanhaValido(entrada[chave])) continue;
      const valor = entrada[chave] as string;
      if (total + valor.length > MAX_UTM_TOTAL) continue;
      total += valor.length;
      utm[chave] = valor;
    }
  }

  return { args: {
    p_nome: nome, p_email: email, p_celular: celular, p_novidades: novidades, p_sistema: sistema,
    p_utm: utm, p_aviso_texto: versao, p_novidades_texto: novidades ? VERSAO_NOVIDADES : null,
  } };
}

export function criarHandlerLead(deps: DependenciasLead) {
  const agora = deps.agora ?? (() => Date.now());
  // Primeira barreira, por instância. Recriado quando passa de 2000 origens, para não crescer sem limite.
  let limitar = criarRateLimiter(60_000, 10);
  let vistos = new Set<string>();

  return async (req: Request): Promise<Response> => {
    let motivo = 'ok';
    const origem = req.headers.get('Origin');
    const headers = new Headers({ 'Content-Type': 'application/json', 'Cache-Control': 'no-store', Vary: 'Origin' });
    if (origem && ORIGENS_LEAD.has(origem)) headers.set('Access-Control-Allow-Origin', origem);
    const responder = (status: number, dado: unknown) => {
      deps.log(JSON.stringify({ fn: 'registrar-lead', status, motivo }));
      return new Response(dado === null ? null : JSON.stringify(dado), { status, headers });
    };
    const recusar = (status: number, m: string, campo?: string) => {
      motivo = m;
      return responder(status, campo ? { ok: false, campo } : { ok: false });
    };

    try {
      if (!origem || !ORIGENS_LEAD.has(origem)) return recusar(403, 'origem');
      if (req.method === 'OPTIONS') {
        headers.set('Access-Control-Allow-Methods', 'POST, OPTIONS');
        headers.set('Access-Control-Allow-Headers', 'authorization, apikey, content-type, x-client-info');
        headers.set('Access-Control-Max-Age', '600');
        motivo = 'preflight';
        return responder(204, null);
      }
      if (req.method !== 'POST') { headers.set('Allow', 'POST, OPTIONS'); return recusar(405, 'metodo'); }
      if (!deps.configurado || !deps.segredo) return recusar(500, 'configuracao');

      const ip = ipDoPedido(req);
      const chave = await hmacHex(deps.segredo, `leads:${new Date(agora()).toISOString().slice(0, 10)}:${ip}`);
      if (vistos.size >= 2000 && !vistos.has(chave)) { limitar = criarRateLimiter(60_000, 10); vistos = new Set(); }
      vistos.add(chave);
      if (limitar(chave)) return recusar(429, 'limite-memoria');

      const corpo = await lerCorpoLimitado(req, MAX_BYTES, 5000);
      if (!corpo.ok) return recusar(corpo.status, 'corpo');
      let dado: unknown;
      try { dado = JSON.parse(new TextDecoder('utf-8', { fatal: true }).decode(corpo.bytes)); } catch { return recusar(400, 'json', 'corpo'); }
      if (!dado || typeof dado !== 'object' || Array.isArray(dado)) return recusar(400, 'json', 'corpo');
      const campos = dado as Record<string, unknown>;
      for (const chave of Object.keys(campos)) if (!CAMPOS.has(chave)) return recusar(400, 'campo-desconhecido', 'desconhecido');

      // Robô: sucesso sem gravar, para não ensinar o que o denunciou.
      const preencheuEscondido = campos.website !== undefined && campos.website !== '';
      const tempo = campos.tempo_ms;
      if (preencheuEscondido || typeof tempo !== 'number' || !Number.isFinite(tempo) || tempo < TEMPO_MINIMO_MS) {
        motivo = 'robo';
        return responder(200, { ok: true });
      }

      const v = validar(campos);
      if ('campo' in v) return recusar(400, 'invalido', v.campo);

      const controle = new AbortController();
      const timer = setTimeout(() => controle.abort(), PRAZO_TOTAL_MS);
      let resultado: { data: unknown; error: { code?: string } | null };
      try {
        resultado = await deps.rpc({ p_chave: chave, ...v.args }, controle.signal);
      } finally { clearTimeout(timer); }
      if (resultado.error) {
        motivo = `rpc:${String(resultado.error.code ?? 'erro').replace(/[^A-Za-z0-9_-]/g, '').slice(0, 12)}`;
        return responder(500, { ok: false });
      }
      if (resultado.data === 'limite') return recusar(429, 'limite');
      if (resultado.data !== 'ok') return recusar(500, 'resposta');
      return responder(200, { ok: true });
    } catch {
      return recusar(500, 'excecao');
    }
  };
}
