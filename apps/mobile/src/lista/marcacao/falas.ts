// As frases do progresso da lista (feature 1.4), puras para o teste rodar no Node: o que falta para o
// carro e o nome falado do progresso total. Tom do DESIGN.md 10: "Faltam {n} para o carro.".
import { jaSaiu } from '../../estadia/disponibilidade';
import { t, textos } from '../../textos';
import type { Progresso } from './progresso';

/**
 * "Faltam 3 para o carro.", "Falta 1 para o carro." ou "Tudo no carro. Parada 2 concluída."; depois da
 * saída (P41) a frase é a da estadia, porque "para o carro" e "Parada 2" já ficaram para trás; com a volta
 * concluída (P45), a da volta, que leva a "Em casa".
 */
export function textoDoQueFalta(p: Progresso, status: string | null = null, voltaConcluida = false): string {
  if (status === 'returning' && voltaConcluida) return textos.lista.voltaConcluida;
  if (jaSaiu(status)) return textos.lista.naEstadia;
  return p.completo ? textos.lista.completo : t('lista.faltam', { n: p.faltam });
}

/** O nome falado do progresso total: "Progresso da lista: 12 de 75 no carro. Faltam 63 para o carro." */
export function progressoFalado(p: Progresso, status: string | null = null, voltaConcluida = false): string {
  return t('lista.progressoFalado', { progresso: t('lista.progressoNoCarro', { feitos: p.feitos, total: p.total }), resto: textoDoQueFalta(p, status, voltaConcluida) });
}
