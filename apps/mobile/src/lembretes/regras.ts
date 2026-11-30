// Regras puras dos lembretes locais (SPEC §10; PRD E1-08, RET-02, RET-04): quais avisos uma viagem
// tem, quando e com que texto. Sem tela, sem banco e sem o sistema de avisos: o motor (`motor.ts`)
// lê a viagem e entrega aqui; os testes injetam o relógio.
import type { PropriedadesDe } from '@campinguim/core/eventos';

import { t, textos } from '../textos';
import { HORARIOS } from './configuracao';

/** Tipo do aviso, o mesmo do evento `notification_opened` (catálogo da B6). */
export type TipoDeAviso = PropriedadesDe<'notification_opened'>['kind'];

/**
 * Os tipos que este motor agenda na 0.1.0 (P19): os dois antes da viagem (1.6) e os dois da volta (1.8,
 * E1-10): `return_checklist` ("Antes de sair", último dia, 8h) e `dry_tent` ("A barraca já secou?").
 */
export const TIPOS_DA_VIAGEM = ['pack_reminder', 'eve_reminder', 'return_checklist', 'dry_tent'] as const satisfies readonly TipoDeAviso[];

/** O que o motor precisa saber da viagem. Datas locais, sem hora (`YYYY-MM-DD`, SPEC §3). */
export type ViagemDoLembrete = {
  id: string;
  name: string | null;
  start_date: string | null;
  /** Último dia da viagem (1.8: "Antes de sair", às 8h). Sem ele, esse aviso não existe. */
  end_date?: string | null;
  deleted_at: string | null;
  /** `trip.status`. Depois da saída (`traveling` em diante) os avisos de antes da viagem somem (1.5). */
  status?: string | null;
};

/** O que o motor sabe da volta (1.8, E1-10; `src/volta/estado.ts`). Sem ela, a viagem não tem os avisos da volta. */
export type SituacaoDaVolta = {
  /** A pessoa concluiu o checklist da volta. */
  concluida: boolean;
  /** O dia da volta (`YYYY-MM-DD`): o último dos dois, o fim da viagem e o dia em que a volta foi aberta. */
  diaDaVolta: string | null;
  /** Itens com "secar ou lavar em casa" (`dry_at_home` ou `wash_at_home`), sem os removidos nem os "faltou". */
  itensParaSecar: number;
};

export type SituacaoDaViagem = {
  viagem: ViagemDoLembrete;
  /** Itens `todo` da lista (1.2, `contarItensASeparar`). */
  itensASeparar: number;
  /** A chave "lembretes de viagem" dos Ajustes (NF-06, RET-08). */
  ligados: boolean;
  /** A volta (1.8). Omitida, é como uma volta ainda não aberta. */
  volta?: SituacaoDaVolta;
};

/** Um aviso que deve existir no sistema. `id` é determinístico: `<trip_id>:<kind>`. */
export type LembretePlanejado = {
  id: string;
  tripId: string;
  tipo: TipoDeAviso;
  /** Instante do disparo, em milissegundos (relógio do aparelho, hora local). */
  quando: number;
  titulo: string;
  corpo: string;
  /** Tela que o toque abre (SPEC §10: "não o início do app"). */
  url: string;
};

export const idDoLembrete = (tripId: string, tipo: TipoDeAviso): string => `${tripId}:${tipo}`;

/** A viagem dona do aviso, lida do id (`<trip_id>:<kind>`); nulo se o id não é deste motor. */
export function viagemDoId(id: string): string | null {
  const i = id.lastIndexOf(':');
  if (i <= 0) return null;
  return (TIPOS_DA_VIAGEM as readonly string[]).includes(id.slice(i + 1)) ? id.slice(0, i) : null;
}

const DATA = /^(\d{4})-(\d{2})-(\d{2})$/;

/**
 * O instante local de `dias` antes da data (`YYYY-MM-DD`), na hora dada. Usa o calendário do
 * aparelho: virada de mês, de ano e de horário de verão saem certas. Data inválida: nulo.
 */
export function instanteAntesDe(data: string, dias: number, hora: number, minuto: number): number | null {
  const m = DATA.exec(data);
  if (!m) return null;
  const [ano, mes, dia] = [Number(m[1]), Number(m[2]), Number(m[3])];
  const base = new Date(ano, mes - 1, dia);
  if (base.getFullYear() !== ano || base.getMonth() !== mes - 1 || base.getDate() !== dia) return null;
  return new Date(ano, mes - 1, dia - dias, hora, minuto, 0, 0).getTime();
}

/** Os estados em que a viagem ainda não saiu: só neles valem os avisos de antes da viagem. */
const ANTES_DA_SAIDA: readonly string[] = ['planning', 'packing'];

/** O instante local de `dias` depois da data (`YYYY-MM-DD`), na hora dada. Data inválida: nulo. */
export const instanteDepoisDe = (data: string, dias: number, hora: number, minuto: number): number | null => instanteAntesDe(data, -dias, hora, minuto);

/**
 * Os avisos que a viagem deve ter agora, em ordem de disparo.
 *   - apagada ou com os lembretes desligados: nenhum (NF-06);
 *   - sem data de ida, nenhum aviso de antes da viagem (RET-02);
 *   - viagem que já saiu (`trip.status` diferente de `planning` e `packing`): nenhum aviso de antes da
 *     viagem, nem o de 3 dias nem a véspera (1.5, decisão P33); os avisos da volta seguem valendo;
 *   - "Faltam 3 dias": 3 dias antes, às 19h, só com itens a separar (RET-04);
 *   - véspera: dia anterior, às 18h (E1-08);
 *   - volta (1.8, E1-10): "Antes de sair", no último dia, às 8h, só com data e enquanto a volta não
 *     foi concluída; "A barraca já secou?", 2 dias depois da volta, às 18h, se houver item para secar
 *     (vale também sem data: a volta é o dia em que o checklist abriu);
 *   - horário que já passou não entra, sem aviso (decisão P19).
 */
export function planejarLembretes(situacao: SituacaoDaViagem, agora: number): LembretePlanejado[] {
  const { viagem, itensASeparar, ligados } = situacao;
  if (!ligados || viagem.deleted_at !== null) return [];
  const jaSaiu = !!viagem.status && !ANTES_DA_SAIDA.includes(viagem.status);
  const titulo = viagem.name?.trim() || textos.app.nome;
  const url = `/viagem/${viagem.id}`;
  const planejados: LembretePlanejado[] = [];
  const volta = situacao.volta ?? { concluida: false, diaDaVolta: null, itensParaSecar: 0 };

  const faltam = HORARIOS.faltamItens;
  const quandoFaltam = viagem.start_date && !jaSaiu ? instanteAntesDe(viagem.start_date, faltam.diasAntesDaIda, faltam.hora, faltam.minuto) : null;
  if (quandoFaltam !== null && itensASeparar > 0) {
    planejados.push({
      id: idDoLembrete(viagem.id, 'pack_reminder'),
      tripId: viagem.id,
      tipo: 'pack_reminder',
      quando: quandoFaltam,
      titulo,
      corpo: t('notificacoes.faltamItens', { n: itensASeparar }),
      url,
    });
  }

  const vespera = HORARIOS.vespera;
  const quandoVespera = viagem.start_date && !jaSaiu ? instanteAntesDe(viagem.start_date, vespera.diasAntesDaIda, vespera.hora, vespera.minuto) : null;
  if (quandoVespera !== null) {
    planejados.push({
      id: idDoLembrete(viagem.id, 'eve_reminder'),
      tripId: viagem.id,
      tipo: 'eve_reminder',
      quando: quandoVespera,
      titulo,
      corpo: textos.notificacoes.vespera,
      url,
    });
  }

  const aoSair = HORARIOS.checklistDaVolta;
  const quandoVolta = viagem.start_date && viagem.end_date ? instanteDepoisDe(viagem.end_date, aoSair.diasDepoisDoFim, aoSair.hora, aoSair.minuto) : null;
  if (quandoVolta !== null && !volta.concluida) {
    planejados.push({
      id: idDoLembrete(viagem.id, 'return_checklist'),
      tripId: viagem.id,
      tipo: 'return_checklist',
      quando: quandoVolta,
      titulo,
      corpo: textos.notificacoes.checklistDaVolta,
      url,
    });
  }

  const secar = HORARIOS.secarABarraca;
  const quandoSecar = volta.diaDaVolta ? instanteDepoisDe(volta.diaDaVolta, secar.diasDepoisDaVolta, secar.hora, secar.minuto) : null;
  if (quandoSecar !== null && volta.itensParaSecar > 0) {
    planejados.push({
      id: idDoLembrete(viagem.id, 'dry_tent'),
      tripId: viagem.id,
      tipo: 'dry_tent',
      quando: quandoSecar,
      titulo,
      corpo: textos.notificacoes.secarABarraca,
      url,
    });
  }

  return planejados.filter((l) => l.quando > agora).sort((a, b) => a.quando - b.quando);
}

/** Os dados que vão junto do aviso agendado (lidos de volta na conferência e no toque). */
export type DadosDoAviso = { origem: 'lembrete-de-viagem'; tripId: string; tipo: TipoDeAviso; quando: number; url: string };

export function dadosDoAviso(l: LembretePlanejado): DadosDoAviso {
  return { origem: 'lembrete-de-viagem', tripId: l.tripId, tipo: l.tipo, quando: l.quando, url: l.url };
}

/** Lê os dados de um aviso tocado ou agendado; nulo se não é um lembrete de viagem deste motor. */
export function lerDadosDoAviso(dados: unknown): DadosDoAviso | null {
  if (typeof dados !== 'object' || dados === null) return null;
  const d = dados as Record<string, unknown>;
  if (d.origem !== 'lembrete-de-viagem') return null;
  if (typeof d.tripId !== 'string' || typeof d.url !== 'string' || typeof d.quando !== 'number') return null;
  if (!(TIPOS_DA_VIAGEM as readonly unknown[]).includes(d.tipo)) return null;
  if (d.url !== `/viagem/${d.tripId}`) return null;
  return { origem: 'lembrete-de-viagem', tripId: d.tripId, tipo: d.tipo as TipoDeAviso, quando: d.quando, url: d.url };
}
