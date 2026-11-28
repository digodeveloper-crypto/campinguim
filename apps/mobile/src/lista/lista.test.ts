import { carregarCatalogo, gerarLista, type EntradaDaViagem, type ItemDaLista } from '@campinguim/core';
import { describe, expect, it } from 'vitest';

import { lerLoteDeEventos } from '../dados/acesso/local';
import { alterarItem, inserirItens, listarItens, removerItem } from '../dados/acesso/itens';
import { obterViagem } from '../dados/acesso/viagens';
import { novoBancoDeTeste } from '../dados/__testes__/bancoDeTeste';
import { RESPOSTAS_PADRAO, type RespostasDaViagem } from '../viagens/formulario';
import { gravarNovaViagem } from '../viagens/gravar';
import { criarMedicaoDoApp } from '../medicao';
import { deLinha, paraNovoItem, semId } from './conversao';
import { lerViagemParaLista } from './entrada';
import { contarItensASeparar, garantirLista, gerarEGravar, lerItens, recalcularEGravar } from './gravar';
import { quantidadeDoItem, secoesDaLista } from './modelo';
import { salvarRespostas } from './respostas';

// Feature 1.2 contra o SQLite do Node (como a B4 e a 1.1). Viagem de referência da SPEC, seção 9:
// barraca com carro, 2 noites, 2 adultos, 2 crianças, 1 pet, frio, sem chuva, sem destino.
const catalogo = carregarCatalogo();
const REFERENCIA: RespostasDaViagem = { ...RESPOSTAS_PADRAO, tipo: 'tent_car', noites: 2, criancas: 2, pets: 1, clima: 'cold' };
const semAvisoDa16 = { aoCriarViagemComData: () => undefined };

async function viagemCriada(respostas: RespostasDaViagem = REFERENCIA) {
  const banco = await novoBancoDeTeste();
  const r = await gravarNovaViagem(banco.ctx, respostas, semAvisoDa16);
  if (!r.ok) throw new Error('respostas inválidas');
  return { ...banco, tripId: r.viagem.tripId, familyId: r.viagem.familyId };
}

async function comLista(respostas: RespostasDaViagem = REFERENCIA) {
  const v = await viagemCriada(respostas);
  await garantirLista(v.ctx, v.tripId);
  return v;
}

const porChave = (itens: readonly ItemDaLista[], chave: string) => itens.filter((i) => i.catalogKey === chave);
const um = (itens: readonly ItemDaLista[], chave: string) => {
  const achados = porChave(itens, chave);
  expect(achados, chave).toHaveLength(1);
  return achados[0] as ItemDaLista;
};

describe('conversão ItemDaLista ↔ trip_item, sem perda', () => {
  it('cada item da viagem de referência volta do banco igual ao que o motor gerou', async () => {
    const v = await viagemCriada();
    const lida = await lerViagemParaLista(v.ctx, v.tripId);
    const gerada = gerarLista(lida?.entrada as EntradaDaViagem, catalogo);
    await inserirItens(v.ctx, v.tripId, gerada.map(paraNovoItem));
    const linhas = await listarItens(v.ctx, v.tripId, { incluirRemovidos: true });
    const voltaram = new Map(linhas.map((l) => [l.item_ref, semId(deLinha(l, catalogo, lida?.entrada as EntradaDaViagem))]));
    expect(voltaram.size).toBe(gerada.length);
    for (const item of gerada) expect(voltaram.get(item.ref), item.ref).toEqual(item);
  });

  it('item pessoal com qty_per_person, água com detalhe 36 L, tarefa com qty nulo, item do grupo com family_id nulo', async () => {
    const v = await comLista();
    const linhas = await listarItens(v.ctx, v.tripId);
    const linha = (chave: string) => linhas.find((l) => l.catalog_key === chave);
    expect(linha('mudas')).toMatchObject({ qty: 12, qty_per_person: 3, family_id: v.familyId, item_ref: `mudas@${v.familyId}` });
    expect(linha('agua')).toMatchObject({ qty: 8, unit: 'galao_5l', detail_qty: 36, detail_unit: 'litro', family_id: null, item_ref: 'agua@grupo', depends_on_camping: 1 });
    expect(linha('remedios')).toMatchObject({ qty: null, unit: null, family_id: v.familyId });
    expect(linha('refeicoes')).toMatchObject({ qty: null, family_id: null, item_ref: 'refeicoes@grupo' });
    expect(linha('gas')).toMatchObject({ family_id: null, item_ref: 'gas@grupo', category: 'cozinha', origin: 'generated', pack_state: 'todo', removed: 0, qty_edited: 0 });
  });

  it('item_ref é único por viagem', async () => {
    const v = await comLista();
    const refs = (await listarItens(v.ctx, v.tripId, { incluirRemovidos: true })).map((l) => l.item_ref);
    expect(new Set(refs).size).toBe(refs.length);
  });
});

describe('gerar e gravar a lista (E1-02, E1-03; SPEC, seção 9)', () => {
  it('a viagem de referência gravada é, item a item, a lista esperada da família da Carla', async () => {
    const v = await comLista();
    const itens = (await lerItens(v.ctx, v.tripId)).map(semId);
    const lida = await lerViagemParaLista(v.ctx, v.tripId);
    // A lista esperada da SPEC, seção 13, é conferida item a item no core (lista.test.ts); aqui,
    // o que foi gravado é exatamente ela, na mesma ordem do catálogo.
    const esperada = gerarLista(lida?.entrada as EntradaDaViagem, catalogo);
    const ordem = (l: readonly ItemDaLista[]) => [...l].sort((a, b) => a.ref.localeCompare(b.ref));
    expect(ordem(itens)).toEqual(ordem(esperada));
    expect(itens).toHaveLength(69);
  });

  it('L1: quantidades da viagem de referência, gravadas', async () => {
    const v = await comLista();
    const itens = await lerItens(v.ctx, v.tripId);
    const qty = (chave: string) => um(itens, chave).qty;
    expect(qty('gas')).toBe(2);
    expect(qty('gelo')).toBe(2);
    expect(um(itens, 'agua')).toMatchObject({ qty: 8, detalhe: { qty: 36, unidade: 'litro' } });
    expect(qty('sacos_lixo')).toBe(6);
    expect(qty('papel_hig')).toBe(2);
    expect(qty('cadeiras')).toBe(4);
    expect(qty('lanterna')).toBe(2);
    expect(um(itens, 'mudas')).toMatchObject({ qty: 12, porPessoa: 3 });
    expect(qty('manta')).toBe(4);
    expect(qty('muda_crianca')).toBe(2);
    expect(um(itens, 'carvao')).toMatchObject({ qty: 1, unidade: 'saco_4kg' });
  });

  it('L2: presentes; L3: ausentes', async () => {
    const v = await comLista();
    const itens = await lerItens(v.ctx, v.tripId);
    for (const chave of ['manta', 'gorro', 'lencos', 'brinquedos', 'racao', 'potes', 'guia', 'vacina', 'saquinhos', 'cama_pet']) expect(porChave(itens, chave), chave).toHaveLength(1);
    expect(um(itens, 'agasalho')).toMatchObject({ qty: 8, porPessoa: 2 });
    for (const chave of ['lencol', 'capa_chuva', 'muda_seca', 'tapete', 'lona_sombra', 'roupa_banho', 'chapeu', 'boia', 'fraldas', 'comida_bebe']) expect(porChave(itens, chave), chave).toEqual([]);
  });

  it('a quantidade aparece no formato do protótipo (telas.md, seção 3)', async () => {
    const v = await comLista();
    const itens = await lerItens(v.ctx, v.tripId);
    const texto = (chave: string) => quantidadeDoItem(um(itens, chave), catalogo);
    expect(texto('agua')).toBe('36 L em 8 galões de 5 L');
    expect(texto('gas')).toBe('2');
    expect(texto('cadeiras')).toBe('4');
    expect(texto('lanterna')).toBe('2');
    expect(texto('mudas')).toBe('12 (3 por pessoa)');
    expect(texto('agasalho')).toBe('8 (2 por pessoa)');
    expect(texto('saco_dormir')).toBe('4');
    expect(texto('gelo')).toBe('2 sacos de 5 kg');
    expect(texto('carvao')).toBe('1 saco de 4 kg');
    expect(texto('espeques')).toBe('1 jogo');
    expect(texto('calcado')).toBe('4 pares');
    expect(texto('papel_hig')).toBe('2 rolos');
    expect(texto('racao')).toBe('4 dias de porções');
    expect(texto('remedios')).toBe('tarefa: conferir');
    expect(texto('refeicoes')).toBe('tarefa: 3 cafés, 3 almoços e 2 jantares');
  });

  it('P6: gerar a lista passa a viagem de planning para packing; garantir de novo não duplica', async () => {
    const v = await viagemCriada();
    expect((await obterViagem(v.ctx, v.tripId))?.status).toBe('planning');
    expect(await garantirLista(v.ctx, v.tripId)).toEqual({ gerada: true, itens: 69 });
    expect((await obterViagem(v.ctx, v.tripId))?.status).toBe('packing');
    expect(await garantirLista(v.ctx, v.tripId)).toEqual({ gerada: false, itens: 0 });
    expect(await listarItens(v.ctx, v.tripId)).toHaveLength(69);
    await expect(gerarEGravar(v.ctx, v.tripId)).rejects.toMatchObject({ name: 'ValorInvalido' });
  });

  it('lista gravada sem o estado mudado (falha entre as duas gravações): garantir só muda o estado', async () => {
    const v = await viagemCriada();
    const lida = await lerViagemParaLista(v.ctx, v.tripId);
    await inserirItens(v.ctx, v.tripId, gerarLista(lida?.entrada as EntradaDaViagem, catalogo).map(paraNovoItem));
    expect(await garantirLista(v.ctx, v.tripId)).toEqual({ gerada: false, itens: 69 });
    expect((await obterViagem(v.ctx, v.tripId))?.status).toBe('packing');
    expect(await listarItens(v.ctx, v.tripId)).toHaveLength(69);
  });

  it('E1-02: categorias sem itens não aparecem (pet e crianças numa família de 2 adultos sem pet)', async () => {
    const casal = await comLista({ ...RESPOSTAS_PADRAO, tipo: 'tent_car', noites: 2 });
    const secoes = secoesDaLista(await lerItens(casal.ctx, casal.tripId), catalogo);
    expect(secoes.map((s) => s.categoria)).toEqual(['abrigo', 'dormir', 'cozinha', 'comida_bebida', 'roupa', 'higiene', 'socorros_seguranca', 'ferramentas_energia', 'lazer_documentos']);
    const familia = await comLista();
    const todas = secoesDaLista(await lerItens(familia.ctx, familia.tripId), catalogo);
    expect(todas.map((s) => s.categoria)).toEqual(catalogo.categorias.map((c) => c.key));
    expect(todas.map((s) => s.nome)).toEqual(catalogo.categorias.map((c) => c.nome));
    expect(todas.find((s) => s.categoria === 'abrigo')?.itens.map((i) => i.catalogKey)).toEqual(['barraca', 'lona_chao', 'espeques', 'martelo', 'kit_reparo', 'vassourinha']);
  });

  it('registra list_generated com o total gerado e nada saído', async () => {
    const v = await viagemCriada();
    await garantirLista(v.ctx, v.tripId, { medicao: await criarMedicaoDoApp(v.ctx) });
    const eventos = (await lerLoteDeEventos(v.ctx, 50)).filter((e) => e.name === 'list_generated');
    expect(eventos.map((e) => JSON.parse(e.props))).toEqual([{ items_added: 69, items_removed: 0 }]);
  });

  it('gancho da 1.6: quantos itens ainda estão a separar', async () => {
    const v = await comLista();
    expect(await contarItensASeparar(v.ctx, v.tripId)).toBe(69);
    const [primeiro] = await listarItens(v.ctx, v.tripId);
    await alterarItem(v.ctx, primeiro?.id ?? '', { pack_state: 'in_car' });
    await removerItem(v.ctx, (await listarItens(v.ctx, v.tripId))[1]?.id ?? '');
    expect(await contarItensASeparar(v.ctx, v.tripId)).toBe(67);
  });
});

describe('recalcular e gravar (E1-02, E1-03; SPEC, seção 5, "Recálculo")', () => {
  it('L4: clima calor grava 5 entradas e 3 saídas, e a contagem mostrada é essa', async () => {
    const v = await comLista();
    const r = await salvarRespostas(v.ctx, v.tripId, { ...REFERENCIA, clima: 'hot' }, 'Viagem sem data', { medicao: await criarMedicaoDoApp(v.ctx) });
    expect(r).toEqual({ ok: true, mudanca: { entraram: 5, sairam: 3, quantidades: 0 } });
    const itens = await lerItens(v.ctx, v.tripId);
    for (const chave of ['manta', 'gorro', 'agasalho']) expect(porChave(itens, chave), chave).toEqual([]);
    for (const chave of ['lencol', 'lona_sombra', 'roupa_banho', 'chapeu', 'boia']) expect(porChave(itens, chave), chave).toHaveLength(1);
    // Os que saíram foram apagados (deleted_at), não "removidos pela pessoa" (P7).
    const apagados = v.sqlite.prepare("select catalog_key, removed from trip_item where deleted_at is not null order by catalog_key").all();
    expect(apagados.map((l) => ({ ...l }))).toEqual([
      { catalog_key: 'agasalho', removed: 0 },
      { catalog_key: 'gorro', removed: 0 },
      { catalog_key: 'manta', removed: 0 },
    ]);
    const eventos = (await lerLoteDeEventos(v.ctx, 50)).filter((e) => e.name === 'list_generated');
    expect(eventos.map((e) => JSON.parse(e.props))).toEqual([{ items_added: 5, items_removed: 3 }]);
  });

  it('voltar o clima para frio traz a manta de volta como linha nova; recalcular de novo não muda nada', async () => {
    const v = await comLista();
    await salvarRespostas(v.ctx, v.tripId, { ...REFERENCIA, clima: 'hot' }, '');
    const r = await salvarRespostas(v.ctx, v.tripId, REFERENCIA, '');
    expect(r).toEqual({ ok: true, mudanca: { entraram: 3, sairam: 5, quantidades: 0 } });
    expect(um(await lerItens(v.ctx, v.tripId), 'manta').qty).toBe(4);
    const outra = await recalcularEGravar(v.ctx, v.tripId);
    expect({ entraram: outra.entraram.length, sairam: outra.sairam.length, quantidades: outra.quantidadesAlteradas.length }).toEqual({ entraram: 0, sairam: 0, quantidades: 0 });
    expect(await listarItens(v.ctx, v.tripId)).toHaveLength(69);
  });

  it('E1-03: mais pessoas e mais noites mudam gás, água, gelo e sacos de lixo', async () => {
    const v = await comLista();
    // 4 adultos e 2 crianças (6 pessoas), 4 noites (D = 5).
    const r = await salvarRespostas(v.ctx, v.tripId, { ...REFERENCIA, adultos: 4, noites: 4 }, '');
    expect(r.ok).toBe(true);
    const itens = await lerItens(v.ctx, v.tripId);
    expect(um(itens, 'gas').qty).toBe(4); // teto(6 × 4 / 8) + 1
    expect(um(itens, 'agua')).toMatchObject({ qty: 18, detalhe: { qty: 90, unidade: 'litro' } }); // 3 × 6 × 5 = 90 L
    expect(um(itens, 'gelo').qty).toBe(6); // teto(5 / 2) × teto(6 / 4)
    expect(um(itens, 'sacos_lixo').qty).toBe(10); // 2 × D
    expect(um(itens, 'mudas')).toMatchObject({ qty: 30, porPessoa: 5 });
    expect(quantidadeDoItem(um(itens, 'agua'), catalogo)).toBe('90 L em 18 galões de 5 L');
    if (r.ok) expect(r.mudanca.quantidades).toBeGreaterThan(0);
  });

  it('L5, L6, L7: removido não volta, manual fica intacto e a quantidade editada fica (itens no banco)', async () => {
    const v = await comLista();
    const linhas = await listarItens(v.ctx, v.tripId);
    const id = (chave: string) => linhas.find((l) => l.catalog_key === chave)?.id ?? '';
    await removerItem(v.ctx, id('grelha'));
    await alterarItem(v.ctx, id('agua'), { qty: 4, qty_edited: true });
    const [manual] = await inserirItens(v.ctx, v.tripId, [{ family_id: v.familyId, name: 'Rede de descanso', category: 'lazer_documentos', qty: 1, origin: 'manual' }]);
    const manualAntes = (await listarItens(v.ctx, v.tripId)).find((l) => l.id === manual);

    const r = await salvarRespostas(v.ctx, v.tripId, { ...REFERENCIA, noites: 3, clima: 'hot' }, '');
    expect(r.ok).toBe(true);
    const todos = await lerItens(v.ctx, v.tripId);
    expect(um(todos, 'grelha').removido).toBe(true); // L5
    expect(um(todos, 'gas').qty).toBe(3);
    expect(um(todos, 'sacos_lixo').qty).toBe(8);
    expect(um(todos, 'agua')).toMatchObject({ qty: 4, qtyEditada: true }); // L7
    expect(quantidadeDoItem(um(todos, 'agua'), catalogo)).toBe('4 galões de 5 L');
    expect((await listarItens(v.ctx, v.tripId)).find((l) => l.id === manual)).toEqual(manualAntes); // L6
    expect(secoesDaLista(todos, catalogo).flatMap((s) => s.itens).map((i) => i.catalogKey)).not.toContain('grelha');
  });

  it('L8: trocar para trilha com mochila tira o que a mochila exclui', async () => {
    const v = await comLista();
    const antes = await lerItens(v.ctx, v.tripId);
    const naLista = catalogo.exclusoesPorTipo.mochila.filter((chave) => porChave(antes, chave).length > 0);
    // A sombra não estava (só entra no calor ou com chuva): saem os outros 7.
    expect(naLista).toEqual(['mesa', 'cadeiras', 'cooler', 'carvao', 'grelha', 'balde', 'cintas']);
    const r = await salvarRespostas(v.ctx, v.tripId, { ...REFERENCIA, tipo: 'backpack' }, '');
    expect(r.ok).toBe(true);
    const itens = await lerItens(v.ctx, v.tripId);
    for (const chave of catalogo.exclusoesPorTipo.mochila) expect(porChave(itens, chave), chave).toEqual([]);
    if (r.ok) expect(r.mudanca).toEqual({ entraram: 0, sairam: naLista.length, quantidades: 0 });
  });

  it('resposta inválida não grava nada', async () => {
    const v = await comLista();
    const r = await salvarRespostas(v.ctx, v.tripId, { ...REFERENCIA, noites: 0 }, '');
    expect(r.ok).toBe(false);
    expect((await obterViagem(v.ctx, v.tripId))?.nights).toBe(2);
    expect(await listarItens(v.ctx, v.tripId)).toHaveLength(69);
  });
});

describe('desempenho (NF-04: até 1 segundo, sem internet)', () => {
  it('gerar e gravar a lista de referência e a de uma família de 10 pessoas, e recalcular', async () => {
    const referencia = await viagemCriada();
    const grande = await viagemCriada({ ...REFERENCIA, adultos: 4, adolescentes: 2, criancas: 2, menoresDe5: 2, noites: 7, pets: 2 });
    for (const v of [referencia, grande]) {
      const inicio = performance.now();
      await garantirLista(v.ctx, v.tripId);
      const gerar = performance.now() - inicio;
      const meio = performance.now();
      await salvarRespostas(v.ctx, v.tripId, { ...REFERENCIA, clima: 'hot', chuva: true }, '');
      const recalcular = performance.now() - meio;
      expect(gerar).toBeLessThan(1000);
      expect(recalcular).toBeLessThan(1000);
    }
  });
});
