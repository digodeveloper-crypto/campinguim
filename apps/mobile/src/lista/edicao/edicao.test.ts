import { carregarCatalogo, type ItemDaLista } from '@campinguim/core';
import { describe, expect, it } from 'vitest';

import { lerLoteDeEventos } from '../../dados/acesso/local';
import { listarItens, obterItem } from '../../dados/acesso/itens';
import { novoBancoDeTeste } from '../../dados/__testes__/bancoDeTeste';
import { criarMedicaoDoApp } from '../../medicao';
import { RESPOSTAS_PADRAO, type RespostasDaViagem } from '../../viagens/formulario';
import { gravarNovaViagem } from '../../viagens/gravar';
import { garantirLista, lerItens, recalcularEGravar } from '../gravar';
import { quantidadeDoItem, secoesDaLista } from '../modelo';
import { salvarRespostas } from '../respostas';
import { adicionarNaLista, mudarNota, mudarQuantidade, removerDaLista, renomearItem, restaurarNaLista } from './operacoes';
import { conferirNome, conferirNota, conferirQuantidade, LIMITES_DA_EDICAO } from './validacao';

// Feature 1.3 (editar a lista e recalcular; PRD E1-04) contra o SQLite do Node, como a 1.2. Viagem de
// referência da SPEC, seção 9: barraca com carro, 2 noites, 2 adultos, 2 crianças, 1 pet, frio, sem chuva.
const catalogo = carregarCatalogo();
const REFERENCIA: RespostasDaViagem = { ...RESPOSTAS_PADRAO, tipo: 'tent_car', noites: 2, criancas: 2, pets: 1, clima: 'cold' };
const semAvisoDa16 = { aoCriarViagemComData: () => undefined };

async function comLista(respostas: RespostasDaViagem = REFERENCIA) {
  const banco = await novoBancoDeTeste();
  const r = await gravarNovaViagem(banco.ctx, respostas, semAvisoDa16);
  if (!r.ok) throw new Error('respostas inválidas');
  const v = { ...banco, tripId: r.viagem.tripId, familyId: r.viagem.familyId };
  await garantirLista(v.ctx, v.tripId);
  return v;
}
type Viagem = Awaited<ReturnType<typeof comLista>>;

const idDe = async (v: Viagem, chave: string) => {
  const linha = (await listarItens(v.ctx, v.tripId, { incluirRemovidos: true })).find((l) => l.catalog_key === chave);
  if (!linha) throw new Error(`item ${chave} não está na lista`);
  return linha.id;
};
const itens = (v: Viagem) => lerItens(v.ctx, v.tripId);
const porChave = (todos: readonly ItemDaLista[], chave: string) => todos.filter((i) => i.catalogKey === chave);
const um = (todos: readonly ItemDaLista[], chave: string) => {
  const achados = porChave(todos, chave);
  expect(achados, chave).toHaveLength(1);
  return achados[0] as ItemDaLista;
};
const visiveis = (todos: Parameters<typeof secoesDaLista>[0]) => secoesDaLista(todos, catalogo).flatMap((s) => s.itens);
const eventos = async (v: Viagem, nome: string) => (await lerLoteDeEventos(v.ctx, 100)).filter((e) => e.name === nome).map((e) => JSON.parse(e.props) as unknown);

describe('conferir o que a pessoa digita', () => {
  it('nome vazio ou só com espaços é recusado, com mensagem em português; o resto perde os espaços das pontas', () => {
    expect(conferirNome('   ')).toEqual({ ok: false, erro: 'Escreva o nome do item.' });
    expect(conferirNome('  Lanterna de cabeça ')).toEqual({ ok: true, valor: 'Lanterna de cabeça' });
    expect(conferirNome('x'.repeat(LIMITES_DA_EDICAO.nome + 1))).toEqual({ ok: false, erro: 'O nome tem no máximo 120 letras.' });
    expect(conferirNome('x'.repeat(LIMITES_DA_EDICAO.nome)).ok).toBe(true);
  });

  it('quantidade negativa, fracionária, zero ou grande demais é recusada', () => {
    for (const ruim of [-1, 0, 1.5, Number.NaN, Number.POSITIVE_INFINITY, 1000]) {
      expect(conferirQuantidade(ruim), String(ruim)).toEqual({ ok: false, erro: 'A quantidade é um número inteiro, de 1 a 999.' });
    }
    expect(conferirQuantidade(1)).toEqual({ ok: true, valor: 1 });
    expect(conferirQuantidade(999).ok).toBe(true);
  });

  it('nota em branco vira nula; nota longa demais é recusada', () => {
    expect(conferirNota('  \n ')).toEqual({ ok: true, valor: null });
    expect(conferirNota(' a de rosca ')).toEqual({ ok: true, valor: 'a de rosca' });
    expect(conferirNota('x'.repeat(501))).toEqual({ ok: false, erro: 'A nota tem no máximo 500 letras.' });
  });
});

describe('renomear, mudar a quantidade e anotar (E1-04)', () => {
  it('renomear grava o nome e não marca a quantidade como editada', async () => {
    const v = await comLista();
    const id = await idDe(v, 'lanterna');
    expect(await renomearItem(v.ctx, id, '  Lanterna de cabeça ')).toEqual({ ok: true });
    const linha = await obterItem(v.ctx, id);
    expect(linha).toMatchObject({ name: 'Lanterna de cabeça', qty: 2, qty_edited: 0 });
  });

  it('nome vazio não grava nada', async () => {
    const v = await comLista();
    const id = await idDe(v, 'lanterna');
    expect(await renomearItem(v.ctx, id, ' ')).toEqual({ ok: false, erro: 'Escreva o nome do item.' });
    expect((await obterItem(v.ctx, id))?.name).toBe('Lanterna');
  });

  it('mudar a quantidade grava qty e qty_edited; o mesmo valor não marca nada', async () => {
    const v = await comLista();
    const id = await idDe(v, 'lanterna');
    expect(await mudarQuantidade(v.ctx, id, 2)).toEqual({ ok: true });
    expect(await obterItem(v.ctx, id)).toMatchObject({ qty: 2, qty_edited: 0 });
    expect(await mudarQuantidade(v.ctx, id, 5)).toEqual({ ok: true });
    expect(await obterItem(v.ctx, id)).toMatchObject({ qty: 5, qty_edited: 1 });
  });

  it('quantidade inválida e item sem quantidade (tarefa) são recusados e nada muda', async () => {
    const v = await comLista();
    const id = await idDe(v, 'lanterna');
    expect((await mudarQuantidade(v.ctx, id, -3)).ok).toBe(false);
    expect((await mudarQuantidade(v.ctx, id, 2.5)).ok).toBe(false);
    expect(await obterItem(v.ctx, id)).toMatchObject({ qty: 2, qty_edited: 0 });
    const tarefa = await idDe(v, 'refeicoes');
    expect(await mudarQuantidade(v.ctx, tarefa, 3)).toEqual({ ok: false, erro: 'Este item não tem quantidade.' });
  });

  it('a nota é gravada e, em branco, apagada (vira nulo)', async () => {
    const v = await comLista();
    const id = await idDe(v, 'gas');
    await mudarNota(v.ctx, id, ' o de rosca ');
    expect((await obterItem(v.ctx, id))?.note).toBe('o de rosca');
    await mudarNota(v.ctx, id, '   ');
    expect((await obterItem(v.ctx, id))?.note).toBeNull();
  });

  it('item que não existe (apagado por outro caminho) volta com a mensagem, sem erro', async () => {
    const v = await comLista();
    const falta = 'nao-existe';
    expect(await renomearItem(v.ctx, falta, 'a')).toEqual({ ok: false, erro: 'Este item não está mais na lista.' });
    expect((await mudarNota(v.ctx, falta, 'a')).ok).toBe(false);
    expect((await mudarQuantidade(v.ctx, falta, 3)).ok).toBe(false);
    expect((await removerDaLista(v.ctx, falta)).ok).toBe(false);
    expect((await restaurarNaLista(v.ctx, falta)).ok).toBe(false);
  });

  it('a quantidade editada não mostra mais o detalhe (P12): "36 L em 8 galões" vira "4 galões de 5 L"', async () => {
    const v = await comLista();
    const id = await idDe(v, 'agua');
    expect(quantidadeDoItem(um(await itens(v), 'agua'), catalogo)).toBe('36 L em 8 galões de 5 L');
    await mudarQuantidade(v.ctx, id, 4);
    expect(quantidadeDoItem(um(await itens(v), 'agua'), catalogo)).toBe('4 galões de 5 L');
  });

  it('renomear, mudar a quantidade e anotar não registram evento (a B6 não tem esses eventos)', async () => {
    const v = await comLista();
    const id = await idDe(v, 'gas');
    await renomearItem(v.ctx, id, 'Gás do fogareiro');
    await mudarQuantidade(v.ctx, id, 4);
    await mudarNota(v.ctx, id, 'a');
    expect(await lerLoteDeEventos(v.ctx, 100)).toEqual([]);
  });
});

describe('remover e restaurar (E1-04)', () => {
  it('remover marca removed e o item some da lista visível; restaurar o traz de volta', async () => {
    const v = await comLista();
    const id = await idDe(v, 'grelha');
    expect(await removerDaLista(v.ctx, id)).toEqual({ ok: true });
    expect(await obterItem(v.ctx, id)).toMatchObject({ removed: 1 });
    const depois = await itens(v);
    expect(visiveis(depois).map((i) => i.catalogKey)).not.toContain('grelha');
    expect(um(depois, 'grelha').removido).toBe(true);
    expect(await restaurarNaLista(v.ctx, id)).toEqual({ ok: true });
    expect(visiveis(await itens(v)).map((i) => i.catalogKey)).toContain('grelha');
  });

  it('remover registra item_removed com a chave do catálogo, ou is_custom no item escrito à mão; nunca o nome', async () => {
    const v = await comLista();
    const medicao = await criarMedicaoDoApp(v.ctx);
    await removerDaLista(v.ctx, await idDe(v, 'grelha'), { medicao });
    const escrito = await adicionarNaLista(v.ctx, v.tripId, { tipo: 'livre', nome: 'Rede de descanso', categoria: 'lazer_documentos', qty: 1 }, { medicao });
    if (!escrito.ok) throw new Error(escrito.erro);
    await removerDaLista(v.ctx, escrito.itemId, { medicao });
    expect(await eventos(v, 'item_removed')).toEqual([{ catalog_key: 'grelha' }, { is_custom: true }]);
    expect(JSON.stringify(await lerLoteDeEventos(v.ctx, 100))).not.toContain('Rede de descanso');
  });

  it('remover de novo o que já está removido não registra outro evento; restaurar não registra nenhum', async () => {
    const v = await comLista();
    const medicao = await criarMedicaoDoApp(v.ctx);
    const id = await idDe(v, 'grelha');
    await removerDaLista(v.ctx, id, { medicao });
    await removerDaLista(v.ctx, id, { medicao });
    await restaurarNaLista(v.ctx, id);
    expect(await eventos(v, 'item_removed')).toHaveLength(1);
    expect((await lerLoteDeEventos(v.ctx, 100)).map((e) => e.name)).toEqual(['item_removed']);
  });
});

describe('o que o recálculo preserva (SPEC, seção 9: L5 a L8)', () => {
  it('L5: remover a grelha e mudar as noites para 3 — a grelha continua removida; gás 3, sacos de lixo 8, mudas 4 por pessoa', async () => {
    const v = await comLista();
    await removerDaLista(v.ctx, await idDe(v, 'grelha'));
    const r = await salvarRespostas(v.ctx, v.tripId, { ...REFERENCIA, noites: 3 }, '');
    expect(r.ok).toBe(true);
    const todos = await itens(v);
    expect(um(todos, 'grelha').removido).toBe(true);
    expect(visiveis(todos).map((i) => i.catalogKey)).not.toContain('grelha');
    expect(um(todos, 'gas').qty).toBe(3);
    expect(um(todos, 'sacos_lixo').qty).toBe(8);
    expect(um(todos, 'mudas').porPessoa).toBe(4);
    expect(um(todos, 'mudas').qty).toBe(16);
  });

  it('L6: adicionar "rede de descanso" à mão e recalcular — o item continua, sem alteração', async () => {
    const v = await comLista();
    const nova = await adicionarNaLista(v.ctx, v.tripId, { tipo: 'livre', nome: 'rede de descanso', categoria: 'lazer_documentos', qty: 1 });
    if (!nova.ok) throw new Error(nova.erro);
    const antes = await obterItem(v.ctx, nova.itemId);
    await salvarRespostas(v.ctx, v.tripId, { ...REFERENCIA, noites: 4, clima: 'hot' }, '');
    expect(await obterItem(v.ctx, nova.itemId)).toEqual(antes);
    expect(visiveis(await itens(v)).map((i) => i.nome)).toContain('rede de descanso');
  });

  it('L7: editar a água para 4 galões e recalcular — a quantidade editada é preservada', async () => {
    const v = await comLista();
    await mudarQuantidade(v.ctx, await idDe(v, 'agua'), 4);
    await salvarRespostas(v.ctx, v.tripId, { ...REFERENCIA, noites: 5 }, '');
    expect(um(await itens(v), 'agua')).toMatchObject({ qty: 4, qtyEditada: true });
    // Recalcular de novo, sem mudar resposta, também não mexe.
    await recalcularEGravar(v.ctx, v.tripId);
    expect(um(await itens(v), 'agua').qty).toBe(4);
  });

  it('o nome e a nota escritos pela pessoa num item gerado ficam depois do recálculo', async () => {
    const v = await comLista();
    const id = await idDe(v, 'gas');
    await renomearItem(v.ctx, id, 'Gás do fogareiro');
    await mudarNota(v.ctx, id, 'o de rosca');
    await salvarRespostas(v.ctx, v.tripId, { ...REFERENCIA, noites: 4 }, '');
    expect(um(await itens(v), 'gas')).toMatchObject({ nome: 'Gás do fogareiro', nota: 'o de rosca', qty: 3 });
  });

  it('L8: trocar para trilha com mochila, com um item removido e um manual — saem os da mochila, o removido e o manual ficam como estão', async () => {
    const v = await comLista();
    await removerDaLista(v.ctx, await idDe(v, 'mesa'));
    const nova = await adicionarNaLista(v.ctx, v.tripId, { tipo: 'livre', nome: 'rede de descanso', categoria: 'lazer_documentos', qty: 1 });
    if (!nova.ok) throw new Error(nova.erro);
    const r = await salvarRespostas(v.ctx, v.tripId, { ...REFERENCIA, tipo: 'backpack' }, '');
    expect(r.ok).toBe(true);
    const todos = await itens(v);
    // A mesa estava removida: não conta como "saiu" (a pessoa já a tinha tirado) e continua removida.
    expect(visiveis(todos).map((i) => i.catalogKey)).not.toContain('mesa');
    for (const chave of ['cadeiras', 'cooler', 'carvao', 'grelha', 'balde', 'cintas']) expect(porChave(todos, chave), chave).toEqual([]);
    expect(visiveis(todos).map((i) => i.nome)).toContain('rede de descanso');
    if (r.ok) expect(r.mudanca.sairam).toBe(6);
  });

  it('item removido pela pessoa continua removido quando a resposta o tira e o devolve (clima: frio, calor, frio)', async () => {
    const v = await comLista();
    await removerDaLista(v.ctx, await idDe(v, 'manta'));
    await salvarRespostas(v.ctx, v.tripId, { ...REFERENCIA, clima: 'hot' }, '');
    await salvarRespostas(v.ctx, v.tripId, REFERENCIA, '');
    // A pessoa tirou a manta: com o frio de volta, a regra não a traz de novo.
    expect(visiveis(await itens(v)).map((i) => i.catalogKey)).not.toContain('manta');
  });
});

describe('sugestões do catálogo (SPEC, seção 7: "sugere itens do catálogo que não estão na lista")', () => {
  it('só lista chaves que não estão na lista, nem entre os removidos', async () => {
    const v = await comLista();
    await removerDaLista(v.ctx, await idDe(v, 'grelha'));
    const { sugestoesDoCatalogo } = await import('./sugestoes');
    const todos = await itens(v);
    const sugeridas = sugestoesDoCatalogo(todos, '', catalogo).map((s) => s.chave);
    const naLista = new Set(todos.map((i) => i.catalogKey));
    for (const chave of sugeridas) expect(naLista.has(chave), chave).toBe(false);
    expect(sugeridas).not.toContain('grelha');
    // O clima é frio: os itens de calor (e só eles, entre estes) estão no catálogo e fora da lista.
    expect(sugeridas).toEqual(expect.arrayContaining(['lona_sombra', 'lencol', 'roupa_banho']));
    expect(sugeridas.length + new Set([...naLista].filter(Boolean)).size).toBe(catalogo.itens.length);
  });

  it('a busca ignora acento, caixa e espaço sobrando, e exige todas as palavras', async () => {
    const v = await comLista();
    const { sugestoesDoCatalogo, normalizarBusca } = await import('./sugestoes');
    const todos = await itens(v);
    expect(normalizarBusca('  LONA   de Sombra ')).toBe('lona de sombra');
    expect(sugestoesDoCatalogo(todos, 'GAZEBO', catalogo).map((s) => s.chave)).toEqual(['lona_sombra']);
    expect(sugestoesDoCatalogo(todos, 'lençol', catalogo).map((s) => s.chave)).toEqual(['lencol']);
    expect(sugestoesDoCatalogo(todos, 'LENCOL', catalogo).map((s) => s.chave)).toEqual(['lencol']);
    expect(sugestoesDoCatalogo(todos, '  lona   sombra ', catalogo).map((s) => s.chave)).toEqual(['lona_sombra']);
    expect(sugestoesDoCatalogo(todos, 'sombra lona', catalogo).map((s) => s.chave)).toEqual(['lona_sombra']);
    expect(sugestoesDoCatalogo(todos, 'zzzz', catalogo)).toEqual([]);
  });

  it('o item adicionado deixa de ser sugerido', async () => {
    const v = await comLista();
    const { sugestoesDoCatalogo } = await import('./sugestoes');
    const antes = sugestoesDoCatalogo(await itens(v), 'lona', catalogo).map((s) => s.chave);
    expect(antes).toContain('lona_sombra');
    await adicionarNaLista(v.ctx, v.tripId, { tipo: 'catalogo', chave: 'lona_sombra', qty: 1 });
    expect(sugestoesDoCatalogo(await itens(v), 'lona', catalogo).map((s) => s.chave)).not.toContain('lona_sombra');
  });
});

describe('adicionar item (E1-04; P12, P20)', () => {
  it('do catálogo: manual, com nome, categoria, unidade e chave do catálogo; o item de escopo grupo é do grupo', async () => {
    const v = await comLista();
    const r = await adicionarNaLista(v.ctx, v.tripId, { tipo: 'catalogo', chave: 'lona_sombra', qty: 2 });
    if (!r.ok) throw new Error(r.erro);
    expect(await obterItem(v.ctx, r.itemId)).toMatchObject({
      name: 'Lona ou gazebo de sombra',
      category: 'abrigo',
      qty: 2,
      origin: 'manual',
      catalog_key: 'lona_sombra',
      family_id: null,
      item_ref: r.itemId,
      qty_edited: 0,
      removed: 0,
      pack_state: 'todo',
    });
  });

  it('do catálogo, item da família: fica na família da viagem', async () => {
    const v = await comLista();
    const r = await adicionarNaLista(v.ctx, v.tripId, { tipo: 'catalogo', chave: 'lencol', qty: 4 });
    if (!r.ok) throw new Error(r.erro);
    expect(await obterItem(v.ctx, r.itemId)).toMatchObject({ catalog_key: 'lencol', family_id: v.familyId, category: 'dormir', unit: null });
  });

  it('do catálogo: o recálculo reconhece a chave e não gera o igual em duplicado, nem apaga o manual', async () => {
    const v = await comLista();
    const r = await adicionarNaLista(v.ctx, v.tripId, { tipo: 'catalogo', chave: 'lona_sombra', qty: 1 });
    if (!r.ok) throw new Error(r.erro);
    const salvo = await salvarRespostas(v.ctx, v.tripId, { ...REFERENCIA, clima: 'hot' }, '');
    // Com calor a lona entraria pela regra; o manual ocupa o lugar.
    expect(salvo).toMatchObject({ ok: true });
    const todos = await itens(v);
    expect(porChave(todos, 'lona_sombra')).toHaveLength(1);
    expect(um(todos, 'lona_sombra')).toMatchObject({ origem: 'manual', qty: 1 });
    // E ao voltar o frio, o item continua lá (manual nunca é apagado por recálculo).
    await salvarRespostas(v.ctx, v.tripId, REFERENCIA, '');
    expect(porChave(await itens(v), 'lona_sombra')).toHaveLength(1);
  });

  it('do catálogo, item da família: o recálculo também não duplica (lençol com calor)', async () => {
    const v = await comLista();
    await adicionarNaLista(v.ctx, v.tripId, { tipo: 'catalogo', chave: 'lencol', qty: 4 });
    await salvarRespostas(v.ctx, v.tripId, { ...REFERENCIA, clima: 'hot' }, '');
    expect(porChave(await itens(v), 'lencol')).toHaveLength(1);
  });

  it('escrito à mão: sem chave do catálogo, na categoria escolhida, na família da viagem', async () => {
    const v = await comLista();
    const r = await adicionarNaLista(v.ctx, v.tripId, { tipo: 'livre', nome: '  rede de descanso ', categoria: 'lazer_documentos', qty: 1 });
    if (!r.ok) throw new Error(r.erro);
    expect(await obterItem(v.ctx, r.itemId)).toMatchObject({
      name: 'rede de descanso',
      category: 'lazer_documentos',
      qty: 1,
      origin: 'manual',
      catalog_key: null,
      family_id: v.familyId,
      item_ref: r.itemId,
    });
    const secao = secoesDaLista(await itens(v), catalogo).find((s) => s.categoria === 'lazer_documentos');
    expect(secao?.itens.at(-1)?.nome).toBe('rede de descanso');
  });

  it('nome vazio, categoria que não existe e quantidade inválida são recusados em português, e nada é gravado', async () => {
    const v = await comLista();
    const antes = (await listarItens(v.ctx, v.tripId, { incluirRemovidos: true })).length;
    expect(await adicionarNaLista(v.ctx, v.tripId, { tipo: 'livre', nome: '  ', categoria: 'abrigo', qty: 1 })).toEqual({ ok: false, erro: 'Escreva o nome do item.' });
    expect(await adicionarNaLista(v.ctx, v.tripId, { tipo: 'livre', nome: 'rede', categoria: 'outros', qty: 1 })).toEqual({ ok: false, erro: 'Escolha uma categoria.' });
    expect(await adicionarNaLista(v.ctx, v.tripId, { tipo: 'livre', nome: 'rede', categoria: 'abrigo', qty: -1 })).toMatchObject({ ok: false });
    expect(await adicionarNaLista(v.ctx, v.tripId, { tipo: 'livre', nome: 'rede', categoria: 'abrigo', qty: 1.5 })).toMatchObject({ ok: false });
    expect(await adicionarNaLista(v.ctx, v.tripId, { tipo: 'catalogo', chave: 'nao_existe', qty: 1 })).toMatchObject({ ok: false });
    expect(await adicionarNaLista(v.ctx, v.tripId, { tipo: 'catalogo', chave: 'gas', qty: 1 })).toEqual({ ok: false, erro: 'Este item já está na lista.' });
    expect((await listarItens(v.ctx, v.tripId, { incluirRemovidos: true })).length).toBe(antes);
  });

  it('o do catálogo que a pessoa removeu não entra de novo por aqui (volta por "restaurar")', async () => {
    const v = await comLista();
    await removerDaLista(v.ctx, await idDe(v, 'grelha'));
    expect(await adicionarNaLista(v.ctx, v.tripId, { tipo: 'catalogo', chave: 'grelha', qty: 1 })).toEqual({ ok: false, erro: 'Este item já está na lista.' });
  });

  it('dois itens manuais com o mesmo nome ficam os dois: o app não junta sozinho', async () => {
    const v = await comLista();
    const a = await adicionarNaLista(v.ctx, v.tripId, { tipo: 'livre', nome: 'rede de descanso', categoria: 'lazer_documentos', qty: 1 });
    const b = await adicionarNaLista(v.ctx, v.tripId, { tipo: 'livre', nome: 'rede de descanso', categoria: 'lazer_documentos', qty: 2 });
    expect(a.ok && b.ok && a.itemId !== b.itemId).toBe(true);
    expect(visiveis(await itens(v)).filter((i) => i.nome === 'rede de descanso')).toHaveLength(2);
  });

  it('registra item_added_manual com a chave do catálogo ou com is_custom, nunca o nome digitado', async () => {
    const v = await comLista();
    const medicao = await criarMedicaoDoApp(v.ctx);
    await adicionarNaLista(v.ctx, v.tripId, { tipo: 'catalogo', chave: 'lona_sombra', qty: 1 }, { medicao });
    await adicionarNaLista(v.ctx, v.tripId, { tipo: 'livre', nome: 'Rede da Carla', categoria: 'lazer_documentos', qty: 1 }, { medicao });
    expect(await eventos(v, 'item_added_manual')).toEqual([{ catalog_key: 'lona_sombra' }, { is_custom: true }]);
    expect(JSON.stringify(await lerLoteDeEventos(v.ctx, 100))).not.toContain('Carla');
    // Adicionar não é recalcular: nenhum list_generated novo (só o da geração, se houvesse medição nela).
    expect(await eventos(v, 'list_generated')).toEqual([]);
  });

  it('item recusado não registra evento', async () => {
    const v = await comLista();
    const medicao = await criarMedicaoDoApp(v.ctx);
    await adicionarNaLista(v.ctx, v.tripId, { tipo: 'livre', nome: '', categoria: 'abrigo', qty: 1 }, { medicao });
    expect(await eventos(v, 'item_added_manual')).toEqual([]);
  });

  it('viagem que não existe: recusa com a mensagem de viagem não encontrada', async () => {
    const v = await comLista();
    expect(await adicionarNaLista(v.ctx, 'nao-existe', { tipo: 'livre', nome: 'rede', categoria: 'abrigo', qty: 1 })).toMatchObject({ ok: false });
  });
});
