import { aplicarAprendizado, carregarCatalogo, reduzirQuantidade } from '@campinguim/core';
import { describe, expect, it } from 'vitest';

import type { ContextoDeAcesso } from '../dados/acesso/contexto';
import { alterarItem, listarItens, removerItem, type Item } from '../dados/acesso/itens';
import { lerEstado, lerLoteDeEventos } from '../dados/acesso/local';
import { alterarViagem, apagarViagem, listarFamilias, obterViagem } from '../dados/acesso/viagens';
import type { SituacaoDaViagem } from '../dados/valores';
import { novoBancoDeTeste } from '../dados/__testes__/bancoDeTeste';
import { semId } from '../lista/conversao';
import { garantirLista, lerItens, recalcularEGravar } from '../lista/gravar';
import { quantidadeDoItem } from '../lista/modelo';
import { criarMedicaoDoApp } from '../medicao';
import { t, textos } from '../textos';
import { RESPOSTAS_PADRAO, type RespostasDaViagem } from '../viagens/formulario';
import { gravarNovaViagem } from '../viagens/gravar';
import { concluirVolta } from '../volta/estado';
import {
  concluirEmCasa,
  ehConsumivel,
  emCasaDisponivel,
  itensDeEmCasa,
  lerEmCasa,
  respostaDepoisDoToque,
  respostaDoItem,
  responder,
  situacaoDeEmCasa,
} from './emCasa';
import { historicoDoAparelho, viagensDoHistorico } from './historico';
import { abrirResumo, chaveDoResumo, desfazer, itensQueMudaram, linhaDoResumo, marcaDoItem, textoSobrou } from './mudancas';

// Feature 1.9 (PRD E1-11; SPEC §5 "Aprendizado", §7 "Em casa", §9 "Sobras"; decisões P6, P17, P40, P42).
// Contra o SQLite do Node, como a 1.2, a 1.4 e a 1.8. A regra das sobras e do "faltou" é do core
// (`aplicarAprendizado`, testada lá); aqui, o que o app escolhe e grava: as perguntas de Em casa, o
// histórico do aparelho, a lista nova com o aprendizado, a marca, o desfazer e o recálculo.
const catalogo = carregarCatalogo();
const REFERENCIA: RespostasDaViagem = { ...RESPOSTAS_PADRAO, tipo: 'tent_car', noites: 2, criancas: 2, pets: 1, clima: 'cold' };
const semAvisoDa16 = { aoCriarViagemComData: () => undefined };
const CONSUMIVEIS = ['agua', 'gas', 'gelo', 'carvao', 'sacos_lixo', 'papel_hig', 'papel_toalha', 'fraldas', 'lencos', 'racao'];

let dia = 1;
/** Uma data de ida nova a cada viagem, em ordem (o histórico ordena pela data de ida). */
const proximaData = () => {
  const d = dia++;
  return `${String(((d - 1) % 28) + 1).padStart(2, '0')}/${String(Math.floor((d - 1) / 28) + 1).padStart(2, '0')}/2027`;
};

async function novaViagem(ctx: ContextoDeAcesso, respostas: Partial<RespostasDaViagem> = {}, comData = true): Promise<string> {
  const r = await gravarNovaViagem(ctx, { ...REFERENCIA, ...respostas, dataDeIda: comData ? proximaData() : '' }, semAvisoDa16);
  if (!r.ok) throw new Error('respostas inválidas');
  await garantirLista(ctx, r.viagem.tripId);
  return r.viagem.tripId;
}

async function itemPorChave(ctx: ContextoDeAcesso, tripId: string, chave: string): Promise<Item> {
  const item = (await listarItens(ctx, tripId, { incluirRemovidos: true })).find((i) => i.catalog_key === chave);
  if (!item) throw new Error(`sem ${chave}`);
  return item;
}

const itemOuNada = async (ctx: ContextoDeAcesso, tripId: string, chave: string) =>
  (await listarItens(ctx, tripId, { incluirRemovidos: true })).find((i) => i.catalog_key === chave) ?? null;

/** Uma viagem que passou por Em casa: as marcas gravadas e o estado (`closed` por padrão). */
async function viagemFeita(
  ctx: ContextoDeAcesso,
  { sobrou = [], faltou = [], status = 'closed', respostas = {} }: { sobrou?: string[]; faltou?: string[]; status?: SituacaoDaViagem; respostas?: Partial<RespostasDaViagem> } = {},
): Promise<string> {
  const tripId = await novaViagem(ctx, respostas);
  for (const chave of sobrou) await responder(ctx, (await itemPorChave(ctx, tripId, chave)).id, 'sobrou');
  for (const chave of faltou) await responder(ctx, (await itemPorChave(ctx, tripId, chave)).id, 'faltou');
  await alterarViagem(ctx, tripId, { status });
  return tripId;
}

describe('Em casa: quem é perguntado (P17, P40 D3)', () => {
  it('os 10 consumíveis do catálogo são os da decisão de 26/11/2026', () => {
    expect(catalogo.itens.filter((i) => i.consumivel).map((i) => i.key).sort()).toEqual([...CONSUMIVEIS].sort());
  });

  it('só os consumíveis que estão na lista, sem os removidos, na ordem da lista', async () => {
    const { ctx } = await novoBancoDeTeste();
    const tripId = await novaViagem(ctx);
    await removerItem(ctx, (await itemPorChave(ctx, tripId, 'papel_toalha')).id);
    const perguntados = itensDeEmCasa(await lerItens(ctx, tripId));
    const chaves = perguntados.map((i) => i.catalogKey);
    // A viagem de referência tem 2 crianças (lenços), 1 pet (ração), sem menores de 5 (sem fraldas).
    expect(chaves).toEqual(['gas', 'sacos_lixo', 'carvao', 'agua', 'gelo', 'papel_hig', 'lencos', 'racao']);
    expect(perguntados.every((i) => ehConsumivel(i))).toBe(true);
  });

  it('o que faltou na estadia aparece já respondido "faltou", mesmo fora dos consumíveis', async () => {
    const { ctx } = await novoBancoDeTeste();
    const tripId = await novaViagem(ctx);
    await alterarItem(ctx, (await itemPorChave(ctx, tripId, 'lanterna')).id, { missing: true });
    await alterarItem(ctx, (await itemPorChave(ctx, tripId, 'gelo')).id, { missing: true });
    const perguntados = itensDeEmCasa(await lerItens(ctx, tripId));
    expect(perguntados.map((i) => i.catalogKey)).toContain('lanterna');
    expect(perguntados.filter((i) => respostaDoItem(i) === 'faltou').map((i) => i.catalogKey).sort()).toEqual(['gelo', 'lanterna']);
  });
});

describe('Em casa: respostas e gravação', () => {
  it('"sobrou" e "faltou" são excludentes; tocar de novo desmarca', () => {
    expect(respostaDepoisDoToque(null, 'sobrou')).toBe('sobrou');
    expect(respostaDepoisDoToque('sobrou', 'faltou')).toBe('faltou');
    expect(respostaDepoisDoToque('faltou', 'faltou')).toBeNull();
    expect(respostaDoItem({ estado: { packState: 'todo', needBuy: false, returnState: 'unchecked', missing: true, leftover: true } })).toBe('faltou');
  });

  it('"sobrou" grava leftover = 1 e tira missing do mesmo item; "faltou" o contrário; nada limpa os dois', async () => {
    const { ctx } = await novoBancoDeTeste();
    const tripId = await novaViagem(ctx);
    const gas = (await itemPorChave(ctx, tripId, 'gas')).id;
    await alterarItem(ctx, gas, { missing: true });
    await responder(ctx, gas, 'sobrou');
    expect(await itemPorChave(ctx, tripId, 'gas')).toMatchObject({ leftover: 1, missing: 0 });
    await responder(ctx, gas, 'faltou');
    expect(await itemPorChave(ctx, tripId, 'gas')).toMatchObject({ leftover: 0, missing: 1 });
    await responder(ctx, gas, null);
    expect(await itemPorChave(ctx, tripId, 'gas')).toMatchObject({ leftover: 0, missing: 0 });
    expect(await responder(ctx, gas, null)).toBe(false);
  });

  it('medição: leftover_marked e missing_marked com catalog_key quando a marca liga, nunca ao desligar nem repetido', async () => {
    const { ctx } = await novoBancoDeTeste();
    const medicao = await criarMedicaoDoApp(ctx);
    const tripId = await novaViagem(ctx);
    const gas = (await itemPorChave(ctx, tripId, 'gas')).id;
    const gelo = (await itemPorChave(ctx, tripId, 'gelo')).id;
    await responder(ctx, gas, 'sobrou', medicao);
    await responder(ctx, gas, 'sobrou', medicao);
    await responder(ctx, gas, null, medicao);
    await responder(ctx, gelo, 'faltou', medicao);
    const eventos = (await lerLoteDeEventos(ctx, 100)).filter((e) => e.name === 'leftover_marked' || e.name === 'missing_marked');
    expect(eventos.map((e) => [e.name, JSON.parse(e.props) as unknown])).toEqual([
      ['leftover_marked', { catalog_key: 'gas' }],
      ['missing_marked', { catalog_key: 'gelo' }],
    ]);
  });

  it('Em casa abre depois da volta concluída; concluir fecha a viagem (returning → closed); sair no meio não fecha', async () => {
    const { ctx } = await novoBancoDeTeste();
    const tripId = await novaViagem(ctx);
    await alterarViagem(ctx, tripId, { status: 'returning' });
    expect(situacaoDeEmCasa('returning', false)).toBe('antesDaVolta');
    expect(await emCasaDisponivel(ctx, { id: tripId, status: 'returning' })).toBe(false);
    expect((await lerEmCasa(ctx, tripId))?.situacao).toBe('antesDaVolta');
    await concluirVolta(ctx, tripId);
    expect(await emCasaDisponivel(ctx, { id: tripId, status: 'returning' })).toBe(true);
    expect((await lerEmCasa(ctx, tripId))?.situacao).toBe('aberta');
    // Responder e sair: a resposta fica e a viagem continua em `returning` (P40 D4).
    await responder(ctx, (await itemPorChave(ctx, tripId, 'gas')).id, 'sobrou');
    const lida = await lerEmCasa(ctx, tripId);
    expect(lida?.itens.find((i) => i.catalogKey === 'gas')?.estado.leftover).toBe(true);
    expect((await obterViagem(ctx, tripId))?.status).toBe('returning');
    expect(await concluirEmCasa(ctx, tripId)).toBe(true);
    expect((await obterViagem(ctx, tripId))?.status).toBe('closed');
    expect((await lerEmCasa(ctx, tripId))?.situacao).toBe('fechada');
    expect(await emCasaDisponivel(ctx, { id: tripId, status: 'closed' })).toBe(false);
    // Em outro estado, concluir não muda nada.
    expect(await concluirEmCasa(ctx, tripId)).toBe(false);
    const outra = await novaViagem(ctx);
    expect(await concluirEmCasa(ctx, outra)).toBe(false);
    expect((await obterViagem(ctx, outra))?.status).toBe('packing');
  });
});

describe('histórico do aparelho (P40 D2)', () => {
  it('só viagens fechadas, não apagadas, de qualquer tipo, da mais recente para a mais antiga pela data de ida', async () => {
    const { ctx } = await novoBancoDeTeste();
    const a = await viagemFeita(ctx);
    const b = await viagemFeita(ctx, { respostas: { tipo: 'backpack' } });
    const parada = await viagemFeita(ctx, { status: 'returning' });
    const apagada = await viagemFeita(ctx);
    await apagarViagem(ctx, apagada);
    const c = await viagemFeita(ctx, { respostas: { tipo: 'motorhome' } });
    // Ida antes de todas, criada por último: vai para o fim.
    await alterarViagem(ctx, a, { start_date: '2026-01-10' });
    expect((await viagensDoHistorico(ctx)).map((v) => v.id)).toEqual([c, b, a]);
    expect((await viagensDoHistorico(ctx, c)).map((v) => v.id)).toEqual([b, a]);
    expect((await viagensDoHistorico(ctx)).map((v) => v.id)).not.toContain(parada);
  });

  it('sem data de ida, vale a data de criação', async () => {
    const { ctx } = await novoBancoDeTeste();
    const r = await gravarNovaViagem(ctx, { ...REFERENCIA, dataDeIda: '' }, semAvisoDa16);
    if (!r.ok) throw new Error('respostas inválidas');
    await alterarViagem(ctx, r.viagem.tripId, { status: 'closed' });
    const antiga = await viagemFeita(ctx);
    await alterarViagem(ctx, antiga, { start_date: '2000-01-01' });
    // A criação é de hoje (relógio dos testes): vem antes da viagem de 2000.
    expect((await viagensDoHistorico(ctx)).map((v) => v.id)).toEqual([r.viagem.tripId, antiga]);
  });

  it('lê para trás só enquanto alguma sobra continua seguida', async () => {
    const { ctx } = await novoBancoDeTeste();
    await viagemFeita(ctx, { sobrou: ['gelo'] });
    await viagemFeita(ctx, { sobrou: ['gas'] });
    await viagemFeita(ctx, { sobrou: ['gas', 'carvao'] });
    await viagemFeita(ctx, { sobrou: ['carvao'] });
    const nova = await novaViagem(ctx);
    const historico = await historicoDoAparelho(ctx, await listarFamilias(ctx, nova), { excluir: nova });
    // carvão (4), carvão e gás (3), gás (2): o gelo da 1 já não conta.
    expect(historico).toHaveLength(3);
  });
});

describe('aprendizado na lista nova (E1-11, P40 D6)', () => {
  it('viagem do zero sem histórico: lista sem marcas', async () => {
    const { ctx } = await novoBancoDeTeste();
    const tripId = await novaViagem(ctx);
    expect(itensQueMudaram(await lerItens(ctx, tripId))).toEqual([]);
  });

  it('uma sobra não reduz; duas viagens seguidas reduzem uma vez, com aviso e os campos do aprendizado', async () => {
    const { ctx } = await novoBancoDeTeste();
    await viagemFeita(ctx, { sobrou: ['gas', 'gelo'] });
    const depoisDeUma = await novaViagem(ctx);
    expect(await itemPorChave(ctx, depoisDeUma, 'gas')).toMatchObject({ qty: 2, learning_kind: null });

    await viagemFeita(ctx, { sobrou: ['gas', 'gelo'] });
    const depoisDeDuas = await novaViagem(ctx);
    // Viagem de referência: gás 2 e gelo 2 vão a 1 na segunda sobra (2 vai a 1).
    for (const chave of ['gas', 'gelo']) {
      expect(await itemPorChave(ctx, depoisDeDuas, chave)).toMatchObject({
        qty: 1,
        learning_kind: 'reduced',
        learning_qty_before: 2,
        learning_percent: 25,
        learning_steps: 1,
      });
    }
    const gas = (await lerItens(ctx, depoisDeDuas)).find((i) => i.catalogKey === 'gas');
    expect(gas && marcaDoItem(gas)).toBe(t('aprendizado.reduzido', { sobrou: textoSobrou(), de: '2', para: '1' }));
    expect(textoSobrou()).toBe('sobrou da última vez');
  });

  it('a série 10 → 8 → 6 → 5 → 4 → 3 → 2 → 1 (sacos de lixo, 4 noites), uma redução a mais por viagem seguida', async () => {
    const { ctx } = await novoBancoDeTeste();
    const esperado = [10, 10, 8, 6, 5, 4, 3, 2, 1, 1];
    for (let sobras = 0; sobras < esperado.length; sobras += 1) {
      if (sobras > 0) await viagemFeita(ctx, { sobrou: ['sacos_lixo'] });
      const nova = await novaViagem(ctx, { noites: 4 });
      const sacos = await itemPorChave(ctx, nova, 'sacos_lixo');
      expect(sacos.qty, `${String(sobras)} sobras`).toBe(esperado[sobras]);
      if (sobras >= 2) expect(sacos).toMatchObject({ learning_kind: 'reduced', learning_qty_before: 10, learning_steps: sobras - 1 });
      else expect(sacos.learning_kind).toBeNull();
    }
  });

  it('item que já está em 1 vem só sinalizado ("sobrou da última vez")', async () => {
    const { ctx } = await novoBancoDeTeste();
    await viagemFeita(ctx, { sobrou: ['carvao'] });
    await viagemFeita(ctx, { sobrou: ['carvao'] });
    const nova = await novaViagem(ctx);
    expect(await itemPorChave(ctx, nova, 'carvao')).toMatchObject({ qty: 1, learning_kind: 'flagged', learning_steps: null });
    const carvao = (await lerItens(ctx, nova)).find((i) => i.catalogKey === 'carvao');
    expect(carvao && marcaDoItem(carvao)).toBe('sobrou da última vez');
  });

  it('uma viagem sem a sobra quebra a sequência e zera a contagem; viagem não fechada não conta', async () => {
    const { ctx } = await novoBancoDeTeste();
    await viagemFeita(ctx, { sobrou: ['sacos_lixo'] });
    await viagemFeita(ctx, { sobrou: ['sacos_lixo'] });
    await viagemFeita(ctx, { sobrou: [] });
    await viagemFeita(ctx, { sobrou: ['sacos_lixo'] });
    await viagemFeita(ctx, { sobrou: ['sacos_lixo'], status: 'returning' });
    const nova = await novaViagem(ctx, { noites: 4 });
    expect(await itemPorChave(ctx, nova, 'sacos_lixo')).toMatchObject({ qty: 10, learning_kind: null });
  });

  it('só consumível é reduzido (lanterna sobrou duas vezes e não muda)', async () => {
    const { ctx } = await novoBancoDeTeste();
    await viagemFeita(ctx, { sobrou: ['lanterna'] });
    await viagemFeita(ctx, { sobrou: ['lanterna'] });
    const nova = await novaViagem(ctx);
    expect(await itemPorChave(ctx, nova, 'lanterna')).toMatchObject({ qty: 2, learning_kind: null });
  });

  it('"faltou" na última viagem: o item fora da lista entra (com a família da viagem nova); o que já estava não ganha marca', async () => {
    const { ctx } = await novoBancoDeTeste();
    // Frio: a manta (por pessoa) está na lista; faltou. A lanterna também faltou.
    await viagemFeita(ctx, { faltou: ['manta', 'lanterna'] });
    const nova = await novaViagem(ctx, { clima: 'mild' });
    const [familia] = await listarFamilias(ctx, nova);
    const manta = await itemPorChave(ctx, nova, 'manta');
    expect(manta).toMatchObject({ learning_kind: 'missing', origin: 'manual', family_id: familia?.id, removed: 0, missing: 0 });
    expect(manta.item_ref).toBe(`faltou:manta@${familia?.id ?? ''}`);
    expect(await itemPorChave(ctx, nova, 'lanterna')).toMatchObject({ learning_kind: null, origin: 'generated' });
    const lida = (await lerItens(ctx, nova)).find((i) => i.catalogKey === 'manta');
    expect(lida && linhaDoResumo(lida)).toBe(t('aprendizado.linha', { nome: 'Manta extra', marca: textos.aprendizado.faltouNaUltima }));
    // Só a última viagem fechada conta para o "faltou".
    await viagemFeita(ctx, { respostas: { clima: 'mild' } });
    expect(await itemOuNada(ctx, await novaViagem(ctx, { clima: 'mild' }), 'manta')).toBeNull();
  });

  it('"faltou" num item que a pessoa tinha removido o traz de volta (lista com removidos, como a repetição da 1.10)', async () => {
    const { ctx } = await novoBancoDeTeste();
    await viagemFeita(ctx, { faltou: ['lanterna'] });
    const nova = await novaViagem(ctx);
    const familias = await listarFamilias(ctx, nova);
    const historico = await historicoDoAparelho(ctx, familias, { excluir: nova });
    const lista = (await lerItens(ctx, nova)).map(semId).map((i) => (i.catalogKey === 'lanterna' ? { ...i, removido: true } : i));
    const r = aplicarAprendizado(lista, historico, catalogo);
    expect(r.lista.find((i) => i.catalogKey === 'lanterna')).toMatchObject({ removido: false, aprendizado: { tipo: 'faltou' } });
  });

  it('quantidade editada à mão não é reduzida', async () => {
    const { ctx } = await novoBancoDeTeste();
    await viagemFeita(ctx, { sobrou: ['gas'] });
    await viagemFeita(ctx, { sobrou: ['gas'] });
    const nova = await novaViagem(ctx);
    const historico = await historicoDoAparelho(ctx, await listarFamilias(ctx, nova), { excluir: nova });
    const lista = (await lerItens(ctx, nova)).map(semId).map((i) => (i.catalogKey === 'gas' ? { ...i, qty: 2, qtyEditada: true, aprendizado: null } : i));
    expect(aplicarAprendizado(lista, historico, catalogo).lista.find((i) => i.catalogKey === 'gas')).toMatchObject({ qty: 2, aprendizado: null });
  });

  it('a água reduzida mostra só o número de galões (o detalhe em litros era da quantidade cheia)', async () => {
    const { ctx } = await novoBancoDeTeste();
    await viagemFeita(ctx, { sobrou: ['agua'] });
    await viagemFeita(ctx, { sobrou: ['agua'] });
    const agua = (await lerItens(ctx, await novaViagem(ctx))).find((i) => i.catalogKey === 'agua');
    expect(agua?.aprendizado?.tipo).toBe('reduzido');
    expect(agua && quantidadeDoItem(agua)).not.toMatch(/ L /);
  });
});

describe('desfazer e recálculo (SPEC §5; P42)', () => {
  it('desfazer a redução volta a quantidade anterior e a marca some; no "faltou", só a marca some', async () => {
    const { ctx } = await novoBancoDeTeste();
    await viagemFeita(ctx, { sobrou: ['sacos_lixo'], faltou: ['manta'] });
    await viagemFeita(ctx, { sobrou: ['sacos_lixo'], faltou: ['manta'] });
    const nova = await novaViagem(ctx, { noites: 4, clima: 'mild' });
    const sacos = await itemPorChave(ctx, nova, 'sacos_lixo');
    expect(sacos.qty).toBe(8);
    expect(await desfazer(ctx, nova, sacos.id)).toBe(true);
    expect(await itemPorChave(ctx, nova, 'sacos_lixo')).toMatchObject({ qty: 10, learning_kind: null, learning_qty_before: null, learning_steps: null });
    const manta = await itemPorChave(ctx, nova, 'manta');
    expect(await desfazer(ctx, nova, manta.id)).toBe(true);
    expect(await itemPorChave(ctx, nova, 'manta')).toMatchObject({ learning_kind: null, removed: 0 });
    // Sem marca, nada a desfazer.
    expect(await desfazer(ctx, nova, manta.id)).toBe(false);
  });

  it('o recálculo (1.2) preserva a redução acumulada sobre a quantidade nova, até desfazer', async () => {
    const { ctx } = await novoBancoDeTeste();
    for (let i = 0; i < 3; i += 1) await viagemFeita(ctx, { sobrou: ['sacos_lixo'] });
    const nova = await novaViagem(ctx, { noites: 4 });
    expect(await itemPorChave(ctx, nova, 'sacos_lixo')).toMatchObject({ qty: 6, learning_steps: 2 });
    // 9 noites: D = 10, sacos = 20; duas reduções: 20 → 15 → 12.
    await alterarViagem(ctx, nova, { nights: 9 });
    await recalcularEGravar(ctx, nova);
    expect(await itemPorChave(ctx, nova, 'sacos_lixo')).toMatchObject({ qty: reduzirQuantidade(20, 25, 2), learning_qty_before: 20, learning_steps: 2 });
    expect(reduzirQuantidade(20, 25, 2)).toBe(12);
    await desfazer(ctx, nova, (await itemPorChave(ctx, nova, 'sacos_lixo')).id);
    await alterarViagem(ctx, nova, { nights: 4 });
    await recalcularEGravar(ctx, nova);
    expect(await itemPorChave(ctx, nova, 'sacos_lixo')).toMatchObject({ qty: 10, learning_kind: null });
  });
});

describe('faixa de resumo (P40 D5)', () => {
  it('abre só na primeira abertura com mudanças, e grava que foi mostrada', async () => {
    const { ctx } = await novoBancoDeTeste();
    const tripId = await novaViagem(ctx);
    expect(await abrirResumo(ctx, tripId, 0)).toBe(false);
    expect(await lerEstado(ctx, chaveDoResumo(tripId))).toBeNull();
    expect(await abrirResumo(ctx, tripId, 2)).toBe(true);
    expect(await abrirResumo(ctx, tripId, 2)).toBe(false);
  });

  it('a contagem e o título do resumo saem do arquivo de textos (o mesmo título da 1.10)', () => {
    expect(t('aprendizado.mudaram', { n: 1 })).toBe('1 item mudou pela última viagem.');
    expect(t('aprendizado.mudaram', { n: 3 })).toBe('3 itens mudaram pela última viagem.');
    expect(textos.novaViagem.oQueMudou).toBe('O que mudou pela última viagem');
  });
});
