import { Fragment } from 'react';
import { FASE } from '@/lib/oferta-landing';
import { sv } from './pecas';

/** O hífen de "e-mail" não pode virar quebra de linha. */
const texto = (t: string) => sv(t).split('e-mail').map((parte, i) => <Fragment key={i}>{i > 0 && <span className="inteiro">e-mail</span>}{parte}</Fragment>);

const HOJE = FASE === 'hoje';

const ONDE: [string, string][] = [
  ['No Android', HOJE
    ? 'Baixe o aplicativo em granaponto.com.br/baixar e autorize a instalação quando o celular pedir. Em breve, também na Play Store.'
    : 'Instale o aplicativo pela Play Store e entre na sua conta.'],
  ['No iPhone', 'Abra o Grana. no navegador do celular e entre na sua conta.'],
  ['No computador', 'Abra no navegador e entre na mesma conta. O gasto que você anotou na rua já está lá.'],
];

/** O que acontece depois de assinar, em ordem. Cada frase tem apoio no aplicativo ou na página de download. */
export default function Entrega() {
  return (
    <section className="sec menta entrega"><div className="w entrega-in">
      <h2>{texto('Como você recebe o Grana. depois de assinar')}</h2>
      <ol className="passos">
        <li><h3>{texto('Assine com um e-mail que você usa')}</h3><p>{texto(HOJE
          ? 'É por ele que o Grana. liga a compra à sua conta.'
          : 'É por ele que o Grana. liga a compra à sua conta. No Android, você também pode assinar dentro do aplicativo, pela Play Store.')}</p></li>
        <li><h3>{texto('Entre com o mesmo e-mail')}</h3><p>{texto('Crie sua conta ou entre na que já tem. Conta nova pede uma confirmação por e-mail. Com o pagamento confirmado, o plano aparece nela.')}</p></li>
        <li><h3>{texto('Abra onde você estiver')}</h3>
          <dl>{ONDE.map(([onde, como]) => <div key={onde}><dt>{onde}</dt><dd>{texto(como)}</dd></div>)}</dl>
          <p className="fino">{texto(HOJE
            ? 'A foto da nota e os widgets ficam só no aplicativo de Android.'
            : 'A foto da nota, os widgets e a leitura das notificações do banco ficam só no aplicativo de Android.')}</p></li>
      </ol>
    </div></section>
  );
}
