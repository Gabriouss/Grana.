import { Fragment } from 'react';

const FITAS = [
  { classe: 'a', itens: ['Fala e anotou', 'Foto da nota', 'Pix colado', 'Livre para gastar', 'Cofrinhos', 'Pergunta pro Granabô'] },
  { classe: 'b', itens: ['Sem planilha', 'Quanto posso gastar hoje?', 'Fatura sem susto', 'Contas no dia certo', 'Score de hábito', 'Celular e computador'] },
];
/** Voltas da lista dentro de cada grupo: o grupo precisa ser mais largo que a tela, também em monitor ultralargo. */
const VOLTAS = [0, 1, 2];

/**
 * Duas fitas cruzadas sobre a divisa entre a primeira tela e a segunda dobra, no lugar do antigo "Role para conhecer"
 * (pedido do Gabriel em 25/12/2026). O movimento é todo do CSS: cada trilha tem dois
 * grupos idênticos e anda até -50%, onde a cópia está exatamente no lugar do original.
 * O leitor de tela ouve cada lista uma vez só.
 */
export default function Fitas() {
  return (
    <section className="grana-fitas" aria-label="Recursos do Grana">
      {FITAS.map(({ classe, itens }) => (
        <div key={classe} className={`grana-fita grana-fita--${classe}`}>
          <div className="grana-fita__trilha">
            {[false, true].map((copia) => (
              <ul key={String(copia)} className="grana-fita__grupo" aria-hidden={copia || undefined}>
                {VOLTAS.map((v) => <Fragment key={v}>{itens.map((item) => <li key={item} aria-hidden={v > 0 || undefined}>{item}</li>)}</Fragment>)}
              </ul>
            ))}
          </div>
        </div>
      ))}
    </section>
  );
}
