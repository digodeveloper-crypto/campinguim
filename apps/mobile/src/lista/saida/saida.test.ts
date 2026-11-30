import { describe, expect, it } from 'vitest';

import { alterarItem, listarItens, removerItem } from '../../dados/acesso/itens';
import { lerDadosDaLista } from '../leitura';
import { lerLoteDeEventos } from '../../dados/acesso/local';
import { obterViagem, alterarViagem } from '../../dados/acesso/viagens';
import { novoBancoDeTeste } from '../../dados/__testes__/bancoDeTeste';
import { criarMedicaoDoApp } from '../../medicao';
import { t, textos } from '../../textos';
import { RESPOSTAS_PADRAO, type RespostasDaViagem } from '../../viagens/formulario';
import { gravarNovaViagem } from '../../viagens/gravar';
import { garantirLista, lerItens } from '../gravar';
import { criarMarcacao } from '../marcacao/ganchos';
import { secoesDaLista, type SecaoDaLista } from '../modelo';
import { marcarTarefa, tarefasDaVespera } from '../tarefas';
import { confirmarSaida } from './confirmar';
import { deixadosParaTras, montarAviso, TETO_DA_CONTAGEM } from './regra';

// Feature 1.5 (PRD E1-06; decisões P6, P13, P14 e P30): a regra do aviso de saída e a confirmação,
// contra o SQLite do Node (como a 1.2 e a 1.4). Viagem de referência da SPEC, seção 9: barraca com
// carro, 2 noites, 2 adultos, 2 crianças, 1 pet, frio, sem chuva (69 itens e 6 tarefas de véspera).
const REFERENCIA: RespostasDaViagem = { ...RESPOSTAS_PADRAO, tipo: 'tent_car', noites: 2, criancas: 2, pets: 1, clima: 'cold' };
const semAvisoDa16 = { aoCriarViagemComData: () => undefined };

async function comLista() {
  const banco = await novoBancoDeTeste();
  const r = await gravarNovaViagem(banco.ctx, REFERENCIA, semAvisoDa16);
  if (!r.ok) throw new Error('respostas inválidas');
  await garantirLista(banco.ctx, r.viagem.tripId);
  return { ...banco, tripId: r.viagem.tripId };
}
type Viagem = Awaited<ReturnType<typeof comLista>>;

/** Todos os itens no carro, menos os três primeiros, que ficam "separei" (a tela 6 do protótipo: 65 de 68). */
async function tresSeparadosFora(v: Viagem): Promise<string[]> {
  const linhas = (await listarItens(v.ctx, v.tripId)).filter((l) => l.removed !== 1);
  const fora = linhas.slice(0, 3).map((l) => l.id);
  for (const l of linhas) await alterarItem(v.ctx, l.id, { pack_state: fora.includes(l.id) ? 'set_aside' : 'in_car' });
  return fora;
}

const secoes = async (v: Viagem) => secoesDaLista(await lerItens(v.ctx, v.tripId));
const nomes = (grupo: SecaoDaLista[]) => grupo.flatMap((s) => s.itens.map((i) => i.id)).sort();

describe('as duas listas e as tarefas (E1-06; P30, D2 e D3)', () => {
  it('com 3 itens "separei" e o resto no carro, a primeira lista tem exatamente os 3 e a segunda está vazia', async () => {
    const v = await comLista();
    const fora = await tresSeparadosFora(v);
    const aviso = montarAviso(await secoes(v), []);
    expect(nomes(aviso.separadosFora)).toEqual([...fora].sort());
    expect(aviso.naoSeparados).toEqual([]);
    expect(aviso.contagem).toMatchObject({ separadosFora: 3, naoSeparados: 0, foraDoCarro: 3 });
    // O "x de y no carro" da tela é só de itens: 66 de 69 na viagem de referência.
    expect(aviso.contagem.total).toBe(69);
    expect(aviso.contagem.noCarro).toBe(66);
    expect(aviso.cargaFechada).toBe(false);
  });

  it('item a separar aparece na segunda lista; item no carro não aparece em nenhuma; removido não aparece', async () => {
    const v = await comLista();
    const linhas = (await listarItens(v.ctx, v.tripId)).filter((l) => l.removed !== 1);
    const [aSeparar = '', separado = '', noCarro = '', removido = ''] = linhas.map((l) => l.id);
    await alterarItem(v.ctx, separado, { pack_state: 'set_aside' });
    await alterarItem(v.ctx, noCarro, { pack_state: 'in_car' });
    await removerItem(v.ctx, removido);
    const aviso = montarAviso(await secoes(v), []);
    const todos = [...nomes(aviso.separadosFora), ...nomes(aviso.naoSeparados)];
    expect(nomes(aviso.naoSeparados)).toContain(aSeparar);
    expect(nomes(aviso.separadosFora)).toEqual([separado]);
    expect(todos).not.toContain(noCarro);
    expect(todos).not.toContain(removido);
    // 69 itens, 1 removido: 68 na lista, 1 no carro, 67 fora (66 a separar e 1 separei).
    expect(aviso.contagem).toMatchObject({ total: 68, noCarro: 1, separadosFora: 1, naoSeparados: 66, foraDoCarro: 67 });
  });

  it('agrupa por categoria como a lista, na ordem dela, e a categoria sem item no estado some', async () => {
    const v = await comLista();
    await tresSeparadosFora(v);
    const todas = await secoes(v);
    const aviso = montarAviso(todas, []);
    const ordem = todas.map((s) => s.categoria);
    const categorias = aviso.separadosFora.map((s) => s.categoria);
    expect(categorias).toEqual(ordem.filter((c) => categorias.includes(c)));
    for (const s of aviso.separadosFora) {
      // O cabeçalho da categoria segue sendo o da categoria inteira.
      const inteira = todas.find((x) => x.categoria === s.categoria);
      expect(s.total).toBe(inteira?.itens.length);
      expect(s.noCarro).toBe(inteira?.noCarro);
    }
    expect(aviso.naoSeparados).toEqual([]);
  });

  it('as tarefas da véspera por fazer ficam num grupo próprio e não entram no número de itens', async () => {
    const v = await comLista();
    await tresSeparadosFora(v);
    const tarefas = await tarefasDaVespera(v.ctx, v.tripId);
    expect(tarefas).toHaveLength(6);
    await marcarTarefa(v.ctx, v.tripId, tarefas[0]?.key ?? '', true);
    const aviso = montarAviso(await secoes(v), await tarefasDaVespera(v.ctx, v.tripId));
    expect(aviso.tarefas.map((x) => x.key)).toEqual(tarefas.slice(1).map((x) => x.key));
    expect(aviso.contagem.tarefas).toBe(5);
    expect(aviso.contagem.foraDoCarro).toBe(3);
    expect(aviso.contagem.total).toBe(69);
  });

  it('item "preciso comprar" que não está no carro entra, só uma vez, na lista dos não separados', async () => {
    const v = await comLista();
    const id = (await listarItens(v.ctx, v.tripId))[0]?.id ?? '';
    await alterarItem(v.ctx, id, { need_buy: true });
    const aviso = montarAviso(await secoes(v), []);
    expect(nomes(aviso.naoSeparados).filter((x) => x === id)).toHaveLength(1);
    const item = aviso.naoSeparados.flatMap((s) => s.itens).find((i) => i.id === id);
    expect(item?.estado.needBuy).toBe(true);
  });
});

describe('carga fechada, botão e "sem pendência" (D4 e D5)', () => {
  it('com tudo no carro a carga fecha e o botão passa de "Sair assim mesmo" a "Confirmar saída"', async () => {
    const v = await comLista();
    await tresSeparadosFora(v);
    const marcacao = await marcarOsTres(v);
    const antes = montarAviso(marcacao.dados().secoes, []);
    expect(antes.cargaFechada).toBe(false);
    const rotulo = (cargaFechada: boolean) => (cargaFechada ? textos.acoes.confirmarSaida : textos.acoes.sairAssimMesmo);
    expect(rotulo(antes.cargaFechada)).toBe('Sair assim mesmo');
    for (const id of marcacao.ids) marcacao.marcacao.tocar(id, 'carro');
    await marcacao.esperar();
    const depois = montarAviso(marcacao.dados().secoes, []);
    expect(depois.cargaFechada).toBe(true);
    expect(rotulo(depois.cargaFechada)).toBe('Confirmar saída');
  });

  it('marcar "está no carro" ali tira o item da lista e atualiza o "x de y no carro. Carga fechada."', async () => {
    const v = await comLista();
    const fora = await tresSeparadosFora(v);
    const { marcacao, dados, esperar } = await marcarOsTres(v);
    const [primeiro = ''] = fora;
    marcacao.tocar(primeiro, 'carro');
    const meio = montarAviso(dados().secoes, []);
    // Na memória, na hora: sai da primeira lista e o contador sobe de 66 para 67.
    expect(nomes(meio.separadosFora)).not.toContain(primeiro);
    expect(meio.contagem).toMatchObject({ separadosFora: 2, noCarro: 67, total: 69 });
    expect(t('lista.progressoNoCarro', { feitos: meio.contagem.noCarro, total: meio.contagem.total })).toBe('67 de 69 no carro');
    expect(t('avisoDeSaida.faltam', { n: meio.contagem.separadosFora })).toBe('2 itens separados ainda fora do carro.');
    marcacao.tocar(fora[1] ?? '', 'carro');
    marcacao.tocar(fora[2] ?? '', 'carro');
    await esperar();
    const fim = montarAviso(dados().secoes, []);
    expect(fim.separadosFora).toEqual([]);
    expect(t('avisoDeSaida.completo', { feitos: fim.contagem.noCarro, total: fim.contagem.total })).toBe('69 de 69 no carro. Carga fechada.');
    // E a gravação no aparelho acompanhou a tela.
    expect((await lerItens(v.ctx, v.tripId)).filter((i) => i.estado.packState === 'in_car')).toHaveLength(69);
  });

  it('sem item fora do carro e sem tarefa por fazer não há pendência (confirma direto, D4); a tarefa por fazer é pendência', async () => {
    const v = await comLista();
    await tresSeparadosFora(v);
    for (const l of await listarItens(v.ctx, v.tripId)) await alterarItem(v.ctx, l.id, { pack_state: 'in_car' });
    const tarefas = await tarefasDaVespera(v.ctx, v.tripId);
    const comTarefas = montarAviso(await secoes(v), tarefas);
    expect(comTarefas.cargaFechada).toBe(true);
    expect(comTarefas.semPendencia).toBe(false);
    for (const x of tarefas) await marcarTarefa(v.ctx, v.tripId, x.key, true);
    const semNada = montarAviso(await secoes(v), await tarefasDaVespera(v.ctx, v.tripId));
    expect(semNada.semPendencia).toBe(true);
    expect(semNada.tarefas).toEqual([]);
  });

  it('o item que sobra fora do carro é pendência mesmo sem tarefa', async () => {
    const v = await comLista();
    await tresSeparadosFora(v);
    expect(montarAviso(await secoes(v), []).semPendencia).toBe(false);
  });

  it('lista vazia (todos os itens removidos) não tem item fora do carro', () => {
    const aviso = montarAviso([], []);
    expect(aviso.cargaFechada).toBe(true);
    expect(aviso.semPendencia).toBe(true);
    expect(aviso.contagem).toMatchObject({ total: 0, noCarro: 0, foraDoCarro: 0 });
  });
});

describe('confirmar a saída (P6, P14, P30; evento da B6)', () => {
  const eventosDaSaida = async (v: Viagem) => (await lerLoteDeEventos(v.ctx, 50)).filter((e) => e.name === 'departure_checked').map((e) => JSON.parse(e.props) as unknown);

  it('com pendências: a viagem passa a traveling e o evento leva o número que ficou para trás', async () => {
    const v = await comLista();
    await tresSeparadosFora(v);
    const medicao = await criarMedicaoDoApp(v.ctx);
    expect((await obterViagem(v.ctx, v.tripId))?.status).toBe('packing');
    const resultado = await confirmarSaida(v.ctx, v.tripId, medicao);
    expect(resultado).toEqual({ confirmou: true, deixadosParaTras: 3 });
    expect((await obterViagem(v.ctx, v.tripId))?.status).toBe('traveling');
    expect(await eventosDaSaida(v)).toEqual([{ left_behind_count: 3 }]);
  });

  it('o número do evento soma itens a separar e separados fora do carro, sem tarefas e sem removidos', async () => {
    const v = await comLista();
    const linhas = (await listarItens(v.ctx, v.tripId)).filter((l) => l.removed !== 1);
    await alterarItem(v.ctx, linhas[0]?.id ?? '', { pack_state: 'in_car' });
    await alterarItem(v.ctx, linhas[1]?.id ?? '', { pack_state: 'set_aside' });
    await removerItem(v.ctx, linhas[2]?.id ?? '');
    // 69 itens, 1 removido, 1 no carro: 67 não estão no carro (1 separei e 66 a separar), com as 6 tarefas por fazer.
    const resultado = await confirmarSaida(v.ctx, v.tripId, await criarMedicaoDoApp(v.ctx));
    expect(resultado).toEqual({ confirmou: true, deixadosParaTras: 67 });
    expect(await eventosDaSaida(v)).toEqual([{ left_behind_count: 67 }]);
  });

  it('sem pendência: confirma com left_behind_count 0, no mesmo caminho', async () => {
    const v = await comLista();
    for (const l of await listarItens(v.ctx, v.tripId)) await alterarItem(v.ctx, l.id, { pack_state: 'in_car' });
    const resultado = await confirmarSaida(v.ctx, v.tripId, await criarMedicaoDoApp(v.ctx));
    expect(resultado).toEqual({ confirmou: true, deixadosParaTras: 0 });
    expect((await obterViagem(v.ctx, v.tripId))?.status).toBe('traveling');
    expect(await eventosDaSaida(v)).toEqual([{ left_behind_count: 0 }]);
  });

  it('o número visto na tela vale quando há toques ainda na fila, e o teto do catálogo (9999) vale sempre', async () => {
    const v = await comLista();
    await confirmarSaida(v.ctx, v.tripId, await criarMedicaoDoApp(v.ctx), 2);
    expect(await eventosDaSaida(v)).toEqual([{ left_behind_count: 2 }]);
    const w = await comLista();
    const r = await confirmarSaida(w.ctx, w.tripId, await criarMedicaoDoApp(w.ctx), 20000);
    expect(r).toEqual({ confirmou: true, deixadosParaTras: TETO_DA_CONTAGEM });
    expect(deixadosParaTras([])).toBe(0);
  });

  it('confirmar de novo não grava nem conta outra saída', async () => {
    const v = await comLista();
    const medicao = await criarMedicaoDoApp(v.ctx);
    await confirmarSaida(v.ctx, v.tripId, medicao);
    const de_novo = await confirmarSaida(v.ctx, v.tripId, medicao);
    expect(de_novo).toEqual({ confirmou: false, motivo: 'ja-saiu' });
    expect(await eventosDaSaida(v)).toHaveLength(1);
  });

  it('só a lista gerada sai: viagem em planning (sem lista) ou apagada não muda de estado', async () => {
    const banco = await novoBancoDeTeste();
    const r = await gravarNovaViagem(banco.ctx, REFERENCIA, semAvisoDa16);
    if (!r.ok) throw new Error('respostas inválidas');
    const medicao = await criarMedicaoDoApp(banco.ctx);
    expect(await confirmarSaida(banco.ctx, r.viagem.tripId, medicao)).toEqual({ confirmou: false, motivo: 'sem-lista' });
    expect((await obterViagem(banco.ctx, r.viagem.tripId))?.status).toBe('planning');
    expect(await confirmarSaida(banco.ctx, 'nao-existe', medicao)).toEqual({ confirmou: false, motivo: 'inexistente' });
    expect(await eventosDaSaida({ ...banco, tripId: r.viagem.tripId })).toEqual([]);
  });

  it('só muda o estado da viagem (nada de itens, tarefas ou datas) e funciona sem a medição', async () => {
    const v = await comLista();
    await tresSeparadosFora(v);
    const antes = JSON.stringify(await listarItens(v.ctx, v.tripId));
    const viagemAntes = await obterViagem(v.ctx, v.tripId);
    await confirmarSaida(v.ctx, v.tripId);
    expect(JSON.stringify(await listarItens(v.ctx, v.tripId))).toBe(antes);
    const depois = await obterViagem(v.ctx, v.tripId);
    const sem = (x: object | null) => ({ ...x, status: 'x', updated_at: 0, _metadata: '' });
    expect(sem(depois)).toEqual(sem(viagemAntes));
    expect(depois?.status).toBe('traveling');
    expect(await tarefasDaVespera(v.ctx, v.tripId)).toHaveLength(6);
  });

  it('viagem sem data sai do mesmo jeito (P30: vale também sem data)', async () => {
    const v = await comLista();
    expect((await obterViagem(v.ctx, v.tripId))?.start_date ?? null).toBeNull();
    expect((await confirmarSaida(v.ctx, v.tripId)).confirmou).toBe(true);
  });

  it('a lista da viagem que saiu continua abrindo e não gera de novo (a 1.2 só gera em planning)', async () => {
    const v = await comLista();
    await confirmarSaida(v.ctx, v.tripId);
    const dados = await lerDadosDaLista(v.ctx, v.tripId, { medicao: await criarMedicaoDoApp(v.ctx) });
    expect(dados?.viagem.status).toBe('traveling');
    expect(dados?.secoes.flatMap((s) => s.itens)).toHaveLength(69);
  });

  it('um estado fora da ordem (volta ou encerrada) não volta a "traveling"', async () => {
    const v = await comLista();
    await alterarViagem(v.ctx, v.tripId, { status: 'returning' });
    expect(await confirmarSaida(v.ctx, v.tripId)).toEqual({ confirmou: false, motivo: 'ja-saiu' });
    expect((await obterViagem(v.ctx, v.tripId))?.status).toBe('returning');
  });
});

describe('textos do aviso de saída (DESIGN.md 10; V5)', () => {
  it('tom do diário de expedição, sem exclamação, e as frases do protótipo', () => {
    const a = textos.avisoDeSaida;
    expect(t('avisoDeSaida.faltam', { n: 3 })).toBe('3 itens separados ainda fora do carro.');
    expect(t('avisoDeSaida.faltam', { n: 1 })).toBe('1 item separado ainda fora do carro.');
    expect(a.naoSeparadosVazio).toBe('Nada ficou sem separar.');
    expect(a.saidaConfirmada).toBe('Saída confirmada.');
    for (const texto of [a.titulo, a.separadosFora, a.naoSeparados, a.naoSeparadosVazio, a.separadosForaVazio, a.saidaConfirmada, a.faltam, a.completo, a.noCarroAria]) {
      expect(texto).not.toContain('!');
    }
    expect(t('avisoDeSaida.noCarroAria', { nome: 'Lanterna' })).toBe('Lanterna: está no carro');
  });
});

/** A marcação da 1.4 sobre as categorias do aviso, como a tela a usa. */
async function marcarOsTres(v: Viagem) {
  type Dados = { secoes: SecaoDaLista[] };
  let dados: Dados = { secoes: await secoes(v) };
  const ids = nomes(montarAviso(dados.secoes, []).separadosFora);
  const marcacao = criarMarcacao<Dados>({
    ctx: v.ctx,
    medicao: await criarMedicaoDoApp(v.ctx),
    dados: () => dados,
    trocar: (novos) => {
      dados = novos;
    },
    recarregar: () => undefined,
  });
  return { marcacao, ids, dados: () => dados, esperar: () => new Promise((r) => setTimeout(r, 50)) };
}

