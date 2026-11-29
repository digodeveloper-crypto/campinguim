import { carregarCatalogo, type EstadoDeSeparacao } from '@campinguim/core';
import { describe, expect, it, vi } from 'vitest';

import { nomeFaladoDoItem } from '../../componentes/estados';
import { alterarItem, listarItens, removerItem } from '../../dados/acesso/itens';
import { lerLoteDeEventos } from '../../dados/acesso/local';
import { novoBancoDeTeste } from '../../dados/__testes__/bancoDeTeste';
import { criarMedicaoDoApp } from '../../medicao';
import { textos } from '../../textos';
import { RESPOSTAS_PADRAO, type RespostasDaViagem } from '../../viagens/formulario';
import { gravarNovaViagem } from '../../viagens/gravar';
import { garantirLista, lerItens } from '../gravar';
import { estadoNaTela, secoesDaLista, type SecaoDaLista } from '../modelo';
import { tarefasDaVespera, marcarTarefa } from '../tarefas';
import {
  alternarPrecisoComprar,
  aplicarToque,
  estadoDaTela,
  estadoDoBanco,
  podeMarcarComprar,
  toqueQueLeva,
  TOQUES,
  type MarcaDoItem,
} from './estados';
import { contarPorFiltro, FILTROS, itemNoFiltro, secoesNoFiltro } from './filtros';
import { criarMarcacao } from './ganchos';
import { alternarCompra, tocarNoItem } from './gravar';
import { itensDasSecoes, progressoDaCategoria, progressoDaLista } from './progresso';
import { textoDoQueFalta, progressoFalado } from './falas';
import { acharItem, comMarcaNova } from './secoes';

// Feature 1.4 (PRD E1-05; decisões P10, P13): a regra de estados, os filtros, o progresso e a
// gravação no aparelho, contra o SQLite do Node (como a B4 e a 1.2). Viagem de referência da SPEC,
// seção 9: barraca com carro, 2 noites, 2 adultos, 2 crianças, 1 pet, frio, sem chuva.
const catalogo = carregarCatalogo();
const REFERENCIA: RespostasDaViagem = { ...RESPOSTAS_PADRAO, tipo: 'tent_car', noites: 2, criancas: 2, pets: 1, clima: 'cold' };
const semAvisoDa16 = { aoCriarViagemComData: () => undefined };

async function comLista() {
  const banco = await novoBancoDeTeste();
  const r = await gravarNovaViagem(banco.ctx, REFERENCIA, semAvisoDa16);
  if (!r.ok) throw new Error('respostas inválidas');
  await garantirLista(banco.ctx, r.viagem.tripId);
  return { ...banco, tripId: r.viagem.tripId };
}

const ESTADOS: EstadoDeSeparacao[] = ['todo', 'set_aside', 'in_car'];
const marca = (packState: EstadoDeSeparacao, needBuy = false): MarcaDoItem => ({ packState, needBuy });

describe('regra dos dois passos (P13; PRD §10)', () => {
  it('tabela completa: o que cada toque faz em cada estado', () => {
    const tabela: [EstadoDeSeparacao, 'separei' | 'carro', EstadoDeSeparacao][] = [
      ['todo', 'separei', 'set_aside'],
      ['todo', 'carro', 'in_car'],
      ['set_aside', 'separei', 'todo'],
      ['set_aside', 'carro', 'in_car'],
      ['in_car', 'separei', 'todo'],
      ['in_car', 'carro', 'set_aside'],
    ];
    expect(tabela).toHaveLength(ESTADOS.length * TOQUES.length);
    for (const [antes, toque, depois] of tabela) expect(aplicarToque(marca(antes), toque).packState, `${antes} + ${toque}`).toBe(depois);
  });

  it('novo toque no mesmo botão volta ao estado de antes (os dois botões)', () => {
    // Quadrado: a separar → separei → a separar. Carro: separei → está no carro → separei.
    expect(aplicarToque(aplicarToque(marca('todo'), 'separei'), 'separei').packState).toBe('todo');
    expect(aplicarToque(aplicarToque(marca('set_aside'), 'carro'), 'carro').packState).toBe('set_aside');
    expect(aplicarToque(aplicarToque(marca('todo'), 'carro'), 'carro').packState).toBe('set_aside');
  });

  it('"preciso comprar" sai quando o item é separado, por qualquer dos dois toques', () => {
    expect(aplicarToque(marca('todo', true), 'separei')).toEqual(marca('set_aside', false));
    expect(aplicarToque(marca('todo', true), 'carro')).toEqual(marca('in_car', false));
  });

  it('"preciso comprar" é independente: o toque que não separa não mexe nele, e liga e desliga só em item a separar', () => {
    expect(podeMarcarComprar(marca('todo'))).toBe(true);
    expect(podeMarcarComprar(marca('set_aside'))).toBe(false);
    expect(podeMarcarComprar(marca('in_car'))).toBe(false);
    expect(alternarPrecisoComprar(marca('todo'))).toEqual(marca('todo', true));
    expect(alternarPrecisoComprar(marca('todo', true))).toEqual(marca('todo', false));
    // Item separado: nada muda (a marca já saiu ao separar).
    expect(alternarPrecisoComprar(marca('set_aside'))).toEqual(marca('set_aside', false));
    expect(alternarPrecisoComprar(marca('in_car'))).toEqual(marca('in_car', false));
    // Marcar e desmarcar "preciso comprar" nunca muda o estado de separação.
    for (const estado of ESTADOS) expect(alternarPrecisoComprar(marca(estado)).packState).toBe(estado);
  });

  it('a linha pede o estado de destino; só vale o que um toque da regra alcança', () => {
    for (const antes of ESTADOS) {
      for (const toque of TOQUES) {
        const depois = aplicarToque(marca(antes), toque).packState;
        expect(toqueQueLeva(antes, depois), `${antes} -> ${depois}`).toBe(toque);
      }
      expect(toqueQueLeva(antes, antes)).toBeNull();
    }
  });

  it('o vocabulário da tela e o do banco se correspondem', () => {
    for (const estado of ESTADOS) expect(estadoDoBanco(estadoDaTela(estado))).toBe(estado);
    expect(estadoDaTela('todo')).toBe('aSeparar');
    expect(estadoDaTela('set_aside')).toBe('separei');
    expect(estadoDaTela('in_car')).toBe('carro');
  });
});

describe('filtros e contagens (P13)', () => {
  const item = (packState: EstadoDeSeparacao, needBuy = false, removido = false) => ({ estado: { packState, needBuy }, removido });

  it('cada filtro mostra o que o seu nome diz; "separados" inclui os que estão no carro', () => {
    expect(FILTROS).toEqual(['todos', 'aSeparar', 'separados', 'noCarro', 'comprar']);
    const mostra = (filtro: (typeof FILTROS)[number], i: ReturnType<typeof item>) => itemNoFiltro(i, filtro);
    expect(FILTROS.map((f) => mostra(f, item('todo')))).toEqual([true, true, false, false, false]);
    expect(FILTROS.map((f) => mostra(f, item('set_aside')))).toEqual([true, false, true, false, false]);
    expect(FILTROS.map((f) => mostra(f, item('in_car')))).toEqual([true, false, true, true, false]);
    // "Preciso comprar" é independente: o item segue "a separar" e aparece também no filtro de comprar.
    expect(FILTROS.map((f) => mostra(f, item('todo', true)))).toEqual([true, true, false, false, true]);
  });

  it('contagens do rótulo "{filtro} · {n}", sem os removidos', () => {
    const itens = [item('todo'), item('todo', true), item('set_aside'), item('in_car'), item('in_car'), item('todo', false, true), item('in_car', false, true)];
    expect(contarPorFiltro(itens)).toEqual({ todos: 5, aSeparar: 2, separados: 3, noCarro: 2, comprar: 1 });
    expect(contarPorFiltro([])).toEqual({ todos: 0, aSeparar: 0, separados: 0, noCarro: 0, comprar: 0 });
  });

  it('a viagem de referência: todos a separar, nenhum comprar, e a soma fecha', async () => {
    const v = await comLista();
    const itens = await lerItens(v.ctx, v.tripId);
    const c = contarPorFiltro(itens);
    expect(c).toEqual({ todos: 69, aSeparar: 69, separados: 0, noCarro: 0, comprar: 0 });
  });

  it('o filtro mostra só os itens dele, some a categoria sem item e guarda o "x de y" da categoria inteira', async () => {
    const v = await comLista();
    const secoes = secoesDaLista(await lerItens(v.ctx, v.tripId));
    const doGas = acharPorChave(secoes, 'gas');
    const aqui = comMarcaNova(secoes, doGas.id, marca('in_car'));
    const noCarro = secoesNoFiltro(aqui, 'noCarro');
    expect(noCarro).toHaveLength(1);
    expect(noCarro[0]?.categoria).toBe('cozinha');
    expect(noCarro[0]?.itens.map((i) => i.catalogKey)).toEqual(['gas']);
    // O cabeçalho da categoria continua sendo "1 de N no carro", com N da categoria inteira.
    expect(noCarro[0]).toMatchObject({ noCarro: 1, total: secoes.find((s) => s.categoria === 'cozinha')?.itens.length });
    // Filtro sem itens: nenhuma categoria (a tela mostra "Nenhum item neste filtro.").
    expect(secoesNoFiltro(aqui, 'comprar')).toEqual([]);
    expect(textos.lista.filtroVazio).toBe('Nenhum item neste filtro.');
    expect(secoesNoFiltro(aqui, 'todos')).toHaveLength(secoes.length);
  });
});

function acharPorChave(secoes: readonly SecaoDaLista[], chave: string) {
  const achado = itensDasSecoes(secoes).find((i) => i.catalogKey === chave);
  if (!achado) throw new Error(`item ${chave} não está na lista`);
  return achado;
}

describe('progresso: itens no carro e tarefas feitas sobre o total (P10, P13)', () => {
  it('lista toda no carro e tarefas feitas dá "n de n" e todas as categorias completas', async () => {
    const v = await comLista();
    for (const linha of await listarItens(v.ctx, v.tripId)) await alterarItem(v.ctx, linha.id, { pack_state: 'in_car' });
    const tarefas = await tarefasDaVespera(v.ctx, v.tripId);
    for (const tarefa of tarefas) await marcarTarefa(v.ctx, v.tripId, tarefa.key, true);
    const secoes = secoesDaLista(await lerItens(v.ctx, v.tripId));
    const itens = itensDasSecoes(secoes);
    const total = itens.length + tarefas.length;
    expect(itens).toHaveLength(69);
    expect(tarefas).toHaveLength(6);
    expect(progressoDaLista(itens, await tarefasDaVespera(v.ctx, v.tripId))).toEqual({ feitos: total, total, faltam: 0, completo: true });
    for (const secao of secoes) expect(progressoDaCategoria(secao), secao.categoria).toMatchObject({ feitos: secao.itens.length, total: secao.itens.length, completo: true });
  });

  it('só os itens no carro contam (separei, a separar e comprar não); a tarefa feita conta', async () => {
    const v = await comLista();
    const linhas = await listarItens(v.ctx, v.tripId);
    await alterarItem(v.ctx, linhas[0]?.id ?? '', { pack_state: 'in_car' });
    await alterarItem(v.ctx, linhas[1]?.id ?? '', { pack_state: 'set_aside' });
    await alterarItem(v.ctx, linhas[2]?.id ?? '', { need_buy: true });
    const itens = await lerItens(v.ctx, v.tripId);
    const tarefas = await tarefasDaVespera(v.ctx, v.tripId);
    expect(progressoDaLista(itens, tarefas)).toEqual({ feitos: 1, total: 75, faltam: 74, completo: false });
    await marcarTarefa(v.ctx, v.tripId, tarefas[0]?.key ?? '', true);
    expect(progressoDaLista(itens, await tarefasDaVespera(v.ctx, v.tripId))).toMatchObject({ feitos: 2, total: 75, faltam: 73 });
  });

  it('item removido pela pessoa fica fora da conta (do total, dos filtros e da categoria)', async () => {
    const v = await comLista();
    const linhas = await listarItens(v.ctx, v.tripId);
    const alvo = linhas.find((l) => l.catalog_key === 'gas');
    await alterarItem(v.ctx, alvo?.id ?? '', { pack_state: 'in_car' });
    await removerItem(v.ctx, alvo?.id ?? '');
    const itens = await lerItens(v.ctx, v.tripId); // inclui o removido
    expect(itens).toHaveLength(69);
    const semTarefas = progressoDaLista(itens, []);
    expect(semTarefas).toEqual({ feitos: 0, total: 68, faltam: 68, completo: false });
    expect(contarPorFiltro(itens)).toMatchObject({ todos: 68, noCarro: 0 });
    // As categorias que a tela mostra já vêm sem o removido.
    expect(itensDasSecoes(secoesDaLista(itens))).toHaveLength(68);
  });

  it('lista vazia nunca é "completa"', () => {
    expect(progressoDaLista([], [])).toEqual({ feitos: 0, total: 0, faltam: 0, completo: false });
  });

  it('o texto do que falta: plural, singular e completo (DESIGN §10)', () => {
    expect(textoDoQueFalta({ feitos: 3, total: 6, faltam: 3, completo: false })).toBe('Faltam 3 para o carro.');
    expect(textoDoQueFalta({ feitos: 5, total: 6, faltam: 1, completo: false })).toBe('Falta 1 para o carro.');
    expect(textoDoQueFalta({ feitos: 6, total: 6, faltam: 0, completo: true })).toBe('Tudo no carro. Parada 2 concluída.');
    expect(progressoFalado({ feitos: 3, total: 6, faltam: 3, completo: false })).toBe('Progresso da lista: 3 de 6 no carro. Faltam 3 para o carro.');
  });
});

describe('estado sem depender de cor (DSG-10, NF-07)', () => {
  it('o nome falado do item diz o estado por extenso, em cada estado', () => {
    expect(nomeFaladoDoItem('Lanterna', '2', 'aSeparar')).toBe('Lanterna, 2, a separar. Abrir o item');
    expect(nomeFaladoDoItem('Lanterna', '2', 'separei')).toBe('Lanterna, 2, separei, fora do carro. Abrir o item');
    expect(nomeFaladoDoItem('Lanterna', '2', 'carro')).toBe('Lanterna, 2, está no carro. Abrir o item');
  });
});

describe('gravar a marcação no aparelho (B4)', () => {
  it('os dois passos gravam pack_state e o item volta do banco com o estado novo', async () => {
    const v = await comLista();
    const itens = await lerItens(v.ctx, v.tripId);
    const lanterna = itens.find((i) => i.catalogKey === 'lanterna');
    expect(lanterna).toBeDefined();
    const id = lanterna?.id ?? '';
    expect(await tocarNoItem(v.ctx, id, 'separei')).toEqual({ marca: marca('set_aside'), mudou: true });
    const depois = acharItem(secoesDaLista(await lerItens(v.ctx, v.tripId)), id);
    expect(depois && estadoNaTela(depois)).toBe('separei');
    expect(await tocarNoItem(v.ctx, id, 'carro')).toEqual({ marca: marca('in_car'), mudou: true });
    expect((await listarItens(v.ctx, v.tripId)).find((l) => l.id === id)?.pack_state).toBe('in_car');
    expect(await tocarNoItem(v.ctx, id, 'carro')).toEqual({ marca: marca('set_aside'), mudou: true });
    expect(await tocarNoItem(v.ctx, id, 'separei')).toEqual({ marca: marca('todo'), mudou: true });
    expect((await listarItens(v.ctx, v.tripId)).find((l) => l.id === id)?.pack_state).toBe('todo');
  });

  it('separar numa transação só tira "preciso comprar"; ligar só vale em item a separar', async () => {
    const v = await comLista();
    const id = (await listarItens(v.ctx, v.tripId)).find((l) => l.catalog_key === 'lanterna')?.id ?? '';
    expect(await alternarCompra(v.ctx, id)).toEqual({ marca: marca('todo', true), mudou: true });
    expect((await listarItens(v.ctx, v.tripId)).find((l) => l.id === id)).toMatchObject({ pack_state: 'todo', need_buy: 1 });
    // Separar tira a marca, no mesmo gesto.
    expect(await tocarNoItem(v.ctx, id, 'separei')).toEqual({ marca: marca('set_aside', false), mudou: true });
    expect((await listarItens(v.ctx, v.tripId)).find((l) => l.id === id)).toMatchObject({ pack_state: 'set_aside', need_buy: 0 });
    // Item separado não aceita a marca; nada é gravado.
    const antes = { ...v.sqlite.prepare('select updated_at, _metadata from trip_item where id = ?').get(id) };
    expect(await alternarCompra(v.ctx, id)).toEqual({ marca: marca('set_aside', false), mudou: false });
    expect({ ...v.sqlite.prepare('select updated_at, _metadata from trip_item where id = ?').get(id) }).toEqual(antes);
    // Voltar a "a separar" e ligar de novo; desligar também grava.
    await tocarNoItem(v.ctx, id, 'separei');
    expect((await alternarCompra(v.ctx, id)).marca).toEqual(marca('todo', true));
    expect((await alternarCompra(v.ctx, id)).marca).toEqual(marca('todo', false));
  });

  it('escrita que não muda nada não gera linha nem entra na fila (o fluxo da tela respeita a B4)', async () => {
    const v = await comLista();
    const id = (await listarItens(v.ctx, v.tripId))[0]?.id ?? '';
    const antes = { ...v.sqlite.prepare('select updated_at, _metadata from trip_item where id = ?').get(id) };
    expect(await alterarItem(v.ctx, id, { pack_state: 'todo', need_buy: false })).toBe(false);
    expect({ ...v.sqlite.prepare('select updated_at, _metadata from trip_item where id = ?').get(id) }).toEqual(antes);
  });

  it('item removido ou que não existe não se marca', async () => {
    const v = await comLista();
    const id = (await listarItens(v.ctx, v.tripId))[0]?.id ?? '';
    await removerItem(v.ctx, id);
    expect((await tocarNoItem(v.ctx, id, 'carro')).mudou).toBe(false);
    expect((await alternarCompra(v.ctx, id)).mudou).toBe(false);
    expect((await tocarNoItem(v.ctx, 'nao-existe', 'carro')).mudou).toBe(false);
    expect((await listarItens(v.ctx, v.tripId, { incluirRemovidos: true })).find((l) => l.id === id)?.pack_state).toBe('todo');
  });

  it('medição: item_state_changed a cada mudança com o estado novo, need_buy_marked só ao ligar, sem nome', async () => {
    const v = await comLista();
    const medicao = await criarMedicaoDoApp(v.ctx);
    const id = (await listarItens(v.ctx, v.tripId)).find((l) => l.catalog_key === 'lanterna')?.id ?? '';
    await tocarNoItem(v.ctx, id, 'separei', medicao);
    await tocarNoItem(v.ctx, id, 'carro', medicao);
    await tocarNoItem(v.ctx, id, 'carro', medicao);
    await tocarNoItem(v.ctx, id, 'separei', medicao);
    await alternarCompra(v.ctx, id, medicao); // liga
    await alternarCompra(v.ctx, id, medicao); // desliga: sem evento
    const eventos = (await lerLoteDeEventos(v.ctx, 50)).filter((e) => e.name === 'item_state_changed' || e.name === 'need_buy_marked');
    expect(eventos.map((e) => [e.name, JSON.parse(e.props)])).toEqual([
      ['item_state_changed', { catalog_key: 'lanterna', to_state: 'set_aside' }],
      ['item_state_changed', { catalog_key: 'lanterna', to_state: 'in_car' }],
      ['item_state_changed', { catalog_key: 'lanterna', to_state: 'set_aside' }],
      ['item_state_changed', { catalog_key: 'lanterna', to_state: 'todo' }],
      ['need_buy_marked', { catalog_key: 'lanterna' }],
    ]);
  });

  it('item escrito à mão entra no evento por is_custom, nunca pelo nome (P20)', async () => {
    const v = await comLista();
    const { inserirItens } = await import('../../dados/acesso/itens');
    const [id = ''] = await inserirItens(v.ctx, v.tripId, [{ family_id: null, name: 'Rede da Carla', qty: 1, origin: 'manual', category: 'lazer' }]);
    const medicao = await criarMedicaoDoApp(v.ctx);
    await tocarNoItem(v.ctx, id, 'carro', medicao);
    await alternarCompra(v.ctx, id, medicao); // item separado: sem marca, sem evento
    await tocarNoItem(v.ctx, id, 'separei', medicao);
    await alternarCompra(v.ctx, id, medicao);
    const eventos = (await lerLoteDeEventos(v.ctx, 50)).filter((e) => e.name === 'item_state_changed' || e.name === 'need_buy_marked');
    expect(eventos.map((e) => [e.name, JSON.parse(e.props)])).toEqual([
      ['item_state_changed', { is_custom: true, to_state: 'in_car' }],
      ['item_state_changed', { is_custom: true, to_state: 'todo' }],
      ['need_buy_marked', { is_custom: true }],
    ]);
    expect(JSON.stringify(eventos)).not.toContain('Rede');
  });

  it('marcar os 69 itens em sequência, cada toque numa gravação, termina na hora e deixa a lista toda no carro', async () => {
    const v = await comLista();
    const itens = await listarItens(v.ctx, v.tripId);
    const inicio = performance.now();
    for (const i of itens) await tocarNoItem(v.ctx, i.id, 'carro');
    const ms = performance.now() - inicio;
    expect((await listarItens(v.ctx, v.tripId)).every((l) => l.pack_state === 'in_car')).toBe(true);
    // Folga larga para máquina lenta: o ponto é "sem travar" (cada toque ~ms), não um orçamento fino.
    expect(ms).toBeLessThan(5000);
    expect(catalogo.itens.length).toBeGreaterThan(0);
  });
});

describe('a fila da tela: o toque responde na hora e grava em ordem (SPEC §4)', () => {
  type Dados = { secoes: SecaoDaLista[] };

  async function tela() {
    const v = await comLista();
    let dados: Dados | null = { secoes: secoesDaLista(await lerItens(v.ctx, v.tripId)) };
    const recarregar = vi.fn();
    const marcacao = criarMarcacao<Dados>({
      ctx: v.ctx,
      medicao: await criarMedicaoDoApp(v.ctx),
      dados: () => dados,
      trocar: (novos) => {
        dados = novos;
      },
      recarregar,
    });
    return { v, marcacao, recarregar, dados: () => dados as Dados };
  }

  const esperarFila = () => new Promise((r) => setTimeout(r, 50));

  it('o estado muda na memória antes de gravar e o "x de y" da categoria acompanha', async () => {
    const { v, marcacao, dados } = await tela();
    const gas = acharPorChave(dados().secoes, 'gas');
    marcacao.mudarEstado(gas.id, 'carro');
    // Antes de a gravação terminar, a memória já mostra o item no carro.
    expect(acharItem(dados().secoes, gas.id)?.estado.packState).toBe('in_car');
    expect(dados().secoes.find((s) => s.categoria === 'cozinha')?.noCarro).toBe(1);
    await esperarFila();
    expect((await listarItens(v.ctx, v.tripId)).find((l) => l.id === gas.id)?.pack_state).toBe('in_car');
  });

  it('toques rápidos no mesmo item gravam na ordem e o banco termina igual à memória', async () => {
    const { v, marcacao, dados } = await tela();
    const id = acharPorChave(dados().secoes, 'lanterna').id;
    marcacao.mudarEstado(id, 'separei');
    marcacao.mudarEstado(id, 'carro');
    marcacao.mudarEstado(id, 'separei'); // carro ligado volta a "separei"
    marcacao.mudarEstado(id, 'aSeparar');
    marcacao.mudarEstado(id, 'carro');
    expect(acharItem(dados().secoes, id)?.estado.packState).toBe('in_car');
    await esperarFila();
    expect((await listarItens(v.ctx, v.tripId)).find((l) => l.id === id)?.pack_state).toBe('in_car');
  });

  it('pedido que nenhum toque da regra alcança é ignorado: nada muda na memória nem no banco', async () => {
    const { v, marcacao, dados } = await tela();
    const id = acharPorChave(dados().secoes, 'lanterna').id;
    marcacao.mudarEstado(id, 'aSeparar'); // já está a separar
    marcacao.mudarEstado('nao-existe', 'carro');
    await esperarFila();
    expect(acharItem(dados().secoes, id)?.estado.packState).toBe('todo');
    expect((await listarItens(v.ctx, v.tripId)).every((l) => l.pack_state === 'todo')).toBe(true);
  });

  it('"preciso comprar" na memória e no banco; separar tira a marca dos dois', async () => {
    const { v, marcacao, dados } = await tela();
    const id = acharPorChave(dados().secoes, 'lanterna').id;
    marcacao.alternarCompra(id);
    expect(acharItem(dados().secoes, id)?.estado.needBuy).toBe(true);
    marcacao.tocar(id, 'separei');
    expect(acharItem(dados().secoes, id)?.estado).toMatchObject({ packState: 'set_aside', needBuy: false });
    marcacao.alternarCompra(id); // item separado: ignorado
    expect(acharItem(dados().secoes, id)?.estado.needBuy).toBe(false);
    await esperarFila();
    expect((await listarItens(v.ctx, v.tripId)).find((l) => l.id === id)).toMatchObject({ pack_state: 'set_aside', need_buy: 0 });
  });

  it('gravação que falha manda a tela reler o aparelho', async () => {
    const { v, marcacao, dados, recarregar } = await tela();
    const id = acharPorChave(dados().secoes, 'lanterna').id;
    const erro = vi.spyOn(console, 'error').mockImplementation(() => undefined);
    const gravar = vi.spyOn(v.ctx.db, 'writeTransaction').mockRejectedValueOnce(new Error('disco cheio'));
    marcacao.mudarEstado(id, 'carro');
    await esperarFila();
    expect(recarregar).toHaveBeenCalledTimes(1);
    gravar.mockRestore();
    erro.mockRestore();
  });
});
