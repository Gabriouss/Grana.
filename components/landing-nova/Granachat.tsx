import { useEffect, useRef, useState, type FormEvent } from 'react';
import Icone from './Icone';
import { Avatar, Granabo, sv } from './pecas';

/* Conversa de exemplo da página: respostas prontas, com os números da conta
   fictícia. Nada sai do navegador. */
const NB = '\u00a0';
const reais = (v: number) => `R$${NB}${v.toLocaleString('pt-BR', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
const semAcento = (s: string) => s.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase();

const PISTAS: [string, RegExp][] = [
  ['Alimentação', /aliment|mercado|padaria|almoc|jantar|lanche|cafe|pao|ifood|restaurante|pizza|comida/],
  ['Transporte', /transport|uber|99 ?(?:taxi|pop)|taxi|gasolina|onibus|metro|estacion|combust/],
  ['Moradia', /moradia|aluguel|luz|energia|agua|internet|condominio|iptu/],
  ['Lazer', /lazer|cinema|bar\b|show|jogo|passeio|festa/],
];
const EXTENSO: Record<string, number> = { cinco: 5, dez: 10, quinze: 15, vinte: 20, trinta: 30, quarenta: 40, cinquenta: 50, sessenta: 60, setenta: 70, oitenta: 80, noventa: 90, cem: 100, duzentos: 200 };

function valorEm(p: string): number {
  const n = p.match(/\d{1,3}(?:\.\d{3})+(?:,\d{1,2})?|\d+(?:[.,]\d{1,2})?/);
  if (n) return Number(/\.\d{3}/.test(n[0]) || n[0].includes(',') ? n[0].replace(/\./g, '').replace(',', '.') : n[0]);
  const x = Object.keys(EXTENSO).find((k) => new RegExp(`\\b${k}\\b`).test(p));
  return x ? EXTENSO[x] : 0;
}

type Conta = { gasto: Record<string, number>; saiu: number };
const contaInicial = (): Conta => ({ gasto: { Moradia: 1412.5, 'Alimentação': 249.9, Transporte: 174, Lazer: 68 }, saiu: 2577.5 });

function responde(frase: string, conta: Conta): string {
  const { gasto } = conta;
  const p = semAcento(frase);
  const pergunta = /^(quanto|onde|qual|como|quais|tenho|o que)|\?/.test(p);
  const cat = PISTAS.find((x) => x[1].test(p))?.[0];
  const v = pergunta ? 0 : valorEm(p);
  if (v > 0 && v < 100000) {
    const c = cat ?? 'Outros';
    gasto[c] = (gasto[c] ?? 0) + v;
    conta.saiu += v;
    return `Lancei ${reais(v)} em ${c}, com a data de hoje. Se quiser mudar algo, é só falar.`;
  }
  if (/resumo|como (foi|esta) (o |meu )?mes/.test(p)) return `Neste mês entraram ${reais(7050)} e saíram ${reais(conta.saiu)}. Moradia foi o que mais pesou, com ${reais(gasto.Moradia)}.`;
  if (/credito|fatura|cartao|nubank/.test(p)) return `Sua fatura do Nubank Ultravioleta está em ${reais(1342.5)} e vence dia 25.`;
  if (/conta|boleto|vence|pagar/.test(p)) return `Você tem 4 contas em aberto neste mês, somando ${reais(1811.35)}. A maior é o cartão, de${NB}${reais(1340.55)}.`;
  if (cat) return `Neste mês você gastou ${reais(gasto[cat])} em ${cat}.`;
  if (/onde|mais (gast|pes)|maior/.test(p)) {
    const m = Object.entries(gasto).sort((a, b) => b[1] - a[1])[0];
    return `O que mais pesou neste mês foi ${m[0]}: ${reais(m[1])}.`;
  }
  if (/entrou|entrada|recebi|ganhei|salario/.test(p)) return `Neste mês entraram ${reais(7050)}.`;
  if (/cofrinho|meta|guard|reserva|viagem/.test(p)) return `Você já guardou ${reais(1800)} na Reserva de emergência e ${reais(650)} na Viagem para a praia.`;
  if (/gast|saiu|saida|quanto/.test(p)) return `Neste mês saíram ${reais(conta.saiu)}.`;
  if (/^(oi|ola|bom dia|boa tarde|boa noite|e ai)/.test(p)) return 'Oi! Pode perguntar sobre os gastos do mês ou pedir pra eu anotar um.';
  return 'Aqui na página eu respondo sobre a conta de exemplo. Tenta “onde mais gastei?”, “como está a fatura?” ou “anota 20 no mercado”.';
}

const TENTE = ['Onde mais gastei?', 'Como está a fatura?', 'Anota 20 reais no mercado'];
const SUGESTOES: [string, string][] = [
  ['Alimentação', 'Quanto gastei em Alimentação?'],
  ['Meu crédito', 'Como está meu crédito?'],
  ['Contas', 'Tenho contas pra pagar?'],
  ['Resumo', 'Resumo do mês'],
];

export default function Granachat() {
  const [falas, setFalas] = useState<{ quem: 'eu' | 'ele'; texto: string }[]>([]);
  const [pensando, setPensando] = useState(false);
  const [msg, setMsg] = useState('');
  const conta = useRef<Conta>(contaInicial());
  const espera = useRef<ReturnType<typeof setTimeout> | undefined>(undefined);
  const caixa = useRef<HTMLDivElement>(null);

  useEffect(() => () => clearTimeout(espera.current), []);
  useEffect(() => {
    if (falas.length && caixa.current) caixa.current.scrollTop = caixa.current.scrollHeight;
  }, [falas, pensando]);

  function perguntar(bruta: string) {
    const frase = bruta.trim();
    if (!frase || pensando) return;
    setFalas((f) => [...f, { quem: 'eu', texto: frase }]);
    setPensando(true);
    espera.current = setTimeout(() => {
      const texto = responde(frase, conta.current);
      setFalas((f) => [...f, { quem: 'ele', texto }]);
      setPensando(false);
    }, 750);
  }
  function enviar(e: FormEvent) {
    e.preventDefault();
    if (pensando) return;
    perguntar(msg);
    setMsg('');
  }

  return (
    <section className="sec gran" id="granachat"><div className="w gran-in">
      <div className="gran-t">
        <Granabo pose="loop" classe="mascote" lado={512} alt="Granabô sorrindo" />
        <div>
          <h2>{sv('Pergunta pro Granabô.')}</h2>
          <p className="lead" style={{ marginTop: 14 }}>{sv('Ele olha o que você anotou e responde. Se você pedir, ele anota o gasto também. Experimenta aqui:')}</p>
          <div className="tente">{TENTE.map((t) => <button key={t} type="button" onClick={() => perguntar(t)}>{sv(t)}</button>)}</div>
        </div>
      </div>
      <div className="gran-c">
        <div className="chat">
          <div className="chat-c"><Avatar /><span>Granachat</span></div>
          <div className="falas" ref={caixa} role="log" aria-live="polite" aria-label="Conversa com o Granabô" tabIndex={0}>
            {falas.length === 0 && (
              <div className="vazio">
                <span className="oi">{sv('Oi! Tudo na ponta do lápis por aqui')}</span>
                <Granabo pose="frente" lado={328} />
                <b>{sv('Eu sou o Granabô')}</b>
                <p>{sv('Pergunte sobre gastos, crédito e boletos ou peça um lançamento direto por aqui.')}</p>
                <div className="sug">{SUGESTOES.map(([rotulo, q]) => <button key={rotulo} type="button" onClick={() => perguntar(q)}>{sv(rotulo)}</button>)}</div>
              </div>
            )}
            {falas.map((f, i) => <div key={i} className={`f ${f.quem}`}>{sv(f.texto)}</div>)}
            {pensando && <div className="f ele pensa">{sv('Granabô está pensando…')}</div>}
          </div>
          <form className="entra" onSubmit={enviar}>
            <input type="text" maxLength={160} autoComplete="off" aria-label="Mensagem para o Granabô" placeholder="Escreva para o Granabô" value={msg} onChange={(e) => setMsg(e.target.value)} />
            <button type="submit" aria-label="Enviar mensagem"><Icone nome="enviar" /></button>
          </form>
        </div>
        <p className="chat-n">{sv('Conversa de exemplo, com uma conta fictícia.')}</p>
      </div>
    </div></section>
  );
}
