import { noitesEntre } from '@campinguim/core';
import { validarEvento } from '@campinguim/core/eventos';
import { describe, expect, it } from 'vitest';

import type { Familia, Pessoa, Viagem } from '../dados/acesso/viagens';
import { detalheDaViagem, subtituloDaViagem, textoDaVolta, textoDasDatas, textoDasNoites } from './descricao';
import { dataParaCampo, lerData, nomeAutomatico, propriedadesDoEvento, respostasDaViagem, RESPOSTAS_PADRAO, somarDias, validar, type RespostasDaViagem } from './formulario';
import { destinoDaRaiz, viagensDoInicio } from './navegacao';

// Viagem de referência da SPEC §9 (jornada J1): barraca com carro, 2 noites, 2 adultos, 2 crianças
// (9 e 5), 1 pet, clima frio, sem chuva, uma família.
const REFERENCIA: RespostasDaViagem = { ...RESPOSTAS_PADRAO, tipo: 'tent_car', noites: 2, criancas: 2, pets: 1, clima: 'cold', chuva: false };

describe('valores padrão (R1)', () => {
  it('2 adultos, ninguém mais, sem pets, clima ameno, sem chuva, sem data e sem destino', () => {
    expect(RESPOSTAS_PADRAO).toEqual({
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
    });
  });
});

describe('validação: só tipo, noites e pessoas são obrigatórios (E1-01)', () => {
  it('sem tipo e sem noites: os dois erros, nada mais', () => {
    const r = validar(RESPOSTAS_PADRAO);
    expect(r.ok).toBe(false);
    if (r.ok) return;
    expect(Object.keys(r.erros).sort()).toEqual(['noites', 'tipo']);
    expect(r.erros.tipo).toBe('Escolha o tipo da viagem.');
    expect(r.erros.noites).toBe('Marque quantas noites: pelo menos 1.');
  });

  it('com tipo e noites, o resto fica no padrão e a viagem passa', () => {
    const r = validar({ ...RESPOSTAS_PADRAO, tipo: 'backpack', noites: 1 });
    expect(r.ok).toBe(true);
    if (!r.ok) return;
    expect(r.viagem).toMatchObject({ kind: 'backpack', nights: 1, climate: 'mild', rain: false, start_date: null, end_date: null, destination_name: null });
    expect(r.viagem.pessoas).toEqual([
      { age_band: 'adult', label: null },
      { age_band: 'adult', label: null },
    ]);
    expect(r.viagem.familia).toEqual({ name: 'Minha família', pets: 0 });
  });

  it('nenhuma pessoa é erro; só pets não contam como pessoa', () => {
    const r = validar({ ...REFERENCIA, adultos: 0, criancas: 0, pets: 2 });
    expect(r.ok).toBe(false);
    if (r.ok) return;
    expect(r.erros).toEqual({ pessoas: 'Conte pelo menos uma pessoa.' });
  });

  it('noites: mínimo 1, máximo 365 (o limite do evento), só inteiro', () => {
    for (const noites of [0, -1, 366, 1.5]) expect(validar({ ...REFERENCIA, noites }).ok).toBe(false);
    for (const noites of [1, 365]) expect(validar({ ...REFERENCIA, noites }).ok).toBe(true);
  });

  it('data que não é um dia do calendário é recusada, com o formato no texto do erro', () => {
    for (const dataDeIda of ['31/02/2027', '18/13/2026', 'amanhã', '2026-12-18', '18/12/26']) {
      const r = validar({ ...REFERENCIA, dataDeIda });
      expect(r.ok, dataDeIda).toBe(false);
      if (!r.ok) expect(r.erros).toEqual({ dataDeIda: 'Escreva a data com dia, mês e ano, como 18/12/2026.' });
    }
  });
});

describe('datas (P5: data de ida + noites; a volta é calculada)', () => {
  it('lê a data digitada em vários jeitos e devolve AAAA-MM-DD', () => {
    expect(lerData('18/12/2026')).toBe('2026-12-18');
    expect(lerData(' 1/2/2027 ')).toBe('2027-02-01');
    expect(lerData('18-12-2026')).toBe('2026-12-18');
    expect(lerData('18.12.2026')).toBe('2026-12-18');
    expect(lerData('18122026')).toBe('2026-12-18');
    expect(lerData('29/02/2028')).toBe('2028-02-29');
    expect(lerData('29/02/2027')).toBe('invalida');
    expect(lerData('')).toBeNull();
    expect(lerData('   ')).toBeNull();
  });

  it('a volta é a ida mais as noites, virando mês e ano', () => {
    expect(somarDias('2026-12-18', 2)).toBe('2026-12-20');
    expect(somarDias('2026-12-30', 3)).toBe('2027-01-02');
    expect(somarDias('2028-02-28', 1)).toBe('2028-02-29');
  });

  it('noites derivadas das datas gravadas batem com as noites respondidas (noitesEntre do core)', () => {
    for (const noites of [1, 2, 7, 30, 365]) {
      const r = validar({ ...REFERENCIA, noites, dataDeIda: '28/12/2026' });
      expect(r.ok).toBe(true);
      if (!r.ok) continue;
      expect(r.viagem.end_date && r.viagem.start_date ? noitesEntre(r.viagem.start_date, r.viagem.end_date) : null).toBe(noites);
    }
  });

  it('viagem sem data (RET-02): ida e volta nulas', () => {
    const r = validar(REFERENCIA);
    expect(r.ok && [r.viagem.start_date, r.viagem.end_date]).toEqual([null, null]);
  });

  it('data no passado é aceita sem aviso (P5); a volta nunca vem antes da ida', () => {
    const r = validar({ ...REFERENCIA, dataDeIda: '02/01/2020' });
    expect(r.ok && [r.viagem.start_date, r.viagem.end_date]).toEqual(['2020-01-02', '2020-01-04']);
  });

  it('a data gravada volta ao campo no formato da pessoa', () => {
    expect(dataParaCampo('2026-12-18')).toBe('18/12/2026');
    expect(dataParaCampo(null)).toBe('');
    expect(lerData(dataParaCampo('2027-01-05'))).toBe('2027-01-05');
  });
});

describe('nome automático (R2)', () => {
  it('destino e data, só destino, só data, nenhum', () => {
    expect(nomeAutomatico('Cunha', '2026-12-18')).toBe('Cunha, dez/2026');
    expect(nomeAutomatico('  Cunha  ', null)).toBe('Cunha');
    expect(nomeAutomatico(null, '2027-01-02')).toBe('Viagem, jan/2027');
    expect(nomeAutomatico('', null)).toBe('Viagem sem data');
    expect(nomeAutomatico('   ', null)).toBe('Viagem sem data');
  });

  it('a viagem gravada leva o nome e o destino aparado; destino vazio vira nulo', () => {
    const com = validar({ ...REFERENCIA, destino: '  Camping Recanto das Águas, Cunha ', dataDeIda: '18/12/2026' });
    expect(com.ok && [com.viagem.name, com.viagem.destination_name]).toEqual(['Camping Recanto das Águas, Cunha, dez/2026', 'Camping Recanto das Águas, Cunha']);
    const sem = validar({ ...REFERENCIA, destino: '   ' });
    expect(sem.ok && [sem.viagem.name, sem.viagem.destination_name]).toEqual(['Viagem sem data', null]);
  });
});

describe('conversão da viagem de referência para NovaViagem', () => {
  it('4 pessoas (2 adult, 2 child), pets 1, climate cold, rain falso, uma família', () => {
    const r = validar(REFERENCIA);
    expect(r.ok).toBe(true);
    if (!r.ok) return;
    expect(r.viagem).toEqual({
      name: 'Viagem sem data',
      kind: 'tent_car',
      start_date: null,
      end_date: null,
      nights: 2,
      climate: 'cold',
      rain: false,
      destination_name: null,
      familia: { name: 'Minha família', pets: 1 },
      pessoas: [
        { age_band: 'adult', label: null },
        { age_band: 'adult', label: null },
        { age_band: 'child', label: null },
        { age_band: 'child', label: null },
      ],
    });
  });

  it('adolescentes e menores de 5 viram teen e toddler', () => {
    const r = validar({ ...REFERENCIA, adultos: 1, adolescentes: 1, criancas: 0, menoresDe5: 2 });
    expect(r.ok && r.viagem.pessoas.map((p) => p.age_band)).toEqual(['adult', 'teen', 'toddler', 'toddler']);
  });

  it('o caminho de volta (1.2 e 1.10): as respostas de uma viagem gravada', () => {
    const viagem = { kind: 'tent_car', nights: 2, start_date: '2026-12-18', climate: 'cold', rain: 0, destination_name: 'Cunha' } as Viagem;
    const familia = { pets: 1 } as Familia;
    const pessoas = ['adult', 'adult', 'child', 'child'].map((age_band) => ({ age_band }) as Pessoa);
    expect(respostasDaViagem(viagem, familia, pessoas)).toEqual({ ...REFERENCIA, dataDeIda: '18/12/2026', destino: 'Cunha' });
  });
});

describe('evento trip_created (SPEC §12)', () => {
  it('só números e valores fechados; passa na validação do catálogo da B6', () => {
    const r = validar({ ...REFERENCIA, destino: 'Cunha', dataDeIda: '18/12/2026' });
    if (!r.ok) throw new Error('referência inválida');
    const props = propriedadesDoEvento(r.viagem);
    expect(props).toEqual({ kind: 'tent_car', nights: 2, people: 4, has_dates: true, has_destination: true, from_previous: false });
    const evento = { id: '0f8fad5b-d9cb-469f-a165-70867728950e', nome: 'trip_created', ocorridoEm: '2026-11-27T12:00:00.000Z', propriedades: props };
    expect(validarEvento(evento).ok).toBe(true);
    expect(JSON.stringify(props)).not.toContain('Cunha');
  });

  it('sem data e sem destino', () => {
    const r = validar(REFERENCIA);
    if (!r.ok) throw new Error('referência inválida');
    expect(propriedadesDoEvento(r.viagem)).toMatchObject({ has_dates: false, has_destination: false });
  });
});

describe('textos da viagem na tela', () => {
  it('noites no singular e no plural; datas ou "Sem data"; volta por extenso', () => {
    expect(textoDasNoites(1)).toBe('1 noite');
    expect(textoDasNoites(2)).toBe('2 noites');
    expect(textoDasDatas({ start_date: '2026-12-18', end_date: '2026-12-20' })).toBe('18/12/2026 a 20/12/2026');
    expect(textoDasDatas({ start_date: null, end_date: null })).toBe('Sem data');
    expect(textoDaVolta('2026-12-20')).toBe('Volta em dom., 20 de dez.');
  });

  it('cabeçalho "2 noites · Camping Recanto das Águas" e linha do Início', () => {
    expect(subtituloDaViagem({ nights: 2, destination_name: 'Camping Recanto das Águas' })).toBe('2 noites · Camping Recanto das Águas');
    expect(subtituloDaViagem({ nights: 1, destination_name: null })).toBe('1 noite');
    expect(detalheDaViagem({ nights: 2, start_date: null, end_date: null })).toBe('2 noites · Sem data');
  });
});

describe('para onde o app abre (P1, NF-05)', () => {
  const v = (id: string, status: string, created_at = '2026-11-27T10:00:00.000Z') => ({ id, status, created_at });

  it('primeira vez sem viagem: abertura; depois, sem viagem: direto para nova viagem', () => {
    expect(destinoDaRaiz([], false)).toEqual({ tela: 'abertura' });
    expect(destinoDaRaiz([], true)).toEqual({ tela: 'nova' });
  });

  it('exatamente uma viagem em andamento: direto nela, mesmo com encerradas', () => {
    expect(destinoDaRaiz([v('a', 'planning')], false)).toEqual({ tela: 'viagem', id: 'a' });
    expect(destinoDaRaiz([v('a', 'closed'), v('b', 'traveling'), v('c', 'closed')], true)).toEqual({ tela: 'viagem', id: 'b' });
  });

  it('duas ou mais em andamento, ou só encerradas: o Início', () => {
    expect(destinoDaRaiz([v('a', 'planning'), v('b', 'packing')], true)).toEqual({ tela: 'inicio' });
    expect(destinoDaRaiz([v('a', 'closed')], true)).toEqual({ tela: 'inicio' });
  });

  it('Início: a em andamento mais nova em destaque; depois as outras em andamento e as encerradas', () => {
    const lista = [v('fechada-nova', 'closed', '2026-11-27T12:00:00.000Z'), v('antiga', 'planning', '2026-11-01T00:00:00.000Z'), v('nova', 'packing', '2026-11-20T00:00:00.000Z')];
    const { destaque, demais } = viagensDoInicio(lista);
    expect(destaque?.id).toBe('nova');
    expect(demais.map((x) => x.id)).toEqual(['antiga', 'fechada-nova']);
    expect(viagensDoInicio([v('x', 'closed')])).toEqual({ destaque: null, demais: [v('x', 'closed')] });
  });
});
