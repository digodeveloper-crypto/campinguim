import { carregarCatalogo, gerarLista, type EntradaDaViagem } from '@campinguim/core';
import { describe, expect, it } from 'vitest';

import { condicoesSemTexto, motivoDoItem } from './motivo';

// "Motivo de estar na lista" (SPEC, seção 7; decisão P11): a frase vem da regra do catálogo que pôs o
// item na lista, com as respostas da viagem. Sem sorteio, sem relógio: puro.
const catalogo = carregarCatalogo();

const FAMILIA = {
  id: 'fam-1',
  pets: 0,
  pessoas: [
    { id: 'a1', faixa: 'adult' as const },
    { id: 'a2', faixa: 'adult' as const },
  ],
};
const BASE: EntradaDaViagem = {
  tipo: 'tent_car',
  noites: 2,
  clima: 'mild',
  chuva: false,
  familias: [FAMILIA],
  destino: false,
  dadosDoCamping: false,
};
const comCriancas = (entrada: EntradaDaViagem): EntradaDaViagem => ({
  ...entrada,
  familias: [{ ...FAMILIA, pessoas: [...FAMILIA.pessoas, { id: 'c1', faixa: 'child' as const }, { id: 'b1', faixa: 'toddler' as const }] }],
});
const motivo = (entrada: EntradaDaViagem, chave: string) => {
  const item = gerarLista(entrada, catalogo).find((i) => i.catalogKey === chave);
  if (!item) throw new Error(`o item ${chave} não está na lista gerada`);
  return motivoDoItem(item, entrada, catalogo);
};

describe('motivo de estar na lista (P11)', () => {
  it('item da lista básica diz que faz parte dela', () => {
    expect(motivo(BASE, 'barraca')).toBe('Faz parte da lista básica.');
    expect(motivo(BASE, 'gas')).toBe('Faz parte da lista básica.');
  });

  it('chuva, clima e tipo da viagem viram a razão', () => {
    expect(motivo({ ...BASE, chuva: true }, 'capa_chuva')).toBe('Porque vai chover.');
    expect(motivo({ ...BASE, clima: 'cold' }, 'manta')).toBe('Porque o clima é frio.');
    expect(motivo({ ...BASE, clima: 'hot' }, 'lencol')).toBe('Porque o clima é de calor.');
    expect(motivo(BASE, 'mesa')).toBe('Porque a viagem é de barraca com carro.');
    expect(motivo({ ...BASE, tipo: 'motorhome' }, 'mesa')).toBe('Porque a viagem é de motorhome.');
  });

  it('crianças, menores de 5 anos, pets e noites trazem o dado que gerou o item', () => {
    expect(motivo(comCriancas(BASE), 'brinquedos')).toBe('Porque há crianças na viagem.');
    expect(motivo(comCriancas(BASE), 'fraldas')).toBe('Porque há criança menor de 5 anos na viagem.');
    expect(motivo({ ...BASE, familias: [{ ...FAMILIA, pets: 1 }] }, 'racao')).toBe('Porque há pet na viagem.');
    expect(motivo({ ...BASE, noites: 3 }, 'vassourinha')).toBe('Porque a viagem tem 3 noites.');
  });

  it('só entram as razões que de fato valem: "calor ou chuva" com calor e chuva diz as duas; só com chuva, só a chuva', () => {
    expect(motivo({ ...BASE, clima: 'hot', chuva: true }, 'lona_sombra')).toBe('Porque o clima é de calor e vai chover.');
    expect(motivo({ ...BASE, clima: 'mild', chuva: true }, 'lona_sombra')).toBe('Porque vai chover.');
    expect(motivo({ ...BASE, clima: 'hot' }, 'lona_sombra')).toBe('Porque o clima é de calor.');
    // "frio ou ameno" com ameno: só o ameno.
    expect(motivo(BASE, 'agasalho')).toBe('Porque o clima é ameno.');
  });

  it('regra com "e" diz todas as razões (boia: crianças e calor)', () => {
    expect(motivo(comCriancas({ ...BASE, clima: 'hot' }), 'boia')).toBe('Porque há crianças na viagem e o clima é de calor.');
  });

  it('sem destino, os itens que dependem do camping dizem que ainda não há dados dele; com destino, a razão é a mesma (a etapa 1 não tem dados)', () => {
    expect(motivo(BASE, 'ducha')).toBe('Porque ainda não há dados do camping.');
    expect(motivo({ ...BASE, destino: true }, 'extensao')).toBe('Porque ainda não há dados do camping.');
    expect(motivo({ ...BASE, destino: true }, 'reserva')).toBe('Porque a viagem tem destino.');
  });

  it('item escrito à mão diz que foi a pessoa que adicionou; ajuste do camping e chave desconhecida não têm frase', () => {
    const manual = { origem: 'manual' as const, catalogKey: null, familiaId: FAMILIA.id };
    expect(motivoDoItem(manual, BASE, catalogo)).toBe('Você adicionou este item.');
    expect(motivoDoItem({ ...manual, origem: 'camping_adjust' }, BASE, catalogo)).toBeNull();
    expect(motivoDoItem({ origem: 'generated', catalogKey: 'nao_existe', familiaId: null }, BASE, catalogo)).toBeNull();
  });

  it('item cuja regra não vale mais com as respostas de agora não inventa motivo', () => {
    const item = gerarLista({ ...BASE, clima: 'cold' }, catalogo).find((i) => i.catalogKey === 'manta');
    expect(item).toBeDefined();
    if (item) expect(motivoDoItem(item, { ...BASE, clima: 'hot' }, catalogo)).toBeNull();
  });
});

describe('cobertura: nenhum item do catálogo fica sem motivo', () => {
  it('toda condição "Entra quando" do catálogo tem texto de motivo (condição nova sem texto faz este teste falhar)', () => {
    expect(condicoesSemTexto(catalogo)).toEqual([]);
  });

  it('em viagens que juntam tudo, cada item gerado tem uma frase que começa por "Porque" ou diz que é da lista básica', () => {
    const viagens: EntradaDaViagem[] = [
      BASE,
      { ...comCriancas(BASE), clima: 'cold', chuva: true, noites: 4, destino: true, familias: [{ ...(comCriancas(BASE).familias[0] as (typeof BASE.familias)[number]), pets: 2 }] },
      { ...comCriancas(BASE), clima: 'hot', tipo: 'motorhome', noites: 3 },
      { ...BASE, tipo: 'backpack', clima: 'cold' },
    ];
    const vistos = new Set<string>();
    for (const entrada of viagens) {
      for (const item of gerarLista(entrada, catalogo)) {
        const frase = motivoDoItem(item, entrada, catalogo);
        expect(frase, `${item.catalogKey ?? '?'}`).not.toBeNull();
        expect(frase === 'Faz parte da lista básica.' || (frase ?? '').startsWith('Porque '), `${item.catalogKey ?? '?'}: ${frase ?? ''}`).toBe(true);
        expect(frase, `${item.catalogKey ?? '?'}`).not.toMatch(/undefined|\{|\}|NaN/);
        if (item.catalogKey) vistos.add(item.catalogKey);
      }
    }
    // Todos os itens do catálogo apareceram em alguma das viagens, salvo o que só entra com dados do camping.
    const semDados = new Set(catalogo.itens.filter((i) => i.when.fonte.includes('piscina') && !i.when.fonte.includes('clima')).map((i) => i.key));
    for (const item of catalogo.itens) if (!semDados.has(item.key)) expect(vistos.has(item.key), item.key).toBe(true);
  });
});
