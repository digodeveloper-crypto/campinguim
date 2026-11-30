// Regras puras dos lembretes locais (SPEC §10; PRD E1-08, RET-02, RET-04): quais avisos uma viagem
// tem, quando e com que texto. Sem tela, sem banco e sem o sistema de avisos: o motor (`motor.ts`)
// lê a viagem e entrega aqui; os testes injetam o relógio.
import type { PropriedadesDe } from '@campinguim/core/eventos';

import { t, textos } from '../textos';
import { HORARIOS } from './configuracao';

/** Tipo do aviso, o mesmo do evento `notification_opened` (catálogo da B6). */
export type TipoDeAviso = PropriedadesDe<'notification_opened'>['kind'];

/** Os tipos que este motor agenda na 0.1.0 (P19). A 1.8 acrescenta `return_checklist` e `dry_tent`. */
export const TIPOS_DA_VIAGEM = ['pack_reminder', 'eve_reminder'] as const satisfies readonly TipoDeAviso[];

/** O que o motor precisa saber da viagem. Datas locais, sem hora (`YYYY-MM-DD`, SPEC §3). */
export type ViagemDoLembrete = {
  id: string;
  name: string | null;
  start_date: string | null;
  deleted_at: string | null;
  /** `trip.status`. Depois da saída (`traveling` em diante) os avisos de antes da viagem somem (1.5). */
  status?: string | null;
};

export type SituacaoDaViagem = {
  viagem: ViagemDoLembrete;
  /** Itens `todo` da lista (1.2, `contarItensASeparar`). */
  itensASeparar: number;
  /** A chave "lembretes de viagem" dos Ajustes (NF-06, RET-08). */
  ligados: boolean;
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

/**
 * Os avisos que a viagem deve ter agora, em ordem de disparo.
 *   - sem data, apagada ou com os lembretes desligados: nenhum (RET-02, NF-06);
 *   - viagem que já saiu (`trip.status` diferente de `planning` e `packing`): nenhum aviso de antes da
 *     viagem, nem o de 3 dias nem a véspera (1.5, decisão P33);
 *   - "Faltam 3 dias": 3 dias antes, às 19h, só com itens a separar (RET-04);
 *   - véspera: dia anterior, às 18h (E1-08);
 *   - horário que já passou não entra, sem aviso (decisão P19).
 */
export function planejarLembretes(situacao: SituacaoDaViagem, agora: number): LembretePlanejado[] {
  const { viagem, itensASeparar, ligados } = situacao;
  if (!ligados || viagem.deleted_at !== null || !viagem.start_date) return [];
  if (viagem.status && !ANTES_DA_SAIDA.includes(viagem.status)) return [];
  const titulo = viagem.name?.trim() || textos.app.nome;
  const url = `/viagem/${viagem.id}`;
  const planejados: LembretePlanejado[] = [];

  const faltam = HORARIOS.faltamItens;
  const quandoFaltam = instanteAntesDe(viagem.start_date, faltam.diasAntesDaIda, faltam.hora, faltam.minuto);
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
  const quandoVespera = instanteAntesDe(viagem.start_date, vespera.diasAntesDaIda, vespera.hora, vespera.minuto);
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

  return planejados.filter((l) => l.quando > agora);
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
