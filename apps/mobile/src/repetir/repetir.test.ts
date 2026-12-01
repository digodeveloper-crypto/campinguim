import { reduzirQuantidade, REDUCAO_POR_SOBRA_PERCENTUAL, type ItemDaLista } from '@campinguim/core';
import { describe, expect, it } from 'vitest';

import { abrirResumo, itensQueMudaram } from '../aprendizado/mudancas';
import type { ContextoDeAcesso } from '../dados/acesso/contexto';
import { alterarItem, inserirItens, listarItens, removerItem, type Item } from '../dados/acesso/itens';
import { lerLoteDeEventos } from '../dados/acesso/local';
import { apagarModelo, criarModelo, listarModelos, obterModelo, renomearModelo, TAMANHO_MAXIMO_DO_NOME } from '../dados/acesso/modelos';
import { alterarViagem, apagarViagem, contarPorFaixa, listarFamilias, listarPessoas, listarViagens, obterViagem } from '../dados/acesso/viagens';
import type { SituacaoDaViagem } from '../dados/valores';
import { novoBancoDeTeste } from '../dados/__testes__/bancoDeTeste';
import { garantirLista, lerItens } from '../lista/gravar';
import { criarMedicaoDoApp } from '../medicao';
import { RESPOSTAS_PADRAO, type RespostasDaViagem } from '../viagens/formulario';
import { gravarNovaViagem } from '../viagens/gravar';
import { conteudoDaViagem, deColunas, entraNoModelo, familiaDoModelo, ModeloInvalido, paraColunas } from './modelo';
import { nadaMudou, oQueMudou } from './oQueMudou';
import { criarDeModelo, itensDaViagem, repetirAUltima, salvarComoModelo, ultimaViagemFechada } from './repetir';

// Feature 1.10 (PRD E1-12; SPEC §7 "Nova viagem a partir da anterior", §5 "Aprendizado"; decisões P18 e
// P44). Contra o SQLite do Node, como a 1.2 e a 1.9. A regra de `repetirViagem` e do aprendizado é do core
// (testada lá); aqui, o que o app escolhe, grava e mede.
const REFERENCIA: RespostasDaViagem = { ...RESPOSTAS_PADRAO, tipo: 'tent_car', noites: 2, criancas: 2, pets: 1, clima: 'cold' };
const semAvisoDa16 = { aoCriarViagemComData: () => undefined };

let dia = 1;
/** Uma data de ida nova a cada viagem, em ordem (a "última" é a mais recente pela data de ida). */
const proximaData = () => {
  const d = dia++;
  return `${String(((d - 1) % 28) + 1).padStart(2, '0')}/${String(Math.floor((d - 1) / 28) + 1).padStart(2, '0')}/2027`;
};

async function novaViagem(ctx: ContextoDeAcesso, respostas: Partial<RespostasDaViagem> = {}): Promise<string> {
  const r = await gravarNovaViagem(ctx, { ...REFERENCIA, dataDeIda: proximaData(), ...respostas }, semAvisoDa16);
  if (!r.ok) throw new Error('respostas inválidas');
  await garantirLista(ctx, r.viagem.tripId);
  return r.viagem.tripId;
}

async function itemPorChave(ctx: ContextoDeAcesso, tripId: string, chave: string): Promise<Item> {
  const item = (await listarItens(ctx, tripId, { incluirRemovidos: true })).find((i) => i.catalog_key === chave);
  if (!item) throw new Error(`sem ${chave}`);
  return item;
}

/** Uma viagem que terminou: marcas de "faltou" e "sobrou" gravadas e o estado (`closed` por padrão). */
async function viagemFeita(
  ctx: ContextoDeAcesso,
  { sobrou = [], faltou = [], status = 'closed', respostas = {} }: { sobrou?: string[]; faltou?: string[]; status?: SituacaoDaViagem; respostas?: Partial<RespostasDaViagem> } = {},
): Promise<string> {
  const tripId = await novaViagem(ctx, respostas);
  for (const chave of sobrou) await alterarItem(ctx, (await itemPorChave(ctx, tripId, chave)).id, { leftover: true });
  for (const chave of faltou) await alterarItem(ctx, (await itemPorChave(ctx, tripId, chave)).id, { missing: true });
  await alterarViagem(ctx, tripId, { status });
  return tripId;
}

/**
 * A viagem de referência da SPEC §9 depois de usada: a pessoa removeu o martelo e a vassourinha, mudou os
 * espeques para 3, escreveu uma rede à mão (e removeu outra coisa escrita à mão), marcou tudo no carro,
 * e havia um ajuste do camping. Na volta: faltou a vassourinha (estava removida) e sobrou água.
 */
async function viagemDeReferenciaUsada(ctx: ContextoDeAcesso, respostas: Partial<RespostasDaViagem> = {}): Promise<string> {
  const tripId = await novaViagem(ctx, respostas);
  const [familia] = await listarFamilias(ctx, tripId);
  await removerItem(ctx, (await itemPorChave(ctx, tripId, 'martelo')).id);
  await removerItem(ctx, (await itemPorChave(ctx, tripId, 'vassourinha')).id);
  await alterarItem(ctx, (await itemPorChave(ctx, tripId, 'espeques')).id, { qty: 3, qty_edited: true });
  const [rede, radio] = await inserirItens(ctx, tripId, [
    { family_id: familia?.id ?? null, name: 'Rede de descanso', category: 'abrigo', qty: 2, origin: 'manual', note: 'a azul' },
    { family_id: familia?.id ?? null, name: 'Rádio', category: 'abrigo', qty: 1, origin: 'manual' },
    { family_id: null, catalog_key: 'lona_sombra', name: 'Lona ou gazebo de sombra', category: 'abrigo', qty: 1, origin: 'camping_adjust' },
  ]);
  if (radio) await removerItem(ctx, radio);
  for (const item of await listarItens(ctx, tripId)) await alterarItem(ctx, item.id, { pack_state: 'in_car', need_buy: true, return_state: 'checked' });
  if (rede) await alterarItem(ctx, rede, { missing: false });
  await alterarItem(ctx, (await itemPorChave(ctx, tripId, 'vassourinha')).id, { missing: true });
  await alterarItem(ctx, (await itemPorChave(ctx, tripId, 'agua')).id, { leftover: true });
  await alterarViagem(ctx, tripId, { status: 'closed' });
  return tripId;
}

const linhasDa = (sqlite: { prepare: (s: string) => { all: (...p: string[]) => unknown[] } }, tabela: string, tripId: string) =>
  sqlite.prepare(`select * from ${tabela} where trip_id = ? order by id`).all(tripId).map((l) => ({ ...(l as object) }));

describe('a última viagem (P18, P44 D5)', () => {
  it('é a `closed` mais recente; viagem em andamento ou apagada não conta; sem nenhuma, não há o que repetir', async () => {
    const { ctx } = await novoBancoDeTeste();
    expect(await ultimaViagemFechada(ctx)).toBeNull();
    await novaViagem(ctx);
    expect(await repetirAUltima(ctx)).toEqual({ ok: false, motivo: 'sem_anterior' });

    const antiga = await viagemFeita(ctx);
    const recente = await viagemFeita(ctx);
    await viagemFeita(ctx, { status: 'returning' });
    expect((await ultimaViagemFechada(ctx))?.id).toBe(recente);
    await apagarViagem(ctx, recente);
    expect((await ultimaViagemFechada(ctx))?.id).toBe(antiga);
  });
});

describe('repetir a última (E1-12): um toque cria a viagem nova', () => {
  it('1 trip com source_trip_id, 1 trip_family e as mesmas pessoas, com novos UUIDs, sem data e nome automático', async () => {
    const { ctx } = await novoBancoDeTeste();
    const anterior = await viagemDeReferenciaUsada(ctx, { destino: 'Cunha', chuva: true });
    const r = await repetirAUltima(ctx);
    if (!r.ok) throw new Error('não repetiu');
    const { tripId } = r.viagem;

    expect(tripId).not.toBe(anterior);
    expect(await obterViagem(ctx, tripId)).toMatchObject({
      source_trip_id: anterior,
      name: 'Cunha', // R2: sem data, o nome é o destino
      kind: 'tent_car',
      nights: 2,
      climate: 'cold',
      rain: 1,
      destination_name: 'Cunha',
      start_date: null, // P18: não herda datas (RET-02)
      end_date: null,
      status: 'packing', // P6: a lista já existe
      is_group: 0,
    });
    const [familiaVelha] = await listarFamilias(ctx, anterior);
    const familias = await listarFamilias(ctx, tripId);
    expect(familias).toHaveLength(1);
    expect(familias[0]).toMatchObject({ name: 'Minha família', pets: 1, is_organizer: 1 });
    expect(familias[0]?.id).not.toBe(familiaVelha?.id);
    expect(await contarPorFaixa(ctx, tripId)).toEqual(await contarPorFaixa(ctx, anterior));
    const pessoasVelhas = new Set((await listarPessoas(ctx, anterior)).map((p) => p.id));
    const pessoas = await listarPessoas(ctx, tripId);
    expect(pessoas).toHaveLength(4);
    for (const p of pessoas) {
      expect(pessoasVelhas.has(p.id)).toBe(false);
      expect(p).toMatchObject({ family_id: familias[0]?.id, trip_id: tripId });
    }
  });

  it('sem destino: "Viagem sem data" (R2)', async () => {
    const { ctx } = await novoBancoDeTeste();
    await viagemFeita(ctx);
    const r = await repetirAUltima(ctx);
    if (!r.ok) throw new Error('não repetiu');
    expect((await obterViagem(ctx, r.viagem.tripId))?.name).toBe('Viagem sem data');
  });

  it('estados zerados; leva removidos, manuais e quantidades editadas; não leva ajuste do camping', async () => {
    const { ctx } = await novoBancoDeTeste();
    await viagemDeReferenciaUsada(ctx);
    const r = await repetirAUltima(ctx);
    if (!r.ok) throw new Error('não repetiu');
    const { tripId } = r.viagem;
    const [familia] = await listarFamilias(ctx, tripId);
    const itens = await listarItens(ctx, tripId, { incluirRemovidos: true });

    for (const i of itens) expect(i).toMatchObject({ pack_state: 'todo', need_buy: 0, return_state: 'unchecked', missing: 0, leftover: 0 });
    expect(await itemPorChave(ctx, tripId, 'martelo')).toMatchObject({ removed: 1, origin: 'generated' });
    expect(await itemPorChave(ctx, tripId, 'espeques')).toMatchObject({ qty: 3, qty_edited: 1, removed: 0, family_id: familia?.id, item_ref: `espeques@${familia?.id ?? ''}` });
    const manuais = itens.filter((i) => i.origin === 'manual' && i.catalog_key === null);
    expect(manuais.map((i) => ({ name: i.name, qty: i.qty, note: i.note, family_id: i.family_id, removed: i.removed }))).toEqual([
      { name: 'Rede de descanso', qty: 2, note: 'a azul', family_id: familia?.id, removed: 0 },
    ]);
    expect(itens.filter((i) => i.origin === 'camping_adjust')).toEqual([]);
    // Os gerados são os do catálogo para as mesmas respostas, com as referências da família nova.
    for (const i of itens.filter((x) => x.origin === 'generated' && x.family_id !== null)) expect(i.item_ref).toBe(`${i.catalog_key ?? ''}@${familia?.id ?? ''}`);
    expect(new Set(itens.map((i) => i.item_ref)).size).toBe(itens.length);
  });

  it('aplica o aprendizado: o que faltou entra (mesmo removido); consumível que sobrou em duas viagens seguidas vem reduzido, com o aviso', async () => {
    const { ctx } = await novoBancoDeTeste();
    await viagemFeita(ctx, { sobrou: ['agua'] });
    await viagemDeReferenciaUsada(ctx); // faltou a vassourinha (removida) e sobrou água de novo
    const r = await repetirAUltima(ctx);
    if (!r.ok) throw new Error('não repetiu');
    const { tripId } = r.viagem;

    expect(await itemPorChave(ctx, tripId, 'vassourinha')).toMatchObject({ removed: 0, learning_kind: 'missing' });
    const agua = await itemPorChave(ctx, tripId, 'agua');
    const de = agua.learning_qty_before ?? 0;
    expect(agua).toMatchObject({ learning_kind: 'reduced', learning_percent: REDUCAO_POR_SOBRA_PERCENTUAL, qty: reduzirQuantidade(de, REDUCAO_POR_SOBRA_PERCENTUAL) });
    expect(agua.qty).toBeLessThan(de);
    expect(r.viagem.avisos).toEqual(
      expect.arrayContaining([
        expect.objectContaining({ tipo: 'faltou_entrou' }),
        expect.objectContaining({ tipo: 'reduzido', de, para: agua.qty, texto: 'sobrou_da_ultima_vez' }),
      ]),
    );
  });

  it('sobra numa viagem só não reduz (a regra pede duas seguidas)', async () => {
    const { ctx } = await novoBancoDeTeste();
    await viagemFeita(ctx, { sobrou: ['agua'] });
    const r = await repetirAUltima(ctx);
    if (!r.ok) throw new Error('não repetiu');
    expect(await itemPorChave(ctx, r.viagem.tripId, 'agua')).toMatchObject({ learning_kind: null });
  });

  it('repetir não apaga nem altera a viagem original', async () => {
    const { ctx, sqlite } = await novoBancoDeTeste();
    const anterior = await viagemDeReferenciaUsada(ctx);
    const antes = {
      trip: { ...(sqlite.prepare('select * from trip where id = ?').get(anterior) as object) },
      familias: linhasDa(sqlite, 'trip_family', anterior),
      pessoas: linhasDa(sqlite, 'trip_person', anterior),
      itens: linhasDa(sqlite, 'trip_item', anterior),
    };
    const r = await repetirAUltima(ctx);
    expect(r.ok).toBe(true);
    expect({
      trip: { ...(sqlite.prepare('select * from trip where id = ?').get(anterior) as object) },
      familias: linhasDa(sqlite, 'trip_family', anterior),
      pessoas: linhasDa(sqlite, 'trip_person', anterior),
      itens: linhasDa(sqlite, 'trip_item', anterior),
    }).toEqual(antes);
    expect(await listarViagens(ctx)).toHaveLength(2);
  });

  it('registra trip_created com from_previous verdadeiro e trip_repeated, uma vez cada (mais o list_generated da lista)', async () => {
    const { ctx } = await novoBancoDeTeste();
    await viagemDeReferenciaUsada(ctx, { destino: 'Cunha' });
    const medicao = await criarMedicaoDoApp(ctx);
    const r = await repetirAUltima(ctx, { medicao });
    if (!r.ok) throw new Error('não repetiu');
    const eventos = (await lerLoteDeEventos(ctx, 50)).map((e) => ({ name: e.name, props: JSON.parse(e.props) as unknown }));
    expect(eventos.filter((e) => e.name === 'trip_created')).toEqual([
      { name: 'trip_created', props: { kind: 'tent_car', nights: 2, people: 4, has_dates: false, has_destination: true, from_previous: true } },
    ]);
    expect(eventos.filter((e) => e.name === 'trip_repeated')).toEqual([{ name: 'trip_repeated', props: {} }]);
    const ativos = (await listarItens(ctx, r.viagem.tripId)).length;
    expect(eventos.filter((e) => e.name === 'list_generated')).toEqual([{ name: 'list_generated', props: { items_added: ativos, items_removed: 0 } }]);
    expect(eventos).toHaveLength(3);
  });

  it('a lista nova abre pelo caminho comum sem gerar de novo (já está em packing)', async () => {
    const { ctx } = await novoBancoDeTeste();
    await viagemFeita(ctx);
    const r = await repetirAUltima(ctx);
    if (!r.ok) throw new Error('não repetiu');
    const antes = await listarItens(ctx, r.viagem.tripId, { incluirRemovidos: true });
    expect(await garantirLista(ctx, r.viagem.tripId)).toEqual({ gerada: false, itens: 0 });
    expect(await listarItens(ctx, r.viagem.tripId, { incluirRemovidos: true })).toEqual(antes);
  });
});

describe('o que mudou pela última viagem (SPEC §7)', () => {
  const item = (nome: string, extra: Partial<ItemDaLista> = {}): ItemDaLista => ({
    ref: `${nome}@f`,
    catalogKey: nome,
    nome,
    categoria: 'abrigo',
    familiaId: 'f',
    qty: 1,
    unidade: null,
    porPessoa: null,
    detalhe: null,
    tarefa: null,
    origem: 'generated',
    removido: false,
    qtyEditada: false,
    dependeDoCamping: false,
    nota: null,
    estado: { packState: 'todo', needBuy: false, returnState: 'unchecked', missing: false, leftover: false },
    aprendizado: null,
    ...extra,
  });

  it('lista entradas, saídas e reduções com os números certos', () => {
    const anterior = [item('agua', { qty: 10 }), item('lanterna', { removido: true }), item('lona_sombra', { origem: 'camping_adjust', familiaId: null }), item('gas')];
    const nova = [
      item('agua', { qty: 8, aprendizado: { tipo: 'reduzido', qtyAnterior: 10, percentual: 25, reducoes: 1 } }),
      item('lanterna', { origem: 'manual', aprendizado: { tipo: 'faltou' } }),
      item('gas', { aprendizado: { tipo: 'sinalizado' } }),
      item('martelo', { removido: true, aprendizado: { tipo: 'faltou' } }),
    ];
    expect(oQueMudou(nova, anterior)).toEqual({
      entraram: [{ nome: 'lanterna' }],
      sairam: [{ nome: 'lona_sombra' }],
      reduzidos: [{ nome: 'agua', de: 10, para: 8 }],
      sinalizados: [{ nome: 'gas' }],
    });
  });

  it('nada mudou quando a lista é a mesma', () => {
    const lista = [item('agua'), item('gas')];
    expect(nadaMudou(oQueMudou(lista, lista))).toBe(true);
    expect(nadaMudou(oQueMudou(lista, null))).toBe(true);
  });

  it('na viagem repetida, o resumo bate com o que foi gravado', async () => {
    const { ctx } = await novoBancoDeTeste();
    await viagemFeita(ctx, { sobrou: ['agua'] });
    const anterior = await viagemDeReferenciaUsada(ctx);
    const r = await repetirAUltima(ctx);
    if (!r.ok) throw new Error('não repetiu');
    const nova = await itensDaViagem(ctx, r.viagem.tripId);
    const m = oQueMudou(nova ?? [], await itensDaViagem(ctx, anterior));
    const agua = await itemPorChave(ctx, r.viagem.tripId, 'agua');
    expect(m.entraram).toEqual([{ nome: (await itemPorChave(ctx, r.viagem.tripId, 'vassourinha')).name }]);
    expect(m.reduzidos).toEqual([{ nome: agua.name, de: agua.learning_qty_before, para: agua.qty }]);
    expect(m.sairam).toEqual([{ nome: 'Lona ou gazebo de sombra' }]);
  });
});

describe('modelos (P18, P44 D3): tabela só do aparelho', () => {
  it('salvar grava as respostas sem data e os ajustes da lista, sem estados', async () => {
    const { ctx } = await novoBancoDeTeste();
    const tripId = await viagemDeReferenciaUsada(ctx, { destino: 'Cunha', noites: 3 });
    const id = await salvarComoModelo(ctx, tripId, '  Fim de semana em Cunha ');
    if (!id) throw new Error('não salvou');
    const modelo = await obterModelo(ctx, id);
    expect(modelo?.nome).toBe('Fim de semana em Cunha');
    const conteudo = deColunas(modelo ?? { respostas: '', itens: '' });
    expect(conteudo.respostas).toEqual({ tipo: 'tent_car', noites: 3, adultos: 2, adolescentes: 0, criancas: 2, menoresDe5: 0, pets: 1, clima: 'cold', chuva: false, destino: 'Cunha' });
    expect(conteudo.respostas).not.toHaveProperty('dataDeIda');
    const resumo = conteudo.itens.map((i) => ({ nome: i.nome, origem: i.origem, removido: i.removido, qtyEditada: i.qtyEditada, familiaId: i.familiaId }));
    const f = familiaDoModelo(0);
    expect(resumo).toEqual(
      expect.arrayContaining([
        { nome: 'Martelo de borracha', origem: 'generated', removido: true, qtyEditada: false, familiaId: null },
        { nome: 'Espeques e cordas extras', origem: 'generated', removido: false, qtyEditada: true, familiaId: f },
        { nome: 'Rede de descanso', origem: 'manual', removido: false, qtyEditada: false, familiaId: f },
      ]),
    );
    expect(resumo.map((i) => i.nome)).not.toContain('Rádio'); // manual removido não vai
    expect(conteudo.itens.every((i) => i.origem !== 'camping_adjust' && i.aprendizado === null && !i.estado.missing && i.estado.packState === 'todo')).toBe(true);
    // A viagem não muda por virar modelo.
    expect((await obterViagem(ctx, tripId))?.status).toBe('closed');
  });

  it('a faixa da 1.9 não se repete na viagem repetida; na criada de modelo, aparece na primeira abertura', async () => {
    const { ctx } = await novoBancoDeTeste();
    const anterior = await viagemFeita(ctx, { faltou: ['martelo'] });
    await removerItem(ctx, (await itemPorChave(ctx, anterior, 'martelo')).id);
    const modeloId = await salvarComoModelo(ctx, anterior, 'Serra');
    if (!modeloId) throw new Error('não salvou');

    const repetida = await repetirAUltima(ctx);
    if (!repetida.ok) throw new Error('não repetiu');
    const mudaramNaRepetida = itensQueMudaram(await lerItens(ctx, repetida.viagem.tripId)).length;
    expect(mudaramNaRepetida).toBeGreaterThan(0);
    expect(await abrirResumo(ctx, repetida.viagem.tripId, mudaramNaRepetida)).toBe(false);

    const doModelo = await criarDeModelo(ctx, modeloId);
    if (!doModelo.ok) throw new Error('não criou');
    const mudaramNoModelo = itensQueMudaram(await lerItens(ctx, doModelo.viagem.tripId)).length;
    expect(mudaramNoModelo).toBeGreaterThan(0);
    expect(await abrirResumo(ctx, doModelo.viagem.tripId, mudaramNoModelo)).toBe(true);
    expect(await abrirResumo(ctx, doModelo.viagem.tripId, mudaramNoModelo)).toBe(false);
  });

  it('criar de um modelo gera a lista com as respostas do modelo, os ajustes e o aprendizado; não conta como repetida', async () => {
    const { ctx } = await novoBancoDeTeste();
    const tripId = await viagemDeReferenciaUsada(ctx, { noites: 3, clima: 'hot' });
    const modeloId = await salvarComoModelo(ctx, tripId, 'Calor');
    if (!modeloId) throw new Error('não salvou');
    await viagemFeita(ctx, { faltou: ['martelo'], respostas: { clima: 'mild' } }); // a última agora é outra
    const medicao = await criarMedicaoDoApp(ctx);
    const r = await criarDeModelo(ctx, modeloId, { medicao });
    if (!r.ok) throw new Error('não criou');
    const { tripId: nova } = r.viagem;

    expect(await obterViagem(ctx, nova)).toMatchObject({ nights: 3, climate: 'hot', start_date: null, source_trip_id: null, status: 'packing', name: 'Viagem sem data' });
    expect(await itemPorChave(ctx, nova, 'vassourinha')).toMatchObject({ removed: 1 });
    expect(await itemPorChave(ctx, nova, 'espeques')).toMatchObject({ qty: 3, qty_edited: 1 });
    expect((await listarItens(ctx, nova)).filter((i) => i.name === 'Rede de descanso')).toHaveLength(1);
    // Aprendizado do histórico do aparelho (P44 D6): o martelo, removido no modelo, faltou na última viagem
    // fechada e volta com a marca.
    expect(await itemPorChave(ctx, nova, 'martelo')).toMatchObject({ learning_kind: 'missing', removed: 0 });
    const eventos = (await lerLoteDeEventos(ctx, 50)).map((e) => ({ name: e.name, props: JSON.parse(e.props) as Record<string, unknown> }));
    expect(eventos.filter((e) => e.name === 'trip_created').map((e) => e.props.from_previous)).toEqual([false]);
    expect(eventos.filter((e) => e.name === 'trip_repeated')).toEqual([]);
  });

  it('listar, renomear e apagar; modelo apagado some e não cria viagem', async () => {
    const { ctx } = await novoBancoDeTeste();
    const tripId = await viagemFeita(ctx);
    const a = await salvarComoModelo(ctx, tripId, 'Primeiro');
    const b = await salvarComoModelo(ctx, tripId, 'Segundo');
    if (!a || !b) throw new Error('não salvou');
    expect((await listarModelos(ctx)).map((m) => m.nome)).toEqual(['Segundo', 'Primeiro']);
    expect(await renomearModelo(ctx, a, 'Praia')).toBe(true);
    expect(await renomearModelo(ctx, a, 'Praia')).toBe(false);
    await expect(renomearModelo(ctx, a, '   ')).rejects.toThrow();
    await expect(renomearModelo(ctx, a, 'x'.repeat(TAMANHO_MAXIMO_DO_NOME + 1))).rejects.toThrow();
    expect((await obterModelo(ctx, a))?.nome).toBe('Praia');
    expect(await apagarModelo(ctx, a)).toBe(true);
    expect(await apagarModelo(ctx, a)).toBe(false);
    expect((await listarModelos(ctx)).map((m) => m.nome)).toEqual(['Segundo']);
    expect(await criarDeModelo(ctx, a)).toEqual({ ok: false, motivo: 'invalida' });
    expect(await listarViagens(ctx)).toHaveLength(1);
  });

  it('sem limite de quantidade na 0.1.0 (P18)', async () => {
    const { ctx } = await novoBancoDeTeste();
    const tripId = await viagemFeita(ctx);
    for (let i = 0; i < 25; i += 1) await salvarComoModelo(ctx, tripId, `Modelo ${String(i)}`);
    expect(await listarModelos(ctx)).toHaveLength(25);
  });

  it('modelo com conteúdo que não confere não cria viagem nem quebra', async () => {
    const { ctx } = await novoBancoDeTeste();
    const quebrado = await criarModelo(ctx, { nome: 'Quebrado', respostas: '{"tipo":"barco"}', itens: '[]' });
    expect(await criarDeModelo(ctx, quebrado)).toEqual({ ok: false, motivo: 'invalida' });
    expect(() => deColunas({ respostas: '{', itens: '[]' })).toThrow(ModeloInvalido);
    await expect(criarModelo(ctx, { nome: 'x', respostas: 'não é json', itens: '[]' })).rejects.toThrow();
    expect(await listarViagens(ctx)).toEqual([]);
  });

  it('o conteúdo vai e volta pelo banco sem perda', () => {
    const respostas: RespostasDaViagem = { ...REFERENCIA, dataDeIda: '18/12/2026', destino: 'Cunha' };
    const lista: ItemDaLista[] = [
      {
        ref: 'espeques@f1', catalogKey: 'espeques', nome: 'Espeques', categoria: 'abrigo', familiaId: 'f1', qty: 3, unidade: 'jogo', porPessoa: null,
        detalhe: null, tarefa: null, origem: 'generated', removido: false, qtyEditada: true, dependeDoCamping: false, nota: null,
        estado: { packState: 'in_car', needBuy: true, returnState: 'checked', missing: true, leftover: false }, aprendizado: { tipo: 'faltou' },
      },
      {
        ref: 'mochila@f1', catalogKey: 'mochila', nome: 'Mochila', categoria: 'abrigo', familiaId: 'f1', qty: 1, unidade: null, porPessoa: null,
        detalhe: null, tarefa: null, origem: 'generated', removido: false, qtyEditada: false, dependeDoCamping: false, nota: null,
        estado: { packState: 'todo', needBuy: false, returnState: 'unchecked', missing: false, leftover: false }, aprendizado: null,
      },
    ];
    expect(lista.map(entraNoModelo)).toEqual([true, false]);
    const conteudo = conteudoDaViagem(respostas, lista, ['f1']);
    expect(deColunas(paraColunas(conteudo))).toEqual(conteudo);
    expect(conteudo.itens[0]).toMatchObject({ ref: `espeques@${familiaDoModelo(0)}`, familiaId: familiaDoModelo(0), aprendizado: null, estado: { packState: 'todo', missing: false } });
  });
});
