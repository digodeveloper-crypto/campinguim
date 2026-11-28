// Para onde o app abre (raiz, SPEC §7 "Mapa do app" e NF-05) e como o Início ordena as viagens.
// Decisão P1 do piloto (27/11/2026):
//   - primeira vez, sem viagem: a abertura (mascote e "Começar", só na primeira vez; SPEC §7);
//   - depois, sem viagem: direto para "nova viagem";
//   - exatamente uma viagem em andamento (estado diferente de `closed`): direto nela, com caminho de
//     volta ao Início;
//   - nos outros casos: o Início, com a em andamento em destaque e as demais abaixo.
import type { Viagem } from '../dados/acesso/viagens';

/** Marca de "abertura já mostrada" em `estado_local` (só deste aparelho, nunca sincroniza). */
export const CHAVE_ABERTURA_VISTA = 'abertura_vista';

export type DestinoDaRaiz = { tela: 'abertura' } | { tela: 'nova' } | { tela: 'inicio' } | { tela: 'viagem'; id: string };

export function emAndamento(v: Pick<Viagem, 'status'>): boolean {
  return v.status !== 'closed';
}

export function destinoDaRaiz(viagens: readonly Pick<Viagem, 'id' | 'status'>[], aberturaVista: boolean): DestinoDaRaiz {
  if (viagens.length === 0) return aberturaVista ? { tela: 'nova' } : { tela: 'abertura' };
  const andamento = viagens.filter(emAndamento);
  const unica = andamento.length === 1 ? andamento[0] : undefined;
  return unica ? { tela: 'viagem', id: unica.id } : { tela: 'inicio' };
}

/** Um passo de navegação da raiz, para o roteador da árvore (`useRouter`). */
export type PassoDaRaiz = { acao: 'replace' | 'push'; href: string };

/** Como a raiz chega a cada destino. A viagem em andamento abre com o Início por baixo: "Voltar" leva a ele. */
export function passosDaRaiz(destino: DestinoDaRaiz): PassoDaRaiz[] {
  if (destino.tela === 'abertura') return [{ acao: 'replace', href: '/abertura' }];
  if (destino.tela === 'nova') return [{ acao: 'replace', href: '/viagem/nova' }];
  if (destino.tela === 'inicio') return [{ acao: 'replace', href: '/inicio' }];
  return [
    { acao: 'replace', href: '/inicio' },
    { acao: 'push', href: `/viagem/${destino.id}` },
  ];
}

/**
 * As viagens do Início: a em andamento mais recente em destaque; as demais (outras em andamento,
 * depois as encerradas), da mais nova para a mais antiga.
 */
export function viagensDoInicio<V extends Pick<Viagem, 'id' | 'status' | 'created_at'>>(viagens: readonly V[]): { destaque: V | null; demais: V[] } {
  const maisNova = (a: V, b: V) => (b.created_at ?? '').localeCompare(a.created_at ?? '') || a.id.localeCompare(b.id);
  const andamento = viagens.filter(emAndamento).sort(maisNova);
  const encerradas = viagens.filter((v) => !emAndamento(v)).sort(maisNova);
  const [destaque = null, ...outras] = andamento;
  return { destaque, demais: [...outras, ...encerradas] };
}
