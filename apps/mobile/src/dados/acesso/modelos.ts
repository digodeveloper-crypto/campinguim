import { identificador, textoObrigatorio, ValorInvalido } from '../valores';
import type { ContextoDeAcesso } from './contexto';

// Modelos de lista (feature 1.10; PRD E1-12; decisões P18 e P44 do piloto): tabela só do aparelho
// (`modelo`, migração 4 de `migracoes.ts`), sem sincronização na 0.1.0. Aqui só se grava e lê, com os
// valores conferidos; o que vai dentro de `respostas` e `itens` (JSON) é do app (`src/repetir/modelo.ts`).
// Sem limite de quantidade na 0.1.0 (o limite da versão gratuita, PRD §18, fica para o responsável).

export type Modelo = {
  id: string;
  nome: string;
  /** JSON das respostas da viagem, sem data. */
  respostas: string;
  /** JSON dos ajustes da lista (itens manuais, quantidades editadas, removidos), sem estados. */
  itens: string;
  criado_em: string;
  atualizado_em: string;
};

export type NovoModelo = { nome: string; respostas: string; itens: string };

/** O nome do modelo cabe numa linha de lista: até 120 letras, como o nome do item (B4). */
export const TAMANHO_MAXIMO_DO_NOME = 120;

function nomeDoModelo(valor: unknown): string {
  const nome = textoObrigatorio('nome', valor);
  if (nome.length > TAMANHO_MAXIMO_DO_NOME) throw new ValorInvalido('nome', `mais de ${String(TAMANHO_MAXIMO_DO_NOME)} letras`);
  return nome;
}

function json(campo: string, valor: unknown): string {
  if (typeof valor !== 'string') throw new ValorInvalido(campo, 'esperado texto JSON');
  try {
    JSON.parse(valor);
  } catch {
    throw new ValorInvalido(campo, 'JSON inválido');
  }
  return valor;
}

/** Grava um modelo novo. Devolve o `id`. */
export async function criarModelo(ctx: ContextoDeAcesso, novo: NovoModelo): Promise<string> {
  const id = identificador('id', ctx.gerarId());
  const agora = ctx.agora();
  await ctx.db.execute('insert into modelo (id, nome, respostas, itens, criado_em, atualizado_em) values (?, ?, ?, ?, ?, ?)', [
    id,
    nomeDoModelo(novo.nome),
    json('respostas', novo.respostas),
    json('itens', novo.itens),
    agora,
    agora,
  ]);
  return id;
}

/** Os modelos do aparelho, do mais novo para o mais antigo. */
export function listarModelos(ctx: ContextoDeAcesso): Promise<Modelo[]> {
  return ctx.db.getAll<Modelo>('select * from modelo order by criado_em desc, id');
}

export function obterModelo(ctx: ContextoDeAcesso, id: string): Promise<Modelo | null> {
  return ctx.db.getOptional<Modelo>('select * from modelo where id = ?', [id]);
}

/** Troca o nome. Devolve false se o modelo não existe ou o nome é o mesmo. */
export async function renomearModelo(ctx: ContextoDeAcesso, id: string, nome: string): Promise<boolean> {
  const novo = nomeDoModelo(nome);
  return ctx.db.writeTransaction(async (tx) => {
    const atual = await tx.getOptional<{ nome: string }>('select nome from modelo where id = ?', [id]);
    if (!atual || atual.nome === novo) return false;
    await tx.execute('update modelo set nome = ?, atualizado_em = ? where id = ?', [novo, ctx.agora(), id]);
    return true;
  });
}

/** Apaga o modelo (some de vez: é só do aparelho). Devolve false se ele não existia. */
export async function apagarModelo(ctx: ContextoDeAcesso, id: string): Promise<boolean> {
  return ctx.db.writeTransaction(async (tx) => {
    const atual = await tx.getOptional<{ id: string }>('select id from modelo where id = ?', [id]);
    if (!atual) return false;
    await tx.execute('delete from modelo where id = ?', [id]);
    return true;
  });
}
