import { carregarCatalogo } from '@campinguim/core';
import { describe, expect, it } from 'vitest';

import { novoBancoDeTeste } from '../dados/__testes__/bancoDeTeste';
import { obterViagem } from '../dados/acesso/viagens';
import textosWeb from '../../../web/src/textos/pt-BR.json';
import { textos } from '../textos';
import { RESPOSTAS_PADRAO, type RespostasDaViagem } from '../viagens/formulario';
import { gravarNovaViagem } from '../viagens/gravar';
import { garantirLista } from './gravar';
import { guardarMudanca, nomeDaCategoria, resumoDasRespostas, textoDaMudanca, tirarMudanca } from './modelo';
import { nomeDepoisDeEditar, salvarRespostas } from './respostas';
import { marcarTarefa, tarefasDaVespera } from './tarefas';

const catalogo = carregarCatalogo();
const REFERENCIA: RespostasDaViagem = { ...RESPOSTAS_PADRAO, tipo: 'tent_car', noites: 2, criancas: 2, pets: 1, clima: 'cold' };

async function viagem(respostas: RespostasDaViagem = REFERENCIA) {
  const banco = await novoBancoDeTeste();
  const r = await gravarNovaViagem(banco.ctx, respostas, { aoCriarViagemComData: () => undefined });
  if (!r.ok) throw new Error('respostas inválidas');
  await garantirLista(banco.ctx, r.viagem.tripId);
  return { ...banco, tripId: r.viagem.tripId };
}

describe('categorias: as 11 do catálogo no arquivo de textos (decisão P8)', () => {
  it('o app tem exatamente as chaves e os nomes do catálogo, na mesma ordem', () => {
    expect(Object.keys(textos.categorias)).toEqual(catalogo.categorias.map((c) => c.key));
    expect(Object.values(textos.categorias)).toEqual(catalogo.categorias.map((c) => c.nome));
  });

  it('a página web tem o mesmo bloco (palavras comuns, NF-09)', () => {
    expect(textosWeb.categorias).toEqual(textos.categorias);
  });

  it('o nome da tela sai do arquivo de textos; chave desconhecida não quebra', () => {
    expect(nomeDaCategoria('ferramentas_energia', catalogo)).toBe('Ferramentas e energia');
    expect(nomeDaCategoria('outra', catalogo)).toBe('outra');
  });
});

describe('"N entraram, M saíram" (SPEC, seção 7)', () => {
  it('a frase da mudança, com e sem quantidades', () => {
    expect(textoDaMudanca({ entraram: 5, sairam: 3, quantidades: 0 })).toBe('5 entraram, 3 saíram');
    expect(textoDaMudanca({ entraram: 0, sairam: 0, quantidades: 4 })).toBe('0 entraram, 0 saíram; 4 quantidades mudaram');
    expect(textoDaMudanca({ entraram: 1, sairam: 0, quantidades: 1 })).toBe('1 entraram, 0 saíram; 1 quantidade mudou');
    expect(textoDaMudanca({ entraram: 0, sairam: 0, quantidades: 0 })).toBe('A lista continua igual.');
  });

  it('a mudança guardada é lida uma vez só, por viagem', () => {
    guardarMudanca('a', { entraram: 1, sairam: 2, quantidades: 0 });
    expect(tirarMudanca('b')).toBeNull();
    expect(tirarMudanca('a')).toEqual({ entraram: 1, sairam: 2, quantidades: 0 });
    expect(tirarMudanca('a')).toBeNull();
  });

  it('o resumo das respostas no alto da lista', () => {
    expect(resumoDasRespostas({ tipo: 'Barraca com carro', pessoas: 4, pets: 1, clima: 'Frio', chuva: false })).toBe('Barraca com carro · 4 pessoas · 1 pet · Frio · sem chuva');
    expect(resumoDasRespostas({ tipo: 'Motorhome', pessoas: 1, pets: 0, clima: 'Calor', chuva: true })).toBe('Motorhome · 1 pessoa · Calor · com chuva');
  });
});

describe('tarefas de véspera com "feito" (decisão P10)', () => {
  it('aparecem na ordem do catálogo, sem nenhuma feita; marcar e desmarcar fica só no aparelho', async () => {
    const v = await viagem();
    const antes = await tarefasDaVespera(v.ctx, v.tripId, catalogo);
    expect(antes.map((t) => t.key)).toEqual(catalogo.tarefas.vespera.map((t) => t.key));
    expect(antes.every((t) => !t.feito)).toBe(true);
    expect(await marcarTarefa(v.ctx, v.tripId, 'gas', true, catalogo)).toBe(true);
    expect(await marcarTarefa(v.ctx, v.tripId, 'gas', true, catalogo)).toBe(false);
    expect((await tarefasDaVespera(v.ctx, v.tripId, catalogo)).filter((t) => t.feito).map((t) => t.key)).toEqual(['gas']);
    expect(await marcarTarefa(v.ctx, v.tripId, 'gas', false, catalogo)).toBe(true);
    expect((await tarefasDaVespera(v.ctx, v.tripId, catalogo)).some((t) => t.feito)).toBe(false);
    await expect(marcarTarefa(v.ctx, v.tripId, 'inventada', true, catalogo)).rejects.toMatchObject({ name: 'ValorInvalido' });
  });

  it('o "feito" é por viagem e não vai para a fila de sincronização', async () => {
    const v = await viagem();
    await marcarTarefa(v.ctx, v.tripId, 'pneus', true, catalogo);
    const outra = await gravarNovaViagem(v.ctx, REFERENCIA, { aoCriarViagemComData: () => undefined });
    if (!outra.ok) throw new Error('respostas inválidas');
    expect((await tarefasDaVespera(v.ctx, outra.viagem.tripId, catalogo)).some((t) => t.feito)).toBe(false);
    const colunas = v.sqlite.prepare('pragma table_info(tarefa_da_viagem)').all().map((c) => (c as { name: string }).name);
    expect(colunas).toEqual(['trip_id', 'task_key', 'done_at']);
  });
});

describe('nome da viagem em "editar respostas" (R2)', () => {
  it('em branco volta ao automático; o automático acompanha as respostas; o escrito à mão fica', () => {
    const auto = { name: 'Viagem sem data', destination_name: null, start_date: null };
    expect(nomeDepoisDeEditar(auto, 'Viagem sem data', 'Cunha, dez/2026')).toBe('Cunha, dez/2026');
    expect(nomeDepoisDeEditar(auto, '  ', 'Cunha')).toBe('Cunha');
    expect(nomeDepoisDeEditar(auto, ' Feriado na serra ', 'Cunha')).toBe('Feriado na serra');
    const escrito = { name: 'Feriado na serra', destination_name: null, start_date: null };
    expect(nomeDepoisDeEditar(escrito, 'Feriado na serra', 'Cunha')).toBe('Feriado na serra');
  });

  it('salvar grava o nome, as respostas e as pessoas novas', async () => {
    const v = await viagem();
    const r = await salvarRespostas(v.ctx, v.tripId, { ...REFERENCIA, destino: 'Cunha', dataDeIda: '18/12/2026', menoresDe5: 1, criancas: 1 }, 'Viagem sem data');
    expect(r.ok).toBe(true);
    expect(await obterViagem(v.ctx, v.tripId)).toMatchObject({ name: 'Cunha, dez/2026', destination_name: 'Cunha', start_date: '2026-12-18', end_date: '2026-12-20', status: 'packing' });
    const faixas = v.sqlite.prepare("select age_band, count(*) as n from trip_person where deleted_at is null group by age_band order by age_band").all();
    expect(faixas.map((l) => ({ ...l }))).toEqual([
      { age_band: 'adult', n: 2 },
      { age_band: 'child', n: 1 },
      { age_band: 'toddler', n: 1 },
    ]);
  });
});
