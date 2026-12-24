const TRACOS = {
  voz: 'M9 6A3 3 0 0 1 15 6V11A3 3 0 0 1 9 11ZM5 11A7 7 0 0 0 19 11M12 18V21M9 21H15',
  foto: 'M3 7H7L9 4H15L17 7H21V20H3ZM16 13A4 4 0 1 1 8 13 4 4 0 1 1 16 13Z',
  colar: 'M8 8H21V21H8ZM4 16H3V3H16V4',
  banco: 'M2 8 12 3 22 8ZM5 11V17M12 11V17M19 11V17M3 21H21',
  enviar: 'M4 4 21 12 4 20 7 12ZM7 12H21',
  expandir: 'M14 4H20V10M20 4 13.5 10.5M10 20H4V14M4 20 10.5 13.5',
  desce: 'M12 5V19M6 13 12 19 18 13',
  baixar: 'M12 4V15M7 10.5 12 15.5 17 10.5M5 20H19',
  ok: 'M5 12.5 10 17.5 19 7',
  menos: 'M6 12H18',
  tabela: 'M4 5H20V19H4ZM4 10H20M10 10V19M15 10V19',
  fechar: 'M6 6 18 18M18 6 6 18',
} as const;

export type NomeIcone = keyof typeof TRACOS;

export default function Icone({ nome, classe = 'ic' }: { nome: NomeIcone; classe?: string }) {
  return (
    <svg className={classe} aria-hidden="true" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.75" strokeLinecap="round" strokeLinejoin="round">
      <path d={TRACOS[nome]} />
    </svg>
  );
}
