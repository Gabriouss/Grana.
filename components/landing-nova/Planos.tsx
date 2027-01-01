import type { CSSProperties, MouseEvent, ReactNode } from 'react';
import { atribuirCampanha, consentimentoMarketingAtual } from '@/lib/consentimento-marketing';
import { COMPRA_WEB, FASE, GRATIS_HOJE, MOSTRAR_PRECO, URL_PLAY_STORE, VALORES, type PlanoWeb } from '@/lib/oferta-landing';
import Icone from './Icone';
import { Granabo, Sanfona, sv } from './pecas';

const HOJE = FASE === 'hoje';

/** Navegador de dentro do Instagram e do Facebook: aba nova costuma se perder ali. */
const NAVEGADOR_EMBUTIDO = /Instagram|FBAN|FBAV/;

function Assinar({ plano }: { plano: PlanoWeb }) {
  const url = COMPRA_WEB[plano];
  const ir = (e: MouseEvent<HTMLAnchorElement>) => {
    // A campanha entra no endereço só na hora do clique, e só com a medição permitida.
    const link = e.currentTarget;
    link.href = atribuirCampanha(url, window.location.search, consentimentoMarketingAtual());
    window.dispatchEvent(new CustomEvent('grana:checkout-marketing', { detail: plano }));
    if (NAVEGADOR_EMBUTIDO.test(navigator.userAgent)) {
      e.preventDefault();
      const destino = link.href;
      setTimeout(() => window.location.assign(destino), 400); // tempo de a medição sair
    }
  };
  return <a className="btn" href={url} target="_blank" rel="noopener" aria-label={`Assinar pela web, plano ${plano}`} onClick={ir}>Assinar pela web</a>;
}

function BaixarNaLoja({ vazado = false }: { vazado?: boolean }) {
  if (HOJE || !URL_PLAY_STORE) return null;
  return <a className={vazado ? 'btn vaz' : 'btn'} href={URL_PLAY_STORE} target="_blank" rel="noopener"><Icone nome="baixar" />Baixar na Play Store</a>;
}

const Tem = ({ itens, nao = [] }: { itens: string[]; nao?: string[] }) => (
  <ul className="tem">
    {itens.map((t) => <li key={t}><Icone nome="ok" /><span>{sv(t)}</span></li>)}
    {nao.map((t) => <li key={t} className="nao-tem"><Icone nome="menos" /><span>{sv(t)}</span></li>)}
  </ul>
);

const MEDIDAS = ['Falas por mês', 'Perguntas ao Granabô', 'Fotos de nota', 'Relatórios em PDF'];
const Medidas = ({ valores }: { valores: [string, number][] }) => (
  <ul className="med">
    {valores.map(([v, pct], i) => (
      <li key={MEDIDAS[i]}><span>{sv(MEDIDAS[i])}</span><b>{v}</b><span className="trilho" aria-hidden="true"><i style={{ '--v': `${pct}%` } as CSSProperties} /></span></li>
    ))}
  </ul>
);

/** Regra permanente do autor: o R$ fica colado ao número, sem espaço. */
const reais = (v: number) => `R$${v.toFixed(2).replace('.', ',')}`;

const MESES: Record<PlanoWeb, number> = { mensal: 1, semestral: 6, anual: 12 };
const centavos = (v: number) => Math.round(v * 100) / 100;

/** Tudo sai de `VALORES`: o valor por mês e a economia nunca ficam diferentes do que é cobrado. */
const porMes = (plano: PlanoWeb) => {
  const total = VALORES[plano];
  return MOSTRAR_PRECO && total !== undefined ? centavos(total / MESES[plano]) : null;
};
const economia = (plano: PlanoWeb) => {
  const total = VALORES[plano];
  return MOSTRAR_PRECO && total !== undefined && VALORES.mensal !== undefined ? centavos(VALORES.mensal * MESES[plano] - total) : null;
};

/** O valor por mês em destaque e, colado nele, o total cobrado de uma vez (decisão do autor, 01/01/2027). */
function Valor({ plano, cobranca }: { plano: PlanoWeb; cobranca?: string }) {
  const mes = porMes(plano);
  const total = VALORES[plano];
  if (mes === null || total === undefined) return null;
  return (
    <>
      <div className="valor"><span>{reais(mes)}</span><small>por mês</small></div>
      {cobranca && <p className="total">{sv(`${reais(total)} à vista, ${cobranca}`)}</p>}
    </>
  );
}

const ECONOMIA_ANUAL = economia('anual');
const ECONOMIA_SEMESTRAL = economia('semestral');

const NA_ASSINATURA = ['Voz, foto da nota e Pix colado', 'Perguntas pro Granabô', 'Cartões, carteiras e cofrinhos', 'Importação de extrato e relatório em PDF', 'Widgets na tela inicial, no Android'];
const NO_SEMESTRAL = ['5 cartões, 3 carteiras e 5 cofrinhos', '15 importações de extrato por mês', 'Widgets na tela inicial', 'Notificações do banco'];

function Saidas({ plano, ios }: { plano: PlanoWeb; ios: boolean }) {
  return (
    <div className="saidas">
      <Assinar plano={plano} />
      {HOJE ? !ios && <p className="loja">{sv('Em breve, também na Play Store')}</p> : !ios && <div className="saidas"><BaixarNaLoja vazado /></div>}
    </div>
  );
}

const NAO_TEM = <><span className="nao" aria-hidden="true">–</span><span className="sr">não tem</span></>;
const SIM = <><Icone nome="ok" /><span className="sr">sim</span></>;
const LINHAS: [string, ReactNode, ReactNode, ReactNode, ReactNode][] = [
  ['Falas por mês', '15', '90', '130', '170'],
  ['Perguntas ao Granabô por mês', '5', '50', '100', '200'],
  ['Fotos de nota por mês', '10', '25', '60', '150'],
  ['Importações de extrato por mês', <>1 <small>no total</small></>, '5', '15', '40'],
  ['Relatórios em PDF por mês', NAO_TEM, NAO_TEM, '5', '20'],
  ['Cartões', '1', '2', '5', '10'],
  ['Carteiras', '1', '1', '3', '5'],
  ['Cofrinhos', '1', '2', '5', '15'],
  ['Widgets na tela inicial', NAO_TEM, NAO_TEM, SIM, SIM],
  ['Notificações do banco', NAO_TEM, NAO_TEM, SIM, SIM],
];

function LadoALado() {
  const preco = (plano: PlanoWeb) => {
    const mes = porMes(plano);
    const total = VALORES[plano];
    if (mes === null || total === undefined) return null;
    return <>{reais(mes)}{MESES[plano] > 1 && <small>{reais(total)} à vista</small>}</>;
  };
  // Só com os três valores: meia linha de preço confunde.
  const precos = porMes('mensal') !== null && porMes('semestral') !== null && porMes('anual') !== null;
  const rotuloAbrir = sv(HOJE ? 'Comparar os planos do lançamento' : 'Ver tudo lado a lado');
  const rotuloFechar = sv('Fechar a comparação');
  return (
    <Sanfona
      classe="lado"
      gatilho={(aberto) => (
        <span className="lado-b">
          <span className="l-rot" key={aberto ? 'fe' : 'ab'}>{aberto ? rotuloFechar : rotuloAbrir}</span>
        </span>
      )}
    >
      {HOJE && <p className="lado-n"><b>{sv('Estes são os planos que chegam com o app na Play Store.')}</b> {sv('Quem assina hoje, em qualquer plano, usa voz, foto da nota, Pix colado, Granabô, importação de extrato, relatório em PDF e widgets. As notificações do banco ainda vão chegar.')}</p>}
      <table>
        <thead><tr><th><span className="sr">Recurso</span></th><th scope="col">Grátis</th><th scope="col">Mensal</th><th scope="col">Semestral</th><th scope="col" className="an">Anual</th></tr></thead>
        <tbody>
          {precos && <tr className="preco"><th scope="row">{sv('Preço por mês hoje, pela web')}</th><td><div><small>Em breve</small></div></td><td><div>{preco('mensal')}</div></td><td><div>{preco('semestral')}</div></td><td className="an"><div>{preco('anual')}</div></td></tr>}
          {LINHAS.map(([nome, gratis, mensal, semestral, anual]) => (
            <tr key={nome}><th scope="row">{sv(nome)}</th><td><div>{gratis}</div></td><td><div>{mensal}</div></td><td><div>{semestral}</div></td><td className="an"><div>{anual}</div></td></tr>
          ))}
        </tbody>
      </table>
    </Sanfona>
  );
}

export default function Planos({ ios }: { ios: boolean }) {
  return (
    <section className="sec planos" id="planos" tabIndex={-1}><div className="w">
      <div className="planos-t">
        <h2>{sv(HOJE ? 'O Grana. inteiro, em qualquer um dos três planos.' : ios ? 'Escolhe pelo tanto que você usa.' : 'Começa grátis. Cresce quando fizer sentido.')}</h2>
        {HOJE && <p className="lead">{sv('Hoje, os três liberam os mesmos recursos. Muda o jeito de pagar.')}</p>}
        <p className="lead">{sv(ios ? 'No iPhone, você usa pela web. O plano fica na sua conta e vale no computador também.' : 'O plano fica na sua conta e vale no celular e no computador.')}</p>
      </div>
      {!ios && (!HOJE || GRATIS_HOJE === 'destaque') && (
        <div className="gratis-f">
          <div>
            <h3>{sv(HOJE ? 'Grátis, junto com a Play Store' : 'Grátis, pra sentir a diferença')}</h3>
            <p>{sv(HOJE ? 'Quando o app chegar à loja, vai dar pra começar sem pagar, com limites por mês.' : '15 falas, 5 perguntas ao Granabô e 10 fotos de nota por mês, com 1 cartão, 1 carteira e 1 cofrinho.')}</p>
          </div>
          <div>{HOJE ? <span className="breve">{sv('Em breve')}</span> : <BaixarNaLoja />}</div>
        </div>
      )}
      {/* `precos` é o ponto que a medição já observa, e onde caem os links antigos. */}
      <div className="ofertas" id="precos">
        <div className="oferta">
          <h3>Mensal</h3><p>{sv('Pra ir mês a mês, sem compromisso longo.')}</p>
          <Valor plano="mensal" />
          {HOJE ? <Tem itens={NA_ASSINATURA} /> : <><Medidas valores={[['90', 53], ['50', 25], ['25', 17], ['–', 0]]} /><Tem itens={['2 cartões, 1 carteira e 2 cofrinhos', '5 importações de extrato por mês']} nao={['Widgets na tela inicial', 'Notificações do banco']} /></>}
          <Saidas plano="mensal" ios={ios} />
        </div>
        <div className="oferta an">
          <Granabo pose="feliz" classe="espia" lado={768} />
          <span className="selo">{HOJE ? (ECONOMIA_ANUAL ? `Economize ${reais(ECONOMIA_ANUAL)}` : sv('Pro ano todo')) : sv('O maior espaço em tudo')}</span>
          <h3>Anual</h3><p>{sv('Pra quem quer o ano inteiro resolvido de uma vez.')}</p>
          <Valor plano="anual" cobranca="uma vez por ano" />
          {ECONOMIA_ANUAL && <p className="conta">{sv('A economia é em relação a 12\u00a0meses no mensal.')}</p>}
          {HOJE ? <Tem itens={NA_ASSINATURA} /> : <><Medidas valores={[['170', 100], ['200', 100], ['150', 100], ['20', 100]]} /><Tem itens={['10 cartões, 5 carteiras e 15 cofrinhos', '40 importações de extrato por mês', 'Widgets na tela inicial', 'Notificações do banco']} /></>}
          <Saidas plano="anual" ios={ios} />
        </div>
        <div className="oferta">
          <h3>Semestral</h3><p>{sv('Pra quem quer seis meses pra pegar o hábito.')}</p>
          <Valor plano="semestral" cobranca="a cada 6 meses" />
          {ECONOMIA_SEMESTRAL && <p className="conta">{sv(`Economia de ${reais(ECONOMIA_SEMESTRAL)} em relação a 6\u00a0meses no mensal.`)}</p>}
          {HOJE ? <Tem itens={NA_ASSINATURA} /> : <><Medidas valores={[['130', 76], ['100', 50], ['60', 40], ['5', 25]]} /><Tem itens={NO_SEMESTRAL} /></>}
          {HOJE ? <Saidas plano="semestral" ios={ios} /> : !ios && <div className="saidas"><BaixarNaLoja vazado /></div>}
        </div>
      </div>
      {HOJE && !ios && GRATIS_HOJE === 'discreto' && <p className="gratis-d">{sv('Quando o app chegar à Play Store, vai ter também um plano grátis, com limites por mês.')}</p>}
      <LadoALado />
      <p className="planos-r">{sv(HOJE
        ? 'O acesso fica na sua conta logo depois do pagamento. A foto da nota e os widgets ficam no app de Android, que hoje você baixa pelo nosso site e, em breve, pela Play Store.'
        : 'Pela web, o acesso fica na sua conta logo depois do pagamento. No Android, dá pra assinar dentro do app, pela Play Store. Foto da nota, widgets e notificações do banco ficam no app de Android.')}</p>
    </div></section>
  );
}
