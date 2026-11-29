// As frases do checklist da volta (feature 1.8), puras para o teste rodar no Node: o que falta conferir,
// o nome falado do progresso, o aviso de concluir com itens sem conferir e o nome falado da linha.
// Tom do DESIGN.md 10: verbo no presente, sem exclamação.
import { ESTADOS } from '../componentes/estados';
import { t, textos } from '../textos';
import { estadoNaTela, type Progresso } from './modelo';
import type { EstadoDaVolta } from '@campinguim/core';

/** "Faltam 3 para conferir.", "Falta 1 para conferir." ou "Tudo conferido." */
export function textoDoQueFalta(p: Progresso): string {
  return p.completo ? textos.volta.completo : t('volta.faltam', { n: p.faltam });
}

/** "12 de 68 conferidos". */
export const textoDoProgresso = (p: Progresso): string => t('volta.progressoConferidos', { feitos: p.conferidos, total: p.total });

/** O nome falado do progresso: "Progresso da volta: 12 de 68 conferidos. Faltam 56 para conferir." */
export function progressoFalado(p: Progresso): string {
  return t('volta.progressoFalado', { feitos: p.conferidos, total: p.total, resto: textoDoQueFalta(p) });
}

/** O aviso antes de concluir com itens sem conferir (P16: permitido, com aviso). */
export const avisoDeNaoConferidos = (n: number): string => t('volta.faltamConferir', { n });

/** O nome falado do item na volta: "Lanterna, 2, não conferido". */
export function nomeFaladoNaVolta(nome: string, quantidade: string, estado: EstadoDaVolta): string {
  return t('estados.falado', { nome, quantidade, estado: ESTADOS[estadoNaTela(estado)].falado });
}
