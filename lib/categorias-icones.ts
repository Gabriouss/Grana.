import AsyncStorage from '@react-native-async-storage/async-storage';
import { lerTela } from './cache-de-tela';
import type { Category } from './types';

/* Ícone escolhido para cada categoria, disponível na hora para qualquer tela
   (21/12/2026). A linha do lançamento só traz o nome da categoria, então a
   memória responde por nome. No aparelho a escolha fica por id: renomear não
   perde o ícone e o disco não guarda nome nenhum depois de sair da conta.

   Enquanto o banco não tem a coluna `icon`, esta é a única cópia. Quando ela
   existir, o valor do banco manda e o do aparelho cobre só o que falta. */
const PREFIXO = 'grana:categorias:icones:';
type Linha = Pick<Category, 'id' | 'name' | 'user_id' | 'icon'>;

let dono: string | null = null;
let porId: Record<string, string> = {};
let porNome: ReadonlyMap<string, string> = new Map();
let leitura: Promise<void> | null = null;
const ouvintes = new Set<() => void>();

export const lerIconesCategoria = () => porNome;

export function assinarIconesCategoria(ouvinte: () => void): () => void {
  ouvintes.add(ouvinte);
  // Tela aberta antes de qualquer busca: a última lista do aparelho já serve.
  leitura ??= lerTela<Category[]>('categorias').then((guardado) => {
    if (guardado && dono === null) return sincronizarIconesCategoria(guardado.dados);
  });
  return () => { ouvintes.delete(ouvinte); };
}

function publicar(novo: Map<string, string>) {
  if (novo.size === porNome.size && [...novo].every(([nome, icone]) => porNome.get(nome) === icone)) return;
  porNome = novo;
  ouvintes.forEach((avisar) => avisar());
}

async function usarConta(userId: string) {
  if (dono === userId) return;
  let guardado: Record<string, string> = {};
  try {
    guardado = JSON.parse((await AsyncStorage.getItem(PREFIXO + userId)) ?? '{}');
  } catch (erro) {
    console.error('[categorias] leitura dos ícones falhou', erro);
  }
  // Duas leituras juntas: a primeira que terminou já pode ter recebido escolha nova.
  if (dono === userId) return;
  dono = userId;
  porId = guardado;
}

/** Recebe a lista de categorias da conta, do servidor ou do cache. */
export async function sincronizarIconesCategoria(lista: readonly Linha[]): Promise<void> {
  if (!lista.length) return;
  await usarConta(lista[0].user_id);
  publicar(new Map(lista.flatMap((c) => {
    const icone = c.icon ?? porId[c.id];
    return icone ? [[c.name, icone] as const] : [];
  })));
}

/** Aplica na hora a escolha feita ao criar ou editar, já com o nome novo. */
export async function guardarIconeCategoria(userId: string, id: string, nome: string, icone?: string | null, nomeAntigo = nome): Promise<void> {
  await usarConta(userId);
  const efetivo = icone ?? porNome.get(nomeAntigo);
  const novo = new Map(porNome);
  novo.delete(nomeAntigo);
  if (efetivo) novo.set(nome, efetivo);
  publicar(novo);
  if (!icone) return;
  porId = { ...porId, [id]: icone };
  try {
    await AsyncStorage.setItem(PREFIXO + userId, JSON.stringify(porId));
  } catch (erro) {
    console.error('[categorias] o ícone não foi guardado no aparelho', erro);
  }
}
