import { useEffect, useLayoutEffect, useRef, useState, type ChangeEvent, type FormEvent } from 'react';
import { CHAVES_CAMPANHA, lerConsentimento, valorDeCampanhaValido } from '@/lib/consentimento-marketing';
import { AVISO_IPHONE, VERSAO_AVISO_IPHONE } from '@/lib/oferta-landing';
import Icone from './Icone';
import { Granabo, LinkSecao, sv } from './pecas';

type Campo = 'nome' | 'email' | 'celular';
type Erros = Partial<Record<Campo, string>>;
const CAMPOS: Campo[] = ['nome', 'email', 'celular'];
const FALHOU = 'Não consegui guardar agora. Tenta de novo em instantes.';
const MUITAS = 'Foram muitas tentativas. Tenta de novo mais tarde.';

const soDigitos = (v: string) => {
  let d = v.replace(/\D/g, '');
  if (d.length > 11 && d.startsWith('55')) d = d.slice(2);
  return d.replace(/^0/, '').slice(0, 11);
};
const mascara = (d: string) => (d.length < 3 ? d : `(${d.slice(0, 2)}) ${d.length < 8 ? d.slice(2) : `${d.slice(2, 7)}-${d.slice(7)}`}`);

const REGRAS: Record<Campo, (v: string) => string> = {
  nome: (v) => (!v ? 'Escreve seu nome pra gente saber quem avisar.' : v.length < 2 || !/\p{L}/u.test(v) ? 'Esse nome parece incompleto.' : ''),
  email: (v) => (!v ? 'Escreve seu e-mail, é por ele que o aviso chega.' : !/^[^\s@]+@[^\s@.]+(\.[^\s@.]+)+$/.test(v) ? 'Confere o e-mail. Ele precisa ser assim: voce@exemplo.com' : ''),
  celular: (v) => { const d = soDigitos(v); return d && !/^[1-9]{2}9\d{8}$/.test(d) ? 'Confere o número. É o DDD e mais 9 dígitos, ou deixa em branco.' : ''; },
};
/** Quando a função recusa um campo que passou aqui. */
const RECUSADO: Record<Campo, string> = {
  nome: 'Esse nome parece incompleto.',
  email: 'Confere o e-mail. Ele precisa ser assim: voce@exemplo.com',
  celular: 'Confere o número. É o DDD e mais 9 dígitos, ou deixa em branco.',
};

function sistemaAtual(): 'iphone' | 'android' | 'computador' | 'outro' {
  const ua = navigator.userAgent;
  if (/iPhone|iPad|iPod/.test(ua) || (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1)) return 'iphone';
  if (/Android/.test(ua)) return 'android';
  return /Windows|Macintosh|Linux|CrOS/.test(ua) ? 'computador' : 'outro';
}

/**
 * A medição do site vem ligada, mas a Política promete campanha junto do contato
 * só para quem permitiu: aqui vale o aceite salvo, não o padrão.
 */
function permitiuMedicao(): boolean {
  try { return lerConsentimento(window.localStorage)?.marketing === true; } catch { return false; }
}
function campanha(medir: boolean): Record<string, string> {
  const saida: Record<string, string> = {};
  if (!medir) return saida;
  const busca = new URLSearchParams(window.location.search);
  for (const chave of CHAVES_CAMPANHA) {
    const valor = busca.get(chave);
    if (valorDeCampanhaValido(valor)) saida[chave] = valor!;
  }
  return saida;
}

async function guardar(dados: { nome: string; email: string; celular: string; novidades: boolean; website: string }, desde: number): Promise<{ ok: true } | { ok: false; campo?: Campo; aviso?: string }> {
  const base = process.env.EXPO_PUBLIC_SUPABASE_URL, chave = process.env.EXPO_PUBLIC_SUPABASE_ANON_KEY;
  if (!AVISO_IPHONE || !base || !chave) return { ok: false, aviso: FALHOU }; // dobra desligada: nada sai daqui
  const medir = permitiuMedicao();
  const limite = new AbortController();
  const relogio = setTimeout(() => limite.abort(), 15000);
  try {
    const r = await fetch(`${base}/functions/v1/registrar-lead`, {
      method: 'POST',
      headers: { 'content-type': 'application/json', apikey: chave, authorization: `Bearer ${chave}` },
      body: JSON.stringify({ ...dados, sistema: sistemaAtual(), medir, utm: campanha(medir), tempo_ms: Math.round(performance.now() - desde), versao: VERSAO_AVISO_IPHONE }),
      signal: limite.signal,
    });
    const corpo = await r.json().catch(() => null) as { ok?: boolean; campo?: string } | null;
    if (r.status === 200 && corpo?.ok === true) return { ok: true };
    if (r.status === 429) return { ok: false, aviso: MUITAS };
    const campo = CAMPOS.find((c) => c === corpo?.campo);
    return r.status === 400 && campo ? { ok: false, campo } : { ok: false, aviso: FALHOU };
  } catch {
    return { ok: false, aviso: FALHOU };
  } finally {
    clearTimeout(relogio);
  }
}

export default function AvisoIphone() {
  const [v, setV] = useState({ nome: '', email: '', celular: '' });
  const [novidades, setNovidades] = useState(false);
  const [erros, setErros] = useState<Erros>({});
  const [falha, setFalha] = useState('');
  const [enviando, setEnviando] = useState(false);
  const [feito, setFeito] = useState<{ nome: string; email: string; novidades: boolean } | null>(null);
  const desde = useRef(0);
  const armadilha = useRef<HTMLInputElement>(null);
  const pronto = useRef<HTMLDivElement>(null);
  const campos = { nome: useRef<HTMLInputElement>(null), email: useRef<HTMLInputElement>(null), celular: useRef<HTMLInputElement>(null) };
  const cursor = useRef<number | null>(null);

  // A função trata menos de 2 s como robô: conta desde que o formulário apareceu, para não barrar quem preenche sozinho pelo navegador.
  useEffect(() => { desde.current = performance.now(); }, []);
  // Reescrever o número com a máscara joga o cursor para o fim: devolve ao mesmo dígito.
  useLayoutEffect(() => {
    if (cursor.current === null) return;
    campos.celular.current?.setSelectionRange(cursor.current, cursor.current);
    cursor.current = null;
  });
  useLayoutEffect(() => {
    const p = pronto.current;
    if (!feito || !p) return;
    p.focus({ preventScroll: true });
    const q = p.getBoundingClientRect();
    if (q.top < 90 || q.top > window.innerHeight - 120) p.scrollIntoView({ block: 'center' });
  }, [feito]);

  const conferir = (c: Campo, valor: string) => setErros((e) => ({ ...e, [c]: REGRAS[c](valor.trim()) }));
  function mudar(c: Campo, e: ChangeEvent<HTMLInputElement>) {
    let valor = e.target.value;
    if (c === 'celular') {
      const pos = e.target.selectionStart ?? valor.length;
      const novo = mascara(soDigitos(valor));
      if (pos < valor.length) {
        const antes = valor.slice(0, pos).replace(/\D/g, '').length;
        let p = 0;
        for (let n = 0; p < novo.length && n < antes; p++) if (/\d/.test(novo[p])) n++;
        cursor.current = p;
      }
      valor = novo;
    }
    setV((x) => ({ ...x, [c]: valor }));
    if (erros[c]) conferir(c, valor);
  }
  // Ao sair só acende erro. Apagar aqui mexe a página embaixo do dedo e o toque no botão se perde; quem apaga é `mudar`.
  const sair = (c: Campo) => { if (v[c].trim() && REGRAS[c](v[c].trim())) conferir(c, v[c]); };

  async function enviar(e: FormEvent) {
    e.preventDefault();
    if (enviando) return;
    const achados: Erros = {};
    for (const c of CAMPOS) achados[c] = REGRAS[c](v[c].trim());
    setErros(achados);
    setFalha('');
    const ruim = CAMPOS.find((c) => achados[c]);
    if (ruim) { campos[ruim].current?.focus(); return; }
    setEnviando(true);
    const nome = v.nome.trim(), email = v.email.trim();
    const r = await guardar({ nome, email, celular: soDigitos(v.celular), novidades, website: armadilha.current?.value ?? '' }, desde.current);
    setEnviando(false);
    if (r.ok) {
      setFeito({ nome: nome.split(/\s+/)[0], email, novidades });
    } else if (r.campo) {
      setErros((x) => ({ ...x, [r.campo!]: RECUSADO[r.campo!] }));
      campos[r.campo].current?.focus();
    } else setFalha(r.aviso ?? FALHOU);
  }
  function corrigir() {
    setFeito(null);
    setTimeout(() => campos.nome.current?.focus());
  }

  const ligar = (c: Campo) => ({
    ref: campos[c], value: v[c], onBlur: () => sair(c),
    onChange: (e: ChangeEvent<HTMLInputElement>) => mudar(c, e),
    'aria-invalid': erros[c] ? true : undefined, 'aria-describedby': `e-${c}`,
  });

  return (
    <section className="sec claro avisa" id="aviso" tabIndex={-1}><div className="w"><div className="avisa-c">
      <div className="avisa-t">
        <h2>{sv('O app de iPhone ainda não saiu. Quer que a gente te avise?')}</h2>
        <p className="lead">{sv('Deixa seu contato, e você fica sabendo quando ele for lançado. Enquanto isso, dá pra usar o Grana. pela web.')}</p>
        <div className="avisa-g" aria-hidden="true"><Granabo pose="tresQuartos" lado={512} /><span>{sv('Pode deixar comigo.')}</span></div>
      </div>
      <div className="vf">
        {!feito ? (
          <form noValidate data-clarity-mask="true" onSubmit={enviar} aria-busy={enviando}>
            <div className="campo"><label htmlFor="l-nome">Nome</label><input id="l-nome" name="nome" type="text" autoComplete="name" autoCapitalize="words" enterKeyHint="next" maxLength={80} required {...ligar('nome')} /><span className="erro" id="e-nome">{erros.nome ? sv(erros.nome) : ''}</span></div>
            <div className="campo"><label htmlFor="l-email">E-mail</label><input id="l-email" name="email" type="email" inputMode="email" autoComplete="email" autoCapitalize="none" spellCheck={false} enterKeyHint="next" maxLength={254} required placeholder="voce@exemplo.com" {...ligar('email')} /><span className="erro" id="e-email">{erros.email ? sv(erros.email) : ''}</span></div>
            <div className="campo"><label htmlFor="l-cel">{sv('Celular com DDD')} <small>(opcional)</small></label><input id="l-cel" name="celular" type="tel" inputMode="tel" autoComplete="tel-national" enterKeyHint="done" maxLength={20} placeholder="(11) 91234-5678" {...ligar('celular')} /><span className="erro" id="e-celular">{erros.celular ? sv(erros.celular) : ''}</span></div>
            {/* Campo que gente não vê e robô preenche. */}
            <div className="hp" aria-hidden="true"><label>Site<input ref={armadilha} name="website" type="text" tabIndex={-1} autoComplete="off" defaultValue="" /></label></div>
            <label className="quer"><input type="checkbox" name="novidades" checked={novidades} onChange={(e) => setNovidades(e.target.checked)} /><span>{sv('Também quero receber novidades e ofertas do Grana.')}</span></label>
            <button className="btn" type="submit" disabled={enviando}>{enviando ? 'Enviando…' : sv('Me avisa no lançamento')}</button>
            <p className="erro falha" role="alert">{falha ? sv(falha) : ''}</p>
            <p className="uso">{sv('A gente usa seu contato só pra avisar do app de iPhone e, se você marcar, pra mandar novidades.')} <a href="/privacidade" target="_blank" rel="noopener">{sv('Política de Privacidade')}</a></p>
          </form>
        ) : (
          <div className="pronto" ref={pronto} tabIndex={-1} data-clarity-mask="true">
            <span className="ok"><Icone nome="ok" /></span>
            <h3>{sv(`Anotado, ${feito.nome}!`)}</h3>
            <p>{sv(`Quando o app de iPhone sair, o aviso chega em ${feito.email}.${feito.novidades ? ' As novidades vão pro mesmo lugar.' : ''}`)}</p>
            <LinkSecao para="planos" classe="btn">{sv('Usar pela web por enquanto')}</LinkSecao>
            <button type="button" className="troca" onClick={corrigir}>{sv('Corrigir meu contato')}</button>
          </div>
        )}
      </div>
    </div></div></section>
  );
}
