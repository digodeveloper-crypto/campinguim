// Quando o "faltou" está disponível (PRD E1-09; SPEC, seção 7, "Durante a estadia": "Disponível a
// partir da data de ida"; decisões P15 e P35 D2). Puro: o relógio vem de fora, para o teste fixar o dia.
//
//   - viagem em `traveling` (a saída foi confirmada, 1.5): sempre;
//   - viagem em `packing` sem data de ida (RET-02): sempre, porque nada diz quando a estadia começa;
//   - viagem em `packing` com data de ida: a partir do dia da ida (hora local do aparelho);
//   - viagem em `planning` (lista ainda não gerada), `returning` e `closed`: não.
import type { Viagem } from '../dados/acesso/viagens';

export type SituacaoParaFaltou = Pick<Viagem, 'status' | 'start_date'>;

/** O dia de `agora` na hora local do aparelho, como `AAAA-MM-DD` (o formato de `start_date`). */
export function diaLocal(agora: Date): string {
  const dois = (n: number) => String(n).padStart(2, '0');
  return `${String(agora.getFullYear())}-${dois(agora.getMonth() + 1)}-${dois(agora.getDate())}`;
}

/** A viagem já saiu para o camping (P6: `traveling` e `returning`): a Lista deixa de ser a parada "Carregar" (P41). */
export function jaSaiu(status: string | null): boolean {
  return status === 'traveling' || status === 'returning';
}

export function faltouDisponivel(viagem: SituacaoParaFaltou, agora: Date = new Date()): boolean {
  if (viagem.status === 'traveling') return true;
  if (viagem.status !== 'packing') return false;
  if (!viagem.start_date) return true;
  return diaLocal(agora) >= viagem.start_date;
}
