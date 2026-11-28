// Regras puras do formulário da viagem (feature 1.1; E1-01, E1-13, RET-02), sem tela e sem banco.
// O mesmo modelo serve à 1.2 (editar as respostas e recalcular) e à 1.10 (nova viagem a partir de
// outra): os valores iniciais entram por parâmetro (`respostasDaViagem`, `RESPOSTAS_PADRAO`).
//
// Decisões do responsável e do piloto (27/11/2026, cartão 1.1 e `00-decisoes-do-piloto.md`):
//   R1  padrões: 2 adultos, 0 adolescentes, 0 crianças, 0 menores de 5, 0 pets, clima ameno, sem
//       chuva. Tipo, noites (mínimo 1) e pessoas são obrigatórios. Viagem sem data é permitida.
//   R2  nome automático pelo destino e pela data ("Cunha, dez/2026"; "Cunha"; "Viagem sem data"),
//       sem campo de nome; a família se chama "Minha família".
//   P4  destino em texto livre (`trip.destination_name`); cidade estruturada só na 3.1.
//   P5  data de ida + noites; a volta é calculada. Data no passado é aceita sem aviso.
import type { PropriedadesDe } from '@campinguim/core/eventos';
import { formatarMesAno } from '@campinguim/core/formato';

import type { Familia, NovaPessoa, NovaViagem, Pessoa, Viagem } from '../dados/acesso/viagens';
import type { Clima, FaixaDeIdade, TipoDeViagem } from '../dados/valores';
import { t, textos } from '../textos';

/** As respostas do formulário, como a pessoa as vê (a data é o texto digitado, "18/12/2026"). */
export type RespostasDaViagem = {
  tipo: TipoDeViagem | null;
  noites: number;
  dataDeIda: string;
  adultos: number;
  adolescentes: number;
  criancas: number;
  menoresDe5: number;
  pets: number;
  clima: Clima;
  chuva: boolean;
  destino: string;
};

/** Viagem nova (R1). Tipo e noites começam sem resposta: são obrigatórios e não têm padrão. */
export const RESPOSTAS_PADRAO: RespostasDaViagem = {
  tipo: null,
  noites: 0,
  dataDeIda: '',
  adultos: 2,
  adolescentes: 0,
  criancas: 0,
  menoresDe5: 0,
  pets: 0,
  clima: 'mild',
  chuva: false,
  destino: '',
};

/** Limites dos contadores (sanidade, os mesmos do evento `trip_created`: noites até 365, pessoas até 999). */
export const LIMITES = { noites: 365, porFaixa: 99, pets: 99 } as const;

export type CampoComErro = 'tipo' | 'noites' | 'dataDeIda' | 'pessoas';
export type ErrosDoFormulario = Partial<Record<CampoComErro, string>>;

export type Validacao = { ok: true; viagem: NovaViagem } | { ok: false; erros: ErrosDoFormulario };

// ---- Datas ------------------------------------------------------------------------------------

const UM_DIA = 86_400_000;

function existe(ano: number, mes: number, dia: number): boolean {
  if (ano < 1900 || ano > 2999 || mes < 1 || mes > 12 || dia < 1) return false;
  return dia <= new Date(Date.UTC(ano, mes, 0)).getUTCDate();
}

/**
 * Lê a data digitada: "18/12/2026", "18-12-2026", "18.12.2026", "1/2/2027" ou "18122026".
 * Vazio dá `null` (viagem sem data, RET-02); texto que não é um dia do calendário dá `'invalida'`.
 * Devolve "AAAA-MM-DD" (dia sem hora e sem fuso, como o banco guarda).
 */
export function lerData(texto: string): string | null | 'invalida' {
  const limpo = texto.trim();
  if (limpo === '') return null;
  const m = /^(\d{1,2})[/.-](\d{1,2})[/.-](\d{4})$/.exec(limpo) ?? /^(\d{2})(\d{2})(\d{4})$/.exec(limpo);
  if (!m) return 'invalida';
  const [dia, mes, ano] = [Number(m[1]), Number(m[2]), Number(m[3])];
  if (!existe(ano, mes, dia)) return 'invalida';
  return `${String(ano)}-${String(mes).padStart(2, '0')}-${String(dia).padStart(2, '0')}`;
}

/** "2026-12-18" mais 2 noites dá "2026-12-20" (a volta, P5). */
export function somarDias(iso: string, dias: number): string {
  const [ano, mes, dia] = iso.split('-').map(Number) as [number, number, number];
  return new Date(Date.UTC(ano, mes - 1, dia) + dias * UM_DIA).toISOString().slice(0, 10);
}

/** "2026-12-18" vira "18/12/2026" (para pôr a data gravada de volta no campo). */
export function dataParaCampo(iso: string | null): string {
  if (!iso) return '';
  const [ano, mes, dia] = iso.split('-');
  return `${dia ?? ''}/${mes ?? ''}/${ano ?? ''}`;
}

// ---- Nome automático (R2) ---------------------------------------------------------------------

/** "Cunha, dez/2026"; sem data, "Cunha"; sem destino, "Viagem, dez/2026"; sem nada, "Viagem sem data". */
export function nomeAutomatico(destino: string | null, dataDeIda: string | null): string {
  const lugar = destino?.trim() || null;
  const mes = dataDeIda ? formatarMesAno(dataDeIda.slice(0, 7)) : null;
  if (lugar && mes) return t('viagem.nomeComDestinoEData', { destino: lugar, mes });
  if (lugar) return lugar;
  if (mes) return t('viagem.nomeSemDestino', { mes });
  return textos.viagem.nomeSemData;
}

// ---- Validação e conversão --------------------------------------------------------------------

export function totalDePessoas(r: Pick<RespostasDaViagem, 'adultos' | 'adolescentes' | 'criancas' | 'menoresDe5'>): number {
  return r.adultos + r.adolescentes + r.criancas + r.menoresDe5;
}

/** Uma pessoa por linha, na ordem das faixas (SPEC §3: as contagens derivam de `trip_person`). */
export function pessoasDasRespostas(r: RespostasDaViagem): NovaPessoa[] {
  const faixas: [FaixaDeIdade, number][] = [
    ['adult', r.adultos],
    ['teen', r.adolescentes],
    ['child', r.criancas],
    ['toddler', r.menoresDe5],
  ];
  // Sem nome por padrão: "sem nomes de crianças obrigatórios" (PRV-01).
  return faixas.flatMap(([age_band, n]) => Array.from({ length: n }, () => ({ age_band, label: null })));
}

/**
 * Confere as respostas e monta a viagem para `criarViagem`. Só tipo, noites e pessoas são
 * obrigatórios (E1-01); data e destino são opcionais (RET-02, E1-13).
 */
export function validar(r: RespostasDaViagem): Validacao {
  const erros: ErrosDoFormulario = {};
  const v = textos.criarViagem;
  if (r.tipo === null) erros.tipo = v.erroTipo;
  if (!Number.isInteger(r.noites) || r.noites < 1 || r.noites > LIMITES.noites) erros.noites = v.erroNoites;
  const pessoas = totalDePessoas(r);
  if (pessoas < 1) erros.pessoas = v.erroPessoas;
  const ida = lerData(r.dataDeIda);
  if (ida === 'invalida') erros.dataDeIda = v.erroData;
  if (Object.keys(erros).length > 0 || r.tipo === null || ida === 'invalida') return { ok: false, erros };

  const destino = r.destino.trim() || null;
  return {
    ok: true,
    viagem: {
      name: nomeAutomatico(destino, ida),
      kind: r.tipo,
      start_date: ida,
      end_date: ida ? somarDias(ida, r.noites) : null,
      nights: r.noites,
      climate: r.clima,
      rain: r.chuva,
      destination_name: destino,
      familia: { name: textos.viagem.nomeDaFamilia, pets: r.pets },
      pessoas: pessoasDasRespostas(r),
    },
  };
}

/** O caminho de volta: as respostas de uma viagem gravada (para a 1.2 editar e a 1.10 repetir). */
export function respostasDaViagem(viagem: Viagem, familia: Familia | null, pessoas: readonly Pessoa[]): RespostasDaViagem {
  const conta = (faixa: FaixaDeIdade) => pessoas.filter((p) => p.age_band === faixa).length;
  return {
    tipo: (viagem.kind as TipoDeViagem | null) ?? null,
    noites: viagem.nights ?? 0,
    dataDeIda: dataParaCampo(viagem.start_date),
    adultos: conta('adult'),
    adolescentes: conta('teen'),
    criancas: conta('child'),
    menoresDe5: conta('toddler'),
    pets: familia?.pets ?? 0,
    clima: (viagem.climate as Clima | null) ?? RESPOSTAS_PADRAO.clima,
    chuva: viagem.rain === 1,
    destino: viagem.destination_name ?? '',
  };
}

/** Propriedades do evento `trip_created` (SPEC §12): só números e valores fechados, nunca o destino. */
export function propriedadesDoEvento(viagem: NovaViagem, deOutraViagem = false): PropriedadesDe<'trip_created'> {
  return {
    kind: viagem.kind,
    nights: viagem.nights,
    people: viagem.pessoas.length,
    has_dates: Boolean(viagem.start_date),
    has_destination: Boolean(viagem.destination_name),
    from_previous: deOutraViagem,
  };
}
