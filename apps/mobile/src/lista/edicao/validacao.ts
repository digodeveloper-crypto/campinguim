// Conferência do que a pessoa digita ao editar a lista (feature 1.3; PRD E1-04). Mensagens em
// português simples, do arquivo de textos. Quem grava (`operacoes.ts`) confere de novo: o banco nunca
// recebe nome vazio, quantidade negativa ou fracionária, nem texto acima do limite.
import { t, textos } from '../../textos';

/** Limites da B4 (`docs/dados-locais.md`): nome até 120 letras, nota até 500. */
export const LIMITES_DA_EDICAO = { nome: 120, nota: 500, quantidadeMinima: 1, quantidadeMaxima: 999 } as const;

export type Conferido<T> = { ok: true; valor: T } | { ok: false; erro: string };

/** Nome do item: sem espaço nas pontas, de 1 a 120 letras. */
export function conferirNome(texto: string): Conferido<string> {
  const nome = texto.trim();
  if (nome === '') return { ok: false, erro: textos.item.erroNome };
  if (nome.length > LIMITES_DA_EDICAO.nome) return { ok: false, erro: t('item.erroNomeLongo', { max: LIMITES_DA_EDICAO.nome }) };
  return { ok: true, valor: nome };
}

/** Quantidade: número inteiro de 1 a 999 (negativa, fracionária ou fora da faixa é recusada). */
export function conferirQuantidade(valor: number): Conferido<number> {
  const { quantidadeMinima: min, quantidadeMaxima: max } = LIMITES_DA_EDICAO;
  if (!Number.isSafeInteger(valor) || valor < min || valor > max) return { ok: false, erro: t('item.erroQuantidade', { min, max }) };
  return { ok: true, valor };
}

/** Nota: texto em branco vira nulo (a nota some); até 500 letras. */
export function conferirNota(texto: string): Conferido<string | null> {
  const nota = texto.trim();
  if (nota.length > LIMITES_DA_EDICAO.nota) return { ok: false, erro: t('item.erroNota', { max: LIMITES_DA_EDICAO.nota }) };
  return { ok: true, valor: nota === '' ? null : nota };
}
