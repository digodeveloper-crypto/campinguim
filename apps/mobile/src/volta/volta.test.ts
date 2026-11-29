import { carregarCatalogo, type EstadoDaVolta } from '@campinguim/core';
import { describe, expect, it, vi } from 'vitest';

import { ESTADOS } from '../componentes/estados';
import { alterarItem, inserirItens, listarItens, removerItem } from '../dados/acesso/itens';
import { lerEstado, lerLoteDeEventos } from '../dados/acesso/local';
import { alterarViagem, obterViagem } from '../dados/acesso/viagens';
import type { SituacaoDaViagem } from '../dados/valores';
import { novoBancoDeTeste } from '../dados/__testes__/bancoDeTeste';
import { HORARIOS } from '../lembretes/configuracao';
import { reavaliarLembretes } from '../lembretes/motor';
import { dadosDoAviso, type LembretePlanejado } from '../lembretes/regras';
import type { AvisoAgendado, SistemaDeAvisos } from '../lembretes/sistema';
import { garantirLista, lerItens } from '../lista/gravar';
import { secoesDaLista } from '../lista/modelo';
import { tarefasDaVespera } from '../lista/tarefas';
import { criarMedicaoDoApp } from '../medicao';
import { t, textos } from '../textos';
import { RESPOSTAS_PADRAO, type RespostasDaViagem } from '../viagens/formulario';
import { gravarNovaViagem } from '../viagens/gravar';
import {
  abrirVolta,
  chaveDaAbertura,
  chaveDaConclusao,
  concluirVolta,
  dataLocalDe,
  lerVolta,
  marcarTarefaDaVolta,
  situacaoDaVolta,
  tocarEmConferido,
  tocarEmSecar,
  voltaConcluida,
  type DadosDaVolta,
} from './estado';
import { avisoDeNaoConferidos, nomeFaladoNaVolta, progressoFalado, textoDoProgresso, textoDoQueFalta } from './falas';
import {
  aposConferido,
  aposSecar,
  contarNaoConferidos,
  contarParaSecar,
  estadoNaTela,
  estaConferido,
  naConferencia,
  progressoDaVolta,
  secoesDaVolta,
  tarefasDaVolta,
  tarefasDosItens,
  temSinalDeSecar,
} from './modelo';
import { criarVolta } from './toques';

// Feature 1.8 (PRD E1-10 e §10; decisões P6, P16, P19, P30). Contra o SQLite do Node, como a 1.2, a 1.4 e a
// 1.6, com a viagem de referência da SPEC, seção 9 (barraca com carro, 2 noites, 2 adultos, 2 crianças,
// 1 pet, frio, sem chuva) e a imitação do sistema de avisos da 1.6.
const catalogo = carregarCatalogo();
const REFERENCIA: RespostasDaViagem = { ...RESPOSTAS_PADRAO, tipo: 'tent_car', noites: 2, criancas: 2, pets: 1, clima: 'cold' };
const semAvisoDa16 = { aoCriarViagemComData: () => undefined };
const hora = (ano: number, mes: number, dia: number, h: number, m = 0) => new Date(ano, mes - 1, dia, h, m).getTime();
const ANTES = hora(2026, 12, 1, 9);

/** Viagem de referência com a lista gerada (1.2), já em `traveling` (a 1.5 confirma a saída). Ida em 18/12/2026, volta em 20/12. */
async function viagemEmEstadia({ comData = true, status = 'traveling' }: { comData?: boolean; status?: SituacaoDaViagem } = {}) {
  const banco = await novoBancoDeTeste();
  const r = await gravarNovaViagem(banco.ctx, { ...REFERENCIA, destino: 'Cunha', dataDeIda: comData ? '18/12/2026' : '' }, semAvisoDa16);
  if (!r.ok) throw new Error('respostas inválidas');
  await garantirLista(banco.ctx, r.viagem.tripId);
  await alterarViagem(banco.ctx, r.viagem.tripId, { status });
  return { ...banco, tripId: r.viagem.tripId };
}

/** O sistema de avisos imitado: só agenda, cancela e lista (a porta do expo-notifications). */
function imitacao() {
  const agendados = new Map<string, AvisoAgendado & { quando: number }>();
  const sistema: SistemaDeAvisos = {
    async agendar(l: LembretePlanejado) {
      agendados.set(l.id, { id: l.id, titulo: l.titulo, corpo: l.corpo, dados: JSON.parse(JSON.stringify(dadosDoAviso(l))) as unknown, quando: l.quando });
    },
    async cancelar(id) {
      agendados.delete(id);
    },
    async listarAgendados() {
      return [...agendados.values()].map(({ quando: _q, ...a }) => a);
    },
    lerPermissao: () => Promise.resolve('concedida'),
    pedirPermissao: () => Promise.resolve('concedida'),
    lerAlarmeExato: () => Promise.resolve(true),
    pedirAlarmeExato: () => Promise.resolve(true),
    abrirConfiguracoes: () => Promise.resolve(),
  };
  const lista = () => [...agendados.values()].sort((a, b) => a.quando - b.quando);
  return { sistema, lista, ids: () => lista().map((a) => a.id), de: (id: string) => agendados.get(id) };
}

async function dadosDaVolta(ctx: Awaited<ReturnType<typeof viagemEmEstadia>>['ctx'], tripId: string): Promise<DadosDaVolta> {
  const d = await lerVolta(ctx, tripId);
  if (!d) throw new Error('viagem sumiu');
  return d;
}

/** O primeiro item de cada tipo, pela chave do catálogo. */
async function itemPorChave(ctx: Awaited<ReturnType<typeof viagemEmEstadia>>['ctx'], tripId: string, chave: string) {
  const item = (await lerItens(ctx, tripId)).find((i) => i.catalogKey === chave);
  if (!item) throw new Error(`item ${chave} fora da lista`);
  return item;
}

describe('a conferência: a lista de ida vira lista de conferência (E1-10)', () => {
  it('traz os itens não removidos, todos "não conferido" e destacados no início', async () => {
    const v = await viagemEmEstadia();
    const { itens } = await dadosDaVolta(v.ctx, v.tripId);
    const daConferencia = itens.filter(naConferencia);
    expect(daConferencia).toHaveLength(itens.length);
    expect(daConferencia.every((i) => i.estado.returnState === 'unchecked')).toBe(true);
    expect(daConferencia.every((i) => estadoNaTela(i.estado.returnState) === 'naoConferido')).toBe(true);
    expect(progressoDaVolta(itens)).toEqual({ conferidos: 0, total: itens.length, faltam: itens.length, completo: false });
    expect(contarNaoConferidos(itens)).toBe(itens.length);
  });

  it('os itens se agrupam por categoria, na ordem da lista, e o item-tarefa vai para as tarefas', async () => {
    const v = await viagemEmEstadia();
    const { itens } = await dadosDaVolta(v.ctx, v.tripId);
    const secoes = secoesDaVolta(itens);
    const tarefas = tarefasDosItens(itens);
    expect(secoes.map((s) => s.categoria)).toEqual(secoesDaLista(itens.filter((i) => i.tarefa === null)).map((s) => s.categoria));
    expect(secoes.flatMap((s) => s.itens).every((i) => i.tarefa === null)).toBe(true);
    expect(tarefas.length).toBeGreaterThan(0);
    expect(tarefas.every((i) => i.tarefa !== null)).toBe(true);
    // Todos os itens da lista estão em algum lugar da tela, sem repetir.
    expect(secoes.flatMap((s) => s.itens).length + tarefas.length).toBe(itens.length);
    expect(secoes.every((s) => s.conferidos === 0)).toBe(true);
  });

  it('item removido pela pessoa e item "faltou" ficam fora da conferência (P16, P30 D6)', async () => {
    const v = await viagemEmEstadia();
    const antes = await dadosDaVolta(v.ctx, v.tripId);
    const lanterna = await itemPorChave(v.ctx, v.tripId, 'lanterna');
    const manta = await itemPorChave(v.ctx, v.tripId, 'manta');
    await removerItem(v.ctx, manta.id);
    await alterarItem(v.ctx, lanterna.id, { missing: true });
    const { itens } = await dadosDaVolta(v.ctx, v.tripId);
    expect(itens.filter(naConferencia)).toHaveLength(antes.itens.length - 2);
    const ids = new Set([...secoesDaVolta(itens).flatMap((s) => s.itens), ...tarefasDosItens(itens)].map((i) => i.id));
    expect(ids.has(manta.id)).toBe(false);
    expect(ids.has(lanterna.id)).toBe(false);
    expect(progressoDaVolta(itens).total).toBe(antes.itens.length - 2);
  });

  it('item adicionado durante a estadia entra na conferência (P30 D6)', async () => {
    const v = await viagemEmEstadia();
    const antes = await dadosDaVolta(v.ctx, v.tripId);
    await inserirItens(v.ctx, v.tripId, [{ family_id: null, name: 'Corda extra', category: 'abrigo', qty: 1, origin: 'manual' }]);
    const { itens } = await dadosDaVolta(v.ctx, v.tripId);
    expect(progressoDaVolta(itens).total).toBe(antes.itens.length + 1);
    const nova = secoesDaVolta(itens).flatMap((s) => s.itens).find((i) => i.nome === 'Corda extra');
    expect(nova?.estado.returnState).toBe('unchecked');
  });
});

describe('os estados da volta são exclusivos (PRD §10; P16)', () => {
  it('"conferido" liga e desliga; em item "secar", o toque passa a conferido simples', () => {
    expect(aposConferido('unchecked')).toBe('checked');
    expect(aposConferido('checked')).toBe('unchecked');
    expect(aposConferido('dry_at_home')).toBe('checked');
    expect(aposConferido('wash_at_home')).toBe('checked');
  });

  it('"secar ou lavar em casa" é um sinal só: liga em qualquer estado e desliga voltando a conferido', () => {
    expect(aposSecar('unchecked')).toBe('dry_at_home');
    expect(aposSecar('checked')).toBe('dry_at_home');
    expect(aposSecar('dry_at_home')).toBe('checked');
    // O `wash_at_home` que vier do banco vale o mesmo sinal.
    expect(aposSecar('wash_at_home')).toBe('checked');
    expect(temSinalDeSecar('wash_at_home')).toBe(true);
  });

  it('cada estado tem um nome na tela, com ícone e texto (nunca só cor), e só "não conferido" fica pendente', () => {
    const casos: [EstadoDaVolta, string][] = [
      ['unchecked', 'naoConferido'],
      ['checked', 'conferido'],
      ['dry_at_home', 'secar'],
      ['wash_at_home', 'secar'],
    ];
    for (const [estado, naTela] of casos) {
      expect(estadoNaTela(estado)).toBe(naTela);
      const e = ESTADOS[estadoNaTela(estado)];
      expect(e.texto.length).toBeGreaterThan(0);
      expect(e.icone.length).toBeGreaterThan(0);
    }
    expect(['unchecked', 'checked', 'dry_at_home', 'wash_at_home'].filter((s) => !estaConferido(s as EstadoDaVolta))).toEqual(['unchecked']);
    expect(ESTADOS.naoConferido.texto).toBe('não conferido');
    expect(ESTADOS.secar.texto).toBe('secar ou lavar em casa');
  });

  it('grava no aparelho, item a item, sem mexer no estado de separação nem em "preciso comprar"', async () => {
    const v = await viagemEmEstadia();
    const item = await itemPorChave(v.ctx, v.tripId, 'lanterna');
    const antes = (await listarItens(v.ctx, v.tripId)).find((l) => l.id === item.id);
    expect((await tocarEmConferido(v.ctx, item.id)).estado).toBe('checked');
    expect((await tocarEmSecar(v.ctx, item.id)).estado).toBe('dry_at_home');
    expect((await tocarEmConferido(v.ctx, item.id)).estado).toBe('checked');
    expect((await tocarEmConferido(v.ctx, item.id)).estado).toBe('unchecked');
    expect((await tocarEmSecar(v.ctx, item.id)).estado).toBe('dry_at_home');
    expect((await tocarEmSecar(v.ctx, item.id)).estado).toBe('checked');
    const depois = (await listarItens(v.ctx, v.tripId)).find((l) => l.id === item.id);
    expect(depois?.return_state).toBe('checked');
    expect([depois?.pack_state, depois?.need_buy]).toEqual([antes?.pack_state, antes?.need_buy]);
  });

  it('só avisa que o sinal de "secar" mudou quando ele muda de verdade', async () => {
    const v = await viagemEmEstadia();
    const item = await itemPorChave(v.ctx, v.tripId, 'lanterna');
    expect((await tocarEmConferido(v.ctx, item.id)).mudouOSinalDeSecar).toBe(false);
    expect((await tocarEmSecar(v.ctx, item.id)).mudouOSinalDeSecar).toBe(true);
    expect((await tocarEmConferido(v.ctx, item.id)).mudouOSinalDeSecar).toBe(true);
    expect((await tocarEmSecar(v.ctx, item.id)).mudouOSinalDeSecar).toBe(true);
    expect((await tocarEmSecar(v.ctx, item.id)).mudouOSinalDeSecar).toBe(true);
  });

  it('item removido, item "faltou" e item que não existe não mudam', async () => {
    const v = await viagemEmEstadia();
    const manta = await itemPorChave(v.ctx, v.tripId, 'manta');
    const lanterna = await itemPorChave(v.ctx, v.tripId, 'lanterna');
    await removerItem(v.ctx, manta.id);
    await alterarItem(v.ctx, lanterna.id, { missing: true });
    for (const id of [manta.id, lanterna.id, 'nao-existe']) {
      expect(await tocarEmConferido(v.ctx, id)).toEqual({ estado: null, mudouOSinalDeSecar: false });
      expect(await tocarEmSecar(v.ctx, id)).toEqual({ estado: null, mudouOSinalDeSecar: false });
    }
    expect((await listarItens(v.ctx, v.tripId, { incluirRemovidos: true })).find((l) => l.id === manta.id)?.return_state).toBe('unchecked');
  });
});

describe('progresso "x de y conferidos" (régua da volta)', () => {
  it('por categoria e no total; "secar ou lavar em casa" conta como conferido; o resto fica pendente', async () => {
    const v = await viagemEmEstadia();
    const { itens } = await dadosDaVolta(v.ctx, v.tripId);
    const cozinha = secoesDaVolta(itens).find((s) => s.categoria === 'cozinha');
    expect(cozinha).toBeDefined();
    const [a, b, c] = cozinha?.itens ?? [];
    if (!a || !b || !c) throw new Error('cozinha com menos de três itens');
    await tocarEmConferido(v.ctx, a.id);
    await tocarEmConferido(v.ctx, b.id);
    await tocarEmSecar(v.ctx, c.id);
    const depois = await dadosDaVolta(v.ctx, v.tripId);
    const secao = secoesDaVolta(depois.itens).find((s) => s.categoria === 'cozinha');
    expect(secao?.conferidos).toBe(3);
    expect(progressoDaVolta(depois.itens)).toEqual({ conferidos: 3, total: itens.length, faltam: itens.length - 3, completo: false });
    expect(contarNaoConferidos(depois.itens)).toBe(itens.length - 3);
    expect(contarParaSecar(depois.itens)).toBe(1);
    expect(textoDoProgresso(progressoDaVolta(depois.itens))).toBe(`3 de ${String(itens.length)} conferidos`);
    // Os que não foram tocados continuam destacados.
    expect(depois.itens.filter((i) => estadoNaTela(i.estado.returnState) === 'naoConferido')).toHaveLength(itens.length - 3);
  });

  it('tudo conferido completa a régua; lista vazia nunca completa', () => {
    expect(progressoDaVolta([])).toEqual({ conferidos: 0, total: 0, faltam: 0, completo: false });
  });

  it('as frases: o que falta, o nome falado do progresso e o aviso de concluir sem conferir', () => {
    const p = { conferidos: 12, total: 68, faltam: 56, completo: false };
    expect(textoDoQueFalta(p)).toBe('Faltam 56 para conferir.');
    expect(textoDoQueFalta({ ...p, faltam: 1 })).toBe('Falta 1 para conferir.');
    expect(textoDoQueFalta({ conferidos: 68, total: 68, faltam: 0, completo: true })).toBe(textos.volta.completo);
    expect(progressoFalado(p)).toBe('Progresso da volta: 12 de 68 conferidos. Faltam 56 para conferir.');
    expect(avisoDeNaoConferidos(3)).toBe('Faltam 3 itens sem conferir. Eles ficam marcados como não conferidos.');
    expect(avisoDeNaoConferidos(1)).toBe('Falta 1 item sem conferir. Ele fica marcado como não conferido.');
    expect(nomeFaladoNaVolta('Lanterna', '2', 'unchecked')).toBe('Lanterna, 2, não conferido');
    expect(nomeFaladoNaVolta('Barraca', '1', 'dry_at_home')).toBe('Barraca, 1, secar ou lavar em casa');
    expect(t('volta.alternarConferido', { nome: 'Lanterna' })).toBe('Lanterna: conferido');
    expect(t('volta.alternarSecar', { nome: 'Lanterna' })).toBe('Lanterna: secar ou lavar em casa');
  });
});

describe('as tarefas da volta (SPEC §5; P16: o texto vem do catálogo)', () => {
  it('seis tarefas, quatro de desmontagem e duas "em casa", em seções separadas, na ordem do catálogo', () => {
    const { desmontagem, emCasa } = tarefasDaVolta(new Set());
    expect(desmontagem.map((tarefa) => tarefa.texto)).toEqual([
      'Contar os espeques.',
      'Apagar o fogo até esfriar.',
      'Recolher todo o lixo.',
      'Olhar o chão em volta da barraca antes de sair.',
    ]);
    expect(emCasa.map((tarefa) => tarefa.texto)).toEqual(['Em casa: abrir a barraca para secar.', 'Em casa: guardar o saco de dormir solto, fora do saco de compressão.']);
    expect([...desmontagem, ...emCasa].every((tarefa) => !tarefa.feito)).toBe(true);
    expect(catalogo.tarefas.volta).toHaveLength(6);
  });

  it('o "feito" fica na tabela só local da 1.2, por viagem, e não mexe nas tarefas de véspera', async () => {
    const v = await viagemEmEstadia();
    const outra = await gravarNovaViagem(v.ctx, REFERENCIA, semAvisoDa16);
    if (!outra.ok) throw new Error('respostas inválidas');
    expect(await marcarTarefaDaVolta(v.ctx, v.tripId, 'espeques', true)).toBe(true);
    expect(await marcarTarefaDaVolta(v.ctx, v.tripId, 'espeques', true)).toBe(false);
    expect(await marcarTarefaDaVolta(v.ctx, v.tripId, 'lixo', true)).toBe(true);
    const dados = await dadosDaVolta(v.ctx, v.tripId);
    const { desmontagem } = tarefasDaVolta(dados.feitas);
    expect(desmontagem.filter((tarefa) => tarefa.feito).map((tarefa) => tarefa.key)).toEqual(['espeques', 'lixo']);
    expect((await tarefasDaVespera(v.ctx, v.tripId)).some((tarefa) => tarefa.feito)).toBe(false);
    // Outra viagem não vê o "feito"; desmarcar apaga.
    expect((await dadosDaVolta(v.ctx, outra.viagem.tripId)).feitas.size).toBe(0);
    expect(await marcarTarefaDaVolta(v.ctx, v.tripId, 'espeques', false)).toBe(true);
    expect([...(await dadosDaVolta(v.ctx, v.tripId)).feitas]).toEqual(['lixo']);
    // A tarefa fora do catálogo é recusada.
    await expect(marcarTarefaDaVolta(v.ctx, v.tripId, 'inventada', true)).rejects.toThrow();
  });

  it('as tarefas não entram na régua dos itens conferidos', async () => {
    const v = await viagemEmEstadia();
    const antes = progressoDaVolta((await dadosDaVolta(v.ctx, v.tripId)).itens);
    await marcarTarefaDaVolta(v.ctx, v.tripId, 'fogo', true);
    expect(progressoDaVolta((await dadosDaVolta(v.ctx, v.tripId)).itens)).toEqual(antes);
  });
});

describe('abrir a volta: a viagem passa a `returning` (P6, P16, P30 D1)', () => {
  it('em `traveling`, com ou sem data, muda o estado uma vez e grava o dia em que abriu', async () => {
    for (const comData of [true, false]) {
      const v = await viagemEmEstadia({ comData });
      const r = await abrirVolta(v.ctx, v.tripId, () => hora(2026, 12, 20, 10));
      expect(r).toEqual({ mudouDeEstado: true, abertaEm: '2026-12-20' });
      expect((await obterViagem(v.ctx, v.tripId))?.status).toBe('returning');
      expect(await lerEstado(v.ctx, chaveDaAbertura(v.tripId))).toBe('2026-12-20');
      // Abrir de novo (a tela volta ao primeiro plano) não muda nada, nem o dia.
      expect(await abrirVolta(v.ctx, v.tripId, () => hora(2026, 12, 25, 10))).toEqual({ mudouDeEstado: false, abertaEm: '2026-12-20' });
    }
  });

  it('antes da saída confirmada ou depois de fechada, o estado não muda', async () => {
    for (const status of ['planning', 'packing', 'closed'] as const) {
      const v = await viagemEmEstadia({ status });
      expect(await abrirVolta(v.ctx, v.tripId)).toEqual({ mudouDeEstado: false, abertaEm: null });
      expect((await obterViagem(v.ctx, v.tripId))?.status).toBe(status);
    }
  });

  it('viagem que não existe é erro', async () => {
    const v = await viagemEmEstadia();
    await expect(abrirVolta(v.ctx, 'nao-existe')).rejects.toThrow();
    expect(await lerVolta(v.ctx, 'nao-existe')).toBeNull();
  });

  it('a data local usa o calendário do aparelho', () => {
    expect(dataLocalDe(hora(2026, 12, 20, 23, 59))).toBe('2026-12-20');
    expect(dataLocalDe(hora(2027, 1, 1, 0, 0))).toBe('2027-01-01');
  });
});

describe('concluir a volta (P16: permitido com itens não conferidos; P6; B6)', () => {
  it('grava a conclusão e registra o evento com o número de não conferidos, uma vez só', async () => {
    const v = await viagemEmEstadia();
    await abrirVolta(v.ctx, v.tripId);
    const medicao = await criarMedicaoDoApp(v.ctx);
    const { itens } = await dadosDaVolta(v.ctx, v.tripId);
    const lanterna = await itemPorChave(v.ctx, v.tripId, 'lanterna');
    await tocarEmConferido(v.ctx, lanterna.id);
    expect(await voltaConcluida(v.ctx, v.tripId)).toBe(false);
    const r = await concluirVolta(v.ctx, v.tripId, medicao);
    expect(r).toEqual({ naoConferidos: itens.length - 1, primeiraVez: true });
    expect(await voltaConcluida(v.ctx, v.tripId)).toBe(true);
    expect(await lerEstado(v.ctx, chaveDaConclusao(v.tripId))).not.toBeNull();
    // Concluir de novo não repete o evento.
    expect(await concluirVolta(v.ctx, v.tripId, medicao)).toEqual({ naoConferidos: itens.length - 1, primeiraVez: false });
    const eventos = (await lerLoteDeEventos(v.ctx, 100)).filter((e) => e.name === 'return_checklist_done');
    expect(eventos.map((e) => JSON.parse(e.props) as unknown)).toEqual([{ unchecked_count: itens.length - 1 }]);
    // Nunca texto livre: o evento só leva o número.
    expect(eventos[0]?.props).not.toMatch(/Lanterna|Cunha/);
    // A viagem segue em `returning`: quem fecha é a 1.9.
    expect((await obterViagem(v.ctx, v.tripId))?.status).toBe('returning');
  });

  it('com tudo conferido o evento leva zero; concluir sem medição também grava', async () => {
    const v = await viagemEmEstadia();
    await abrirVolta(v.ctx, v.tripId);
    const { itens } = await dadosDaVolta(v.ctx, v.tripId);
    for (const i of itens) await tocarEmConferido(v.ctx, i.id);
    const medicao = await criarMedicaoDoApp(v.ctx);
    expect(await concluirVolta(v.ctx, v.tripId, medicao)).toEqual({ naoConferidos: 0, primeiraVez: true });
    const evento = (await lerLoteDeEventos(v.ctx, 100)).find((e) => e.name === 'return_checklist_done');
    expect(JSON.parse(evento?.props ?? '{}')).toEqual({ unchecked_count: 0 });
    const w = await viagemEmEstadia();
    expect(await concluirVolta(w.ctx, w.tripId)).toMatchObject({ primeiraVez: true });
    expect(await voltaConcluida(w.ctx, w.tripId)).toBe(true);
  });
});

describe('lembretes da volta pelo motor da 1.6 (E1-10; SPEC §10; P19, P30 D1 e D8)', () => {
  const fim = hora(2026, 12, 20, 8);

  it('"Antes de sair" no último dia às 8h, junto com os dois de antes da viagem, só com data', async () => {
    const v = await viagemEmEstadia();
    const s = imitacao();
    await reavaliarLembretes({ ctx: v.ctx, sistema: s.sistema, agora: () => ANTES }, v.tripId);
    expect(s.ids()).toEqual([`${v.tripId}:pack_reminder`, `${v.tripId}:eve_reminder`, `${v.tripId}:return_checklist`]);
    expect(s.de(`${v.tripId}:return_checklist`)).toMatchObject({ corpo: textos.notificacoes.checklistDaVolta, quando: fim });
    expect(textos.notificacoes.checklistDaVolta).toBe('Antes de sair: confira o que veio com você');
    expect(HORARIOS.checklistDaVolta).toEqual({ diasDepoisDoFim: 0, hora: 8, minuto: 0 });
    // Sem data, não há último dia: nenhum aviso da volta (RET-02).
    const w = await viagemEmEstadia({ comData: false });
    const sw = imitacao();
    await reavaliarLembretes({ ctx: w.ctx, sistema: sw.sistema, agora: () => ANTES }, w.tripId);
    expect(sw.ids()).toEqual([]);
  });

  it('concluir a volta cancela o "Antes de sair"; o horário que já passou não agenda (D8)', async () => {
    const v = await viagemEmEstadia();
    const s = imitacao();
    const deps = { ctx: v.ctx, sistema: s.sistema, agora: () => ANTES };
    await reavaliarLembretes(deps, v.tripId);
    await abrirVolta(v.ctx, v.tripId, () => fim + 1000);
    await concluirVolta(v.ctx, v.tripId);
    await reavaliarLembretes(deps, v.tripId);
    expect(s.ids()).toEqual([`${v.tripId}:pack_reminder`, `${v.tripId}:eve_reminder`]);
    // Depois do último dia às 8h, o aviso já não entra.
    const w = await viagemEmEstadia();
    const sw = imitacao();
    await reavaliarLembretes({ ctx: w.ctx, sistema: sw.sistema, agora: () => fim + 60_000 }, w.tripId);
    expect(sw.ids()).toEqual([]);
  });

  it('marcar o primeiro item "secar" agenda "A barraca já secou?" 2 dias depois da volta; desmarcar o último cancela', async () => {
    const v = await viagemEmEstadia();
    const s = imitacao();
    const agora = hora(2026, 12, 20, 10);
    const deps = { ctx: v.ctx, sistema: s.sistema, agora: () => agora };
    await abrirVolta(v.ctx, v.tripId, () => agora);
    const barraca = await itemPorChave(v.ctx, v.tripId, 'barraca');
    const saco = await itemPorChave(v.ctx, v.tripId, 'saco_dormir');
    await reavaliarLembretes(deps, v.tripId);
    expect(s.ids()).not.toContain(`${v.tripId}:dry_tent`);

    await tocarEmSecar(v.ctx, barraca.id, () => agora);
    await reavaliarLembretes(deps, v.tripId);
    expect(s.de(`${v.tripId}:dry_tent`)).toMatchObject({ corpo: textos.notificacoes.secarABarraca, quando: hora(2026, 12, 22, 18) });
    expect(textos.notificacoes.secarABarraca).toBe('A barraca já secou? Pode guardar');
    expect(t('mensagens.lembrete', { dias: HORARIOS.secarABarraca.diasDepoisDaVolta })).toBe('Lembrete em 2 dias');

    // Um segundo item com o sinal não duplica; desmarcar um deles mantém; desmarcar o último cancela.
    await tocarEmSecar(v.ctx, saco.id, () => agora);
    await reavaliarLembretes(deps, v.tripId);
    expect(s.ids().filter((id) => id.endsWith(':dry_tent'))).toHaveLength(1);
    await tocarEmSecar(v.ctx, barraca.id, () => agora);
    await reavaliarLembretes(deps, v.tripId);
    expect(s.ids()).toContain(`${v.tripId}:dry_tent`);
    await tocarEmConferido(v.ctx, saco.id, () => agora);
    await reavaliarLembretes(deps, v.tripId);
    expect(s.ids()).not.toContain(`${v.tripId}:dry_tent`);
  });

  it('o dia da volta é o último dos dois: o fim da viagem e o dia em que a volta abriu', async () => {
    const casos: [string, number, number][] = [
      ['abriu antes do fim: conta do fim (20/12)', hora(2026, 12, 18, 10), hora(2026, 12, 22, 18)],
      ['abriu no fim', hora(2026, 12, 20, 22), hora(2026, 12, 22, 18)],
      ['abriu depois do fim: conta da abertura (25/12)', hora(2026, 12, 25, 10), hora(2026, 12, 27, 18)],
    ];
    for (const [, abriuEm, esperado] of casos) {
      const v = await viagemEmEstadia();
      const s = imitacao();
      await abrirVolta(v.ctx, v.tripId, () => abriuEm);
      const barraca = await itemPorChave(v.ctx, v.tripId, 'barraca');
      await tocarEmSecar(v.ctx, barraca.id, () => abriuEm);
      await reavaliarLembretes({ ctx: v.ctx, sistema: s.sistema, agora: () => abriuEm }, v.tripId);
      expect(s.de(`${v.tripId}:dry_tent`)?.quando).toBe(esperado);
    }
  });

  it('viagem sem data: "A barraca já secou?" vale (conta do dia em que a volta abriu) e "Antes de sair" não existe', async () => {
    const v = await viagemEmEstadia({ comData: false });
    const s = imitacao();
    const agora = hora(2026, 12, 20, 10);
    await abrirVolta(v.ctx, v.tripId, () => agora);
    const barraca = await itemPorChave(v.ctx, v.tripId, 'barraca');
    await tocarEmSecar(v.ctx, barraca.id, () => agora);
    await reavaliarLembretes({ ctx: v.ctx, sistema: s.sistema, agora: () => agora }, v.tripId);
    expect(s.ids()).toEqual([`${v.tripId}:dry_tent`]);
    expect(s.de(`${v.tripId}:dry_tent`)?.quando).toBe(hora(2026, 12, 22, 18));
  });

  it('o sinal vale também com `wash_at_home` no banco; item removido ou "faltou" não conta', async () => {
    const v = await viagemEmEstadia();
    const agora = hora(2026, 12, 20, 10);
    await abrirVolta(v.ctx, v.tripId, () => agora);
    const barraca = await itemPorChave(v.ctx, v.tripId, 'barraca');
    const saco = await itemPorChave(v.ctx, v.tripId, 'saco_dormir');
    await alterarItem(v.ctx, barraca.id, { return_state: 'wash_at_home' });
    const viagem = await obterViagem(v.ctx, v.tripId);
    if (!viagem) throw new Error('sem viagem');
    expect((await situacaoDaVolta(v.ctx, viagem)).itensParaSecar).toBe(1);
    await alterarItem(v.ctx, saco.id, { return_state: 'dry_at_home' });
    expect((await situacaoDaVolta(v.ctx, viagem)).itensParaSecar).toBe(2);
    await alterarItem(v.ctx, saco.id, { missing: true });
    await removerItem(v.ctx, barraca.id);
    expect((await situacaoDaVolta(v.ctx, viagem)).itensParaSecar).toBe(0);
  });

  it('com os lembretes desligados ou a viagem fechada, nada da volta é agendado', async () => {
    const v = await viagemEmEstadia();
    const s = imitacao();
    const agora = hora(2026, 12, 20, 10);
    await abrirVolta(v.ctx, v.tripId, () => agora);
    const barraca = await itemPorChave(v.ctx, v.tripId, 'barraca');
    await tocarEmSecar(v.ctx, barraca.id, () => agora);
    await v.ctx.db.execute("insert into estado_local (chave, valor, atualizado_em) values ('lembretes_de_viagem', '0', ?)", [v.ctx.agora()]);
    await reavaliarLembretes({ ctx: v.ctx, sistema: s.sistema, agora: () => ANTES }, v.tripId);
    expect(s.ids()).toEqual([]);
    const f = await viagemEmEstadia({ status: 'closed' });
    const fechada = await obterViagem(f.ctx, f.tripId);
    if (!fechada) throw new Error('sem viagem');
    expect((await situacaoDaVolta(f.ctx, fechada)).concluida).toBe(true);
  });
});

describe('os toques na tela (resposta na hora, gravação em fila)', () => {
  async function tela(opcoes: { falhar?: boolean } = {}) {
    const v = await viagemEmEstadia();
    await abrirVolta(v.ctx, v.tripId);
    let dados: DadosDaVolta = await dadosDaVolta(v.ctx, v.tripId);
    const recarregar = vi.fn();
    const reavaliar = vi.fn();
    const medicao = await criarMedicaoDoApp(v.ctx);
    const volta = criarVolta({
      ctx: opcoes.falhar ? { ...v.ctx, db: { ...v.ctx.db, writeTransaction: () => Promise.reject(new Error('sem espaço')) } } : v.ctx,
      medicao,
      dados: () => dados,
      trocar: (novo) => {
        dados = novo;
      },
      recarregar,
      reavaliarLembretes: reavaliar,
    });
    return { ...v, volta, recarregar, reavaliar, atual: () => dados };
  }

  it('o toque troca o estado na memória antes de gravar, e a gravação segue a ordem dos toques', async () => {
    const t1 = await tela();
    const [a, b] = t1.atual().itens.filter(naConferencia);
    if (!a || !b) throw new Error('lista curta');
    t1.volta.conferir(a.id);
    expect(t1.atual().itens.find((i) => i.id === a.id)?.estado.returnState).toBe('checked');
    t1.volta.secar(b.id);
    t1.volta.secar(b.id);
    t1.volta.conferir(a.id);
    expect(t1.atual().itens.find((i) => i.id === a.id)?.estado.returnState).toBe('unchecked');
    const concluida = await t1.volta.concluir();
    expect(concluida?.primeiraVez).toBe(true);
    const linhas = await listarItens(t1.ctx, t1.tripId);
    expect(linhas.find((l) => l.id === a.id)?.return_state).toBe('unchecked');
    expect(linhas.find((l) => l.id === b.id)?.return_state).toBe('checked');
    expect(t1.atual().concluida).toBe(true);
  });

  it('os avisos são reavaliados quando o sinal de "secar" muda e quando a volta conclui; conferir simples não', async () => {
    const t1 = await tela();
    const [a] = t1.atual().itens.filter(naConferencia);
    if (!a) throw new Error('lista curta');
    t1.volta.conferir(a.id);
    await t1.volta.concluir().catch(() => null);
    // `concluir` reavalia uma vez; o toque em "conferido" não mudou o sinal.
    expect(t1.reavaliar).toHaveBeenCalledTimes(1);
    const t2 = await tela();
    const [b] = t2.atual().itens.filter(naConferencia);
    if (!b) throw new Error('lista curta');
    t2.volta.secar(b.id);
    t2.volta.secar(b.id);
    await t2.volta.concluir();
    expect(t2.reavaliar).toHaveBeenCalledTimes(3);
  });

  it('o "feito" de uma tarefa responde na hora e grava', async () => {
    const t1 = await tela();
    t1.volta.tarefa('espeques', true);
    expect(t1.atual().feitas.has('espeques')).toBe(true);
    await t1.volta.concluir();
    expect([...(await dadosDaVolta(t1.ctx, t1.tripId)).feitas]).toEqual(['espeques']);
    t1.volta.tarefa('espeques', false);
    expect(t1.atual().feitas.has('espeques')).toBe(false);
  });

  it('se a gravação falha, a tela relê o aparelho', async () => {
    const t1 = await tela({ falhar: true });
    const [a] = t1.atual().itens.filter(naConferencia);
    if (!a) throw new Error('lista curta');
    const erro = vi.spyOn(console, 'error').mockImplementation(() => undefined);
    t1.volta.conferir(a.id);
    await t1.volta.concluir();
    expect(t1.recarregar).toHaveBeenCalled();
    erro.mockRestore();
  });

  it('sem banco pronto o toque só troca a memória e nada quebra', async () => {
    const v = await viagemEmEstadia();
    let dados = await dadosDaVolta(v.ctx, v.tripId);
    const volta = criarVolta({ ctx: null, medicao: await criarMedicaoDoApp(v.ctx), dados: () => dados, trocar: (n) => (dados = n), recarregar: () => undefined });
    const [a] = dados.itens;
    if (!a) throw new Error('lista curta');
    volta.conferir(a.id);
    expect(await volta.concluir()).toBeNull();
  });
});

describe('a volta funciona sem rede (SPEC §4)', () => {
  it('nada da conferência, das tarefas, da conclusão e dos avisos precisa de rede: tudo lê e grava no banco do aparelho', async () => {
    const buscar = vi.fn(() => Promise.reject(new Error('sem rede')));
    vi.stubGlobal('fetch', buscar);
    try {
      const v = await viagemEmEstadia();
      const s = imitacao();
      await abrirVolta(v.ctx, v.tripId);
      const barraca = await itemPorChave(v.ctx, v.tripId, 'barraca');
      await tocarEmSecar(v.ctx, barraca.id);
      await marcarTarefaDaVolta(v.ctx, v.tripId, 'chao', true);
      await concluirVolta(v.ctx, v.tripId, await criarMedicaoDoApp(v.ctx));
      await reavaliarLembretes({ ctx: v.ctx, sistema: s.sistema, agora: () => ANTES }, v.tripId);
      expect(buscar).not.toHaveBeenCalled();
    } finally {
      vi.unstubAllGlobals();
    }
  });
});
