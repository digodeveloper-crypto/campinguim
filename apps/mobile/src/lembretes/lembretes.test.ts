import { describe, expect, it } from 'vitest';

import { lerEstado } from '../dados/acesso/local';
import { listarItens, marcarSeparacao } from '../dados/acesso/itens';
import { alterarViagem, apagarViagem, obterViagem } from '../dados/acesso/viagens';
import { novoBancoDeTeste } from '../dados/__testes__/bancoDeTeste';
import { contarItensASeparar, garantirLista, lerItens } from '../lista/gravar';
import { lerDadosDaLista } from '../lista/leitura';
import { criarMarcacao } from '../lista/marcacao/ganchos';
import { secoesDaLista, type SecaoDaLista } from '../lista/modelo';
import { salvarRespostas } from '../lista/respostas';
import { confirmarSaida } from '../lista/saida/confirmar';
import { criarMedicaoDoApp } from '../medicao';
import { textos } from '../textos';
import { RESPOSTAS_PADRAO } from '../viagens/formulario';
import { gravarNovaViagem } from '../viagens/gravar';
import { aoCriarViagemComData } from '../viagens/aoCriarViagemComData';
import { agruparPassadas } from './agrupar';
import { HORARIOS } from './configuracao';
import {
  cancelarLembretesDaViagem,
  CHAVE_LEMBRETES_LIGADOS,
  lembretesLigados,
  ligarLembretes,
  reagendarLembretesDaViagem,
  reagendarTodosOsLembretes,
  reavaliarLembretes,
  semFalhar,
} from './motor';
import {
  blocoDaPermissaoNosAjustes,
  CHAVE_ALARME_RECUSADO,
  CHAVE_PERMISSAO_EXPLICADA,
  concluirExplicacao,
  etapaPeloEstado,
  lerEstadoDaPermissao,
  lerPermissaoDoAviso,
  pedirPermissaoDoAviso,
  permitirAvisos,
  precisaExplicarPermissao,
  responderAlarmeExato,
  temViagemComData,
} from './permissao';
import { dadosDoAviso, idDoLembrete, instanteAntesDe, lerDadosDoAviso, planejarLembretes, viagemDoId, type LembretePlanejado } from './regras';
import { permissaoPelaResposta, type AvisoAgendado, type PermissaoDeAviso, type SistemaDeAvisos } from './sistema';

// Feature 1.6 (SPEC §10; PRD E1-08, RET-02, RET-03, RET-04, NF-06). Relógio injetado; o sistema de
// avisos é uma imitação em memória com a mesma porta do expo-notifications. O banco é o SQLite do
// Node, com a lista gerada pela 1.2.

const hora = (ano: number, mes: number, dia: number, h: number, m = 0) => new Date(ano, mes - 1, dia, h, m).getTime();

type OpcoesDaImitacao = {
  permissao?: PermissaoDeAviso;
  /** O que o pedido do sistema devolve (a pessoa toca em "Permitir" ou em "Não permitir"). */
  respostaAoPedido?: PermissaoDeAviso;
  alarmeExato?: boolean;
  respostaAoAlarme?: boolean;
  /** Quantos agendamentos o sistema "perde" sem avisar (achado F0-3, obs. 10). */
  perder?: number;
};

function imitacao(opcoes: OpcoesDaImitacao = {}) {
  const agendados = new Map<string, AvisoAgendado & { quando: number }>();
  let perder = opcoes.perder ?? 0;
  let permissao = opcoes.permissao ?? 'nao-pedida';
  let alarme = opcoes.alarmeExato ?? false;
  const chamadas = { pedidos: 0, pedidosDeAlarme: 0, agendar: 0, cancelar: 0, configuracoes: 0 };
  const sistema: SistemaDeAvisos = {
    async agendar(l: LembretePlanejado) {
      chamadas.agendar++;
      if (perder > 0) {
        perder--;
        return;
      }
      agendados.set(l.id, { id: l.id, titulo: l.titulo, corpo: l.corpo, dados: JSON.parse(JSON.stringify(dadosDoAviso(l))) as unknown, quando: l.quando });
    },
    async cancelar(id) {
      chamadas.cancelar++;
      agendados.delete(id);
    },
    async listarAgendados() {
      return [...agendados.values()].map(({ quando: _q, ...a }) => a);
    },
    async lerPermissao() {
      return permissao;
    },
    async pedirPermissao() {
      chamadas.pedidos++;
      if (permissao === 'nao-pedida') permissao = opcoes.respostaAoPedido ?? 'concedida';
      return permissao;
    },
    async lerAlarmeExato() {
      return alarme;
    },
    async pedirAlarmeExato() {
      chamadas.pedidosDeAlarme++;
      alarme = opcoes.respostaAoAlarme ?? false;
      return alarme;
    },
    async abrirConfiguracoes() {
      chamadas.configuracoes++;
    },
  };
  const lista = () => [...agendados.values()].sort((a, b) => a.quando - b.quando);
  return { sistema, chamadas, lista, ids: () => lista().map((a) => a.id) };
}

/** Viagem de referência com ida em 18/12/2026 e a lista gerada (1.2). */
async function viagemComLista(dataDeIda: string | null = '18/12/2026') {
  const { ctx } = await novoBancoDeTeste();
  const r = await gravarNovaViagem(ctx, { ...RESPOSTAS_PADRAO, tipo: 'tent_car', noites: 2, criancas: 2, destino: 'Cunha', dataDeIda: dataDeIda ?? '' }, { aoCriarViagemComData: () => undefined });
  if (!r.ok) throw new Error('não gravou');
  await garantirLista(ctx, r.viagem.tripId);
  return { ctx, tripId: r.viagem.tripId };
}

const ANTES = hora(2026, 12, 1, 9); // 1º/12/2026, 9h: os dois avisos ainda vão acontecer

describe('regras: quando e com que texto (SPEC §10)', () => {
  const viagem = { id: 'v1', name: 'Cunha, dez/2026', start_date: '2026-12-18', deleted_at: null };

  it('3 dias antes às 19h (RET-04) e véspera às 18h (E1-08), na hora local, com os horários da configuração', () => {
    expect(HORARIOS).toEqual({
      faltamItens: { diasAntesDaIda: 3, hora: 19, minuto: 0 }, vespera: { diasAntesDaIda: 1, hora: 18, minuto: 0 },
      checklistDaVolta: { diasDepoisDoFim: 0, hora: 8, minuto: 0 },
      secarABarraca: { diasDepoisDaVolta: 2, hora: 18, minuto: 0 },
    });
    const p = planejarLembretes({ viagem, itensASeparar: 12, ligados: true }, ANTES);
    expect(p.map((l) => [l.tipo, new Date(l.quando).toString()])).toEqual([
      ['pack_reminder', new Date(2026, 11, 15, 19).toString()],
      ['eve_reminder', new Date(2026, 11, 17, 18).toString()],
    ]);
    expect(p.map((l) => l.id)).toEqual(['v1:pack_reminder', 'v1:eve_reminder']);
  });

  it('textos da SPEC: "Faltam 3 dias: N itens para separar" no plural e no singular, e a véspera com as tarefas', () => {
    const [doze] = planejarLembretes({ viagem, itensASeparar: 12, ligados: true }, ANTES);
    const [um] = planejarLembretes({ viagem, itensASeparar: 1, ligados: true }, ANTES);
    expect(doze?.corpo).toBe('Faltam 3 dias: 12 itens para separar');
    expect(um?.corpo).toBe('Faltam 3 dias: 1 item para separar');
    const vespera = planejarLembretes({ viagem, itensASeparar: 0, ligados: true }, ANTES);
    expect(vespera.map((l) => l.corpo)).toEqual(['Amanhã é dia de camping: carregue as lanternas, congele o gelo e confira o gás']);
    expect(vespera[0]?.titulo).toBe('Cunha, dez/2026');
    expect(planejarLembretes({ viagem: { ...viagem, name: null }, itensASeparar: 0, ligados: true }, ANTES)[0]?.titulo).toBe(textos.app.nome);
  });

  it('o toque abre a tela da viagem, não o início', () => {
    for (const l of planejarLembretes({ viagem, itensASeparar: 3, ligados: true }, ANTES)) expect(l.url).toBe('/viagem/v1');
  });

  it('virada de mês e de ano: ida em 1º/1 avisa em 29/12 e 31/12', () => {
    const p = planejarLembretes({ viagem: { ...viagem, start_date: '2027-01-01' }, itensASeparar: 2, ligados: true }, ANTES);
    expect(p.map((l) => new Date(l.quando).toString())).toEqual([new Date(2026, 11, 29, 19).toString(), new Date(2026, 11, 31, 18).toString()]);
    expect(instanteAntesDe('2027-03-01', 3, 19, 0)).toBe(hora(2027, 2, 26, 19));
  });

  it('sem data, apagada ou com os lembretes desligados: nenhum aviso (RET-02, NF-06)', () => {
    expect(planejarLembretes({ viagem: { ...viagem, start_date: null }, itensASeparar: 9, ligados: true }, ANTES)).toEqual([]);
    expect(planejarLembretes({ viagem: { ...viagem, deleted_at: '2026-12-01T00:00:00Z' }, itensASeparar: 9, ligados: true }, ANTES)).toEqual([]);
    expect(planejarLembretes({ viagem, itensASeparar: 9, ligados: false }, ANTES)).toEqual([]);
  });

  it('o aviso de 3 dias só existe com itens a separar (RET-04); a véspera existe sempre', () => {
    expect(planejarLembretes({ viagem, itensASeparar: 0, ligados: true }, ANTES).map((l) => l.tipo)).toEqual(['eve_reminder']);
  });

  it('horário que já passou não agenda, sem aviso (P19)', () => {
    // Viagem criada com ida em 2 dias: o de 3 dias já passou, a véspera não.
    expect(planejarLembretes({ viagem, itensASeparar: 5, ligados: true }, hora(2026, 12, 16, 10)).map((l) => l.tipo)).toEqual(['eve_reminder']);
    // Exatamente na hora e depois: nada.
    expect(planejarLembretes({ viagem, itensASeparar: 5, ligados: true }, hora(2026, 12, 17, 18))).toEqual([]);
    expect(planejarLembretes({ viagem, itensASeparar: 5, ligados: true }, hora(2026, 12, 17, 18, 1))).toEqual([]);
    // Um minuto antes da véspera: ainda agenda.
    expect(planejarLembretes({ viagem, itensASeparar: 5, ligados: true }, hora(2026, 12, 17, 17, 59)).map((l) => l.tipo)).toEqual(['eve_reminder']);
  });

  it('viagem que já saiu não tem avisos de antes da viagem, nem o de 3 dias nem a véspera (1.5, P33)', () => {
    const com = (status: string | null | undefined) =>
      planejarLembretes({ viagem: status === undefined ? viagem : { ...viagem, status }, itensASeparar: 5, ligados: true }, ANTES).map((l) => l.tipo);
    // Antes da saída (e sem estado, como nos dados antigos): os dois avisos.
    for (const status of ['planning', 'packing', null, undefined]) expect(com(status), String(status)).toEqual(['pack_reminder', 'eve_reminder']);
    // Da saída em diante: nenhum.
    for (const status of ['traveling', 'returning', 'closed']) expect(com(status), status).toEqual([]);
  });

  it('data inválida não agenda nada', () => {
    expect(instanteAntesDe('2026-02-30', 1, 18, 0)).toBeNull();
    expect(instanteAntesDe('18/12/2026', 1, 18, 0)).toBeNull();
    expect(planejarLembretes({ viagem: { ...viagem, start_date: '2026-13-01' }, itensASeparar: 1, ligados: true }, ANTES)).toEqual([]);
  });

  it('id determinístico e leitura dos dados do aviso (só os deste motor)', () => {
    expect(idDoLembrete('a-b', 'eve_reminder')).toBe('a-b:eve_reminder');
    expect(viagemDoId('a-b:eve_reminder')).toBe('a-b');
    expect(viagemDoId('a-b:at_home')).toBeNull(); // não é da 0.1.0
    expect(viagemDoId('outro')).toBeNull();
    const [l] = planejarLembretes({ viagem, itensASeparar: 2, ligados: true }, ANTES);
    if (!l) throw new Error('sem lembrete');
    expect(lerDadosDoAviso(dadosDoAviso(l))).toEqual({ origem: 'lembrete-de-viagem', tripId: 'v1', tipo: 'pack_reminder', quando: l.quando, url: '/viagem/v1' });
    expect(lerDadosDoAviso({ ...dadosDoAviso(l), url: '/inicio' })).toBeNull();
    expect(lerDadosDoAviso({ url: '/viagem/v1' })).toBeNull();
    expect(lerDadosDoAviso(null)).toBeNull();
  });
});

describe('motor: agenda, reagenda e cancela no sistema do aparelho', () => {
  it('viagem com data e lista: os dois avisos aparecem na lista de agendados do sistema', async () => {
    const { ctx, tripId } = await viagemComLista();
    const s = imitacao();
    const r = await reagendarLembretesDaViagem({ ctx, sistema: s.sistema, agora: () => ANTES }, tripId);
    const n = await contarItensASeparar(ctx, tripId);
    expect(n).toBeGreaterThan(1);
    expect(r).toEqual({ agendados: [`${tripId}:pack_reminder`, `${tripId}:eve_reminder`, `${tripId}:return_checklist`], mantidos: [], cancelados: [], faltando: [] });
    expect(s.lista().map((a) => [a.corpo, a.quando])).toEqual([
      [`Faltam 3 dias: ${String(n)} itens para separar`, hora(2026, 12, 15, 19)],
      [textos.notificacoes.vespera, hora(2026, 12, 17, 18)],
      [textos.notificacoes.checklistDaVolta, hora(2026, 12, 20, 8)],
    ]);
  });

  it('rodar de novo sem mudança não reagenda (mantém)', async () => {
    const { ctx, tripId } = await viagemComLista();
    const s = imitacao();
    const deps = { ctx, sistema: s.sistema, agora: () => ANTES };
    await reagendarLembretesDaViagem(deps, tripId);
    const r = await reagendarLembretesDaViagem(deps, tripId);
    expect(r.agendados).toEqual([]);
    expect(r.mantidos).toHaveLength(3);
    expect(s.chamadas.agendar).toBe(3);
  });

  it('agendamento que some do sistema sem sinal é refeito e conferido (achado F0-3, obs. 10)', async () => {
    const { ctx, tripId } = await viagemComLista();
    const s = imitacao({ perder: 1 });
    const r = await reagendarLembretesDaViagem({ ctx, sistema: s.sistema, agora: () => ANTES }, tripId);
    expect(r.faltando).toEqual([]);
    expect(s.ids()).toEqual([`${tripId}:pack_reminder`, `${tripId}:eve_reminder`, `${tripId}:return_checklist`]);
    expect(s.chamadas.agendar).toBe(4);
  });

  it('se o sistema continua perdendo, o motor devolve o que faltou (não finge)', async () => {
    const { ctx, tripId } = await viagemComLista();
    const s = imitacao({ perder: 99 });
    const r = await reagendarLembretesDaViagem({ ctx, sistema: s.sistema, agora: () => ANTES }, tripId);
    expect(r.agendados).toEqual([]);
    expect(r.faltando).toEqual([`${tripId}:pack_reminder`, `${tripId}:eve_reminder`, `${tripId}:return_checklist`]);
  });

  it('mudar a data reagenda tudo e não deixa aviso velho', async () => {
    const { ctx, tripId } = await viagemComLista();
    const s = imitacao();
    const deps = { ctx, sistema: s.sistema, agora: () => ANTES };
    await reagendarLembretesDaViagem(deps, tripId);
    await alterarViagem(ctx, tripId, { start_date: '2026-12-25', end_date: '2026-12-27' });
    await reagendarLembretesDaViagem(deps, tripId);
    expect(s.lista().map((a) => a.quando)).toEqual([hora(2026, 12, 22, 19), hora(2026, 12, 24, 18), hora(2026, 12, 27, 8)]);
  });

  it('tirar a data cancela tudo (RET-02)', async () => {
    const { ctx, tripId } = await viagemComLista();
    const s = imitacao();
    const deps = { ctx, sistema: s.sistema, agora: () => ANTES };
    await reagendarLembretesDaViagem(deps, tripId);
    await alterarViagem(ctx, tripId, { start_date: null, end_date: null });
    const r = await reagendarLembretesDaViagem(deps, tripId);
    expect(r.cancelados.sort()).toEqual([`${tripId}:eve_reminder`, `${tripId}:pack_reminder`, `${tripId}:return_checklist`]);
    expect(s.ids()).toEqual([]);
  });

  it('confirmar a saída cancela os avisos de antes da viagem (1.5, P33), e só da viagem que saiu', async () => {
    const { ctx, tripId } = await viagemComLista();
    const outra = await gravarNovaViagem(ctx, { ...RESPOSTAS_PADRAO, tipo: 'tent_car', noites: 2, dataDeIda: '20/12/2026' }, { aoCriarViagemComData: () => undefined });
    if (!outra.ok) throw new Error('não gravou');
    await garantirLista(ctx, outra.viagem.tripId);
    const s = imitacao();
    const deps = { ctx, sistema: s.sistema, agora: () => ANTES };
    await reagendarTodosOsLembretes(deps);
    expect(s.ids().sort()).toEqual([`${tripId}:eve_reminder`, `${tripId}:pack_reminder`, `${tripId}:return_checklist`, `${outra.viagem.tripId}:eve_reminder`, `${outra.viagem.tripId}:pack_reminder`, `${outra.viagem.tripId}:return_checklist`].sort());
    const r = await confirmarSaida(ctx, tripId, undefined, undefined, { sistema: s.sistema, agora: () => ANTES });
    expect(r.confirmou).toBe(true);
    // Os da volta (1.8) seguem: a viagem que saiu ainda tem o "Antes de sair" no último dia.
    expect(s.ids().sort()).toEqual([`${tripId}:return_checklist`, `${outra.viagem.tripId}:eve_reminder`, `${outra.viagem.tripId}:pack_reminder`, `${outra.viagem.tripId}:return_checklist`].sort());
    // Uma passada geral depois (abrir o app) não traz os avisos de volta.
    await reagendarTodosOsLembretes(deps);
    expect(s.ids().filter((id) => id.startsWith(tripId))).toEqual([`${tripId}:return_checklist`]);
  });

  it('um erro do sistema de avisos não desfaz a saída', async () => {
    const { ctx, tripId } = await viagemComLista();
    const s = imitacao();
    const quebrado = { ...s.sistema, listarAgendados: () => Promise.reject(new Error('sistema fora')) };
    const r = await confirmarSaida(ctx, tripId, undefined, undefined, { sistema: quebrado });
    expect(r.confirmou).toBe(true);
    expect((await obterViagem(ctx, tripId))?.status).toBe('traveling');
  });

  it('apagar a viagem cancela todos os avisos dela, e só dela', async () => {
    const a = await viagemComLista();
    const s = imitacao();
    const deps = { ctx: a.ctx, sistema: s.sistema, agora: () => ANTES };
    const r2 = await gravarNovaViagem(a.ctx, { ...RESPOSTAS_PADRAO, tipo: 'tent_car', noites: 1, dataDeIda: '20/12/2026' }, { aoCriarViagemComData: () => undefined });
    if (!r2.ok) throw new Error('não gravou');
    await reagendarTodosOsLembretes(deps);
    expect(s.ids()).toHaveLength(5); // a segunda viagem não tem lista ainda: só a véspera e a volta
    await cancelarLembretesDaViagem(deps, a.tripId);
    expect(s.ids()).toEqual([`${r2.viagem.tripId}:eve_reminder`, `${r2.viagem.tripId}:return_checklist`]);
    // A viagem apagada no banco também perde os avisos na passada geral (e na da própria viagem).
    await reagendarLembretesDaViagem(deps, a.tripId);
    await apagarViagem(a.ctx, r2.viagem.tripId);
    await reagendarTodosOsLembretes(deps);
    expect(s.ids()).toEqual([`${a.tripId}:pack_reminder`, `${a.tripId}:eve_reminder`, `${a.tripId}:return_checklist`]);
    await apagarViagem(a.ctx, a.tripId);
    await reagendarLembretesDaViagem(deps, a.tripId);
    expect(s.ids()).toEqual([]);
  });

  it('o aviso de 3 dias segue o número de itens a separar e some quando chega a zero (reavaliarLembretes, 1.3 e 1.4)', async () => {
    const { ctx, tripId } = await viagemComLista();
    const s = imitacao();
    const deps = { ctx, sistema: s.sistema, agora: () => ANTES };
    await reagendarLembretesDaViagem(deps, tripId);
    const itens = await listarItens(ctx, tripId);
    const [primeiro, ...resto] = itens;
    if (!primeiro) throw new Error('lista vazia');
    await marcarSeparacao(ctx, primeiro.id, 'set_aside');
    await reavaliarLembretes(deps, tripId);
    expect(s.lista()[0]?.corpo).toBe(`Faltam 3 dias: ${String(itens.length - 1)} itens para separar`);
    for (const i of resto.slice(0, -1)) await marcarSeparacao(ctx, i.id, 'in_car');
    await reavaliarLembretes(deps, tripId);
    expect(s.lista()[0]?.corpo).toBe('Faltam 3 dias: 1 item para separar');
    const ultimo = resto.at(-1);
    if (!ultimo) throw new Error('lista curta');
    await marcarSeparacao(ctx, ultimo.id, 'in_car');
    const r = await reavaliarLembretes(deps, tripId);
    expect(r.cancelados).toEqual([`${tripId}:pack_reminder`]);
    expect(s.ids()).toEqual([`${tripId}:eve_reminder`, `${tripId}:return_checklist`]);
  });

  it('desligar "lembretes de viagem" cancela tudo; ligar agenda de novo (E1-08 "pode ser desligada", NF-06)', async () => {
    const { ctx, tripId } = await viagemComLista();
    const s = imitacao();
    const deps = { ctx, sistema: s.sistema, agora: () => ANTES };
    expect(await lembretesLigados(ctx)).toBe(true); // padrão: ligados
    await reagendarLembretesDaViagem(deps, tripId);
    await ligarLembretes(deps, false);
    expect(await lerEstado(ctx, CHAVE_LEMBRETES_LIGADOS)).toBe('0');
    expect(s.ids()).toEqual([]);
    // Desligados, nem a nova viagem com data agenda.
    await reagendarLembretesDaViagem(deps, tripId);
    expect(s.ids()).toEqual([]);
    await ligarLembretes(deps, true);
    expect(s.ids()).toEqual([`${tripId}:pack_reminder`, `${tripId}:eve_reminder`, `${tripId}:return_checklist`]);
  });

  it('passada geral: só viagens com data; avisos que não são deste motor ficam como estão', async () => {
    const semData = await viagemComLista(null);
    const s = imitacao();
    await s.sistema.agendar({ id: 'outro-aviso', tripId: 'x', tipo: 'group_pending', quando: ANTES + 1, titulo: 'x', corpo: 'x', url: '/x' });
    const r = await reagendarTodosOsLembretes({ ctx: semData.ctx, sistema: s.sistema, agora: () => ANTES });
    expect(r).toEqual({ agendados: [], mantidos: [], cancelados: [], faltando: [] });
    expect(s.ids()).toEqual(['outro-aviso']);
  });

  it('"refazer" (abertura do app) agenda de novo o que o sistema ainda lista, mas o Android apagou ("forçar parada", F0-3 caso f)', async () => {
    const { ctx, tripId } = await viagemComLista();
    const s = imitacao();
    const deps = { ctx, sistema: s.sistema, agora: () => ANTES };
    await reagendarTodosOsLembretes(deps);
    expect(s.chamadas.agendar).toBe(3);
    const r = await reagendarTodosOsLembretes(deps, { refazer: true });
    expect(s.chamadas.agendar).toBe(6);
    const todos = [`${tripId}:pack_reminder`, `${tripId}:eve_reminder`, `${tripId}:return_checklist`];
    expect(r.agendados).toEqual(todos);
    expect(r.cancelados).toEqual([]);
    expect(s.ids()).toEqual(todos);
  });

  it('passadas ao mesmo tempo (raiz, tela e Ajustes) não duplicam nem deixam sobra', async () => {
    const { ctx, tripId } = await viagemComLista();
    const s = imitacao();
    const deps = { ctx, sistema: s.sistema, agora: () => ANTES };
    await Promise.all([reagendarTodosOsLembretes(deps), reagendarLembretesDaViagem(deps, tripId), reagendarTodosOsLembretes(deps)]);
    expect(s.ids()).toEqual([`${tripId}:pack_reminder`, `${tripId}:eve_reminder`, `${tripId}:return_checklist`]);
    expect(s.chamadas.agendar).toBe(3);
  });

  it('a nova viagem com data agenda pelo ponto da 1.1; sem o motor, nada acontece', async () => {
    const { ctx } = await novoBancoDeTeste();
    const s = imitacao();
    const r = await gravarNovaViagem(ctx, { ...RESPOSTAS_PADRAO, tipo: 'tent_car', noites: 2, dataDeIda: '18/12/2099' }, {
      aoCriarViagemComData: (id) => aoCriarViagemComData(id, { ctx, sistema: s.sistema }),
    });
    if (!r.ok) throw new Error('não gravou');
    // A lista ainda não existe na criação: só a véspera (o de 3 dias entra quando a lista nasce).
    expect(s.ids()).toEqual([`${r.viagem.tripId}:eve_reminder`, `${r.viagem.tripId}:return_checklist`]);
    await expect(aoCriarViagemComData(r.viagem.tripId)).resolves.toBeUndefined();
  });

  it('a lista que nasce com o app aberto já sai com o aviso de 3 dias, sem esperar o segundo plano (RET-04)', async () => {
    const { ctx } = await novoBancoDeTeste();
    const s = imitacao();
    const deps = { ctx, sistema: s.sistema };
    const r = await gravarNovaViagem(ctx, { ...RESPOSTAS_PADRAO, tipo: 'tent_car', noites: 2, criancas: 2, dataDeIda: '18/12/2099' }, {
      aoCriarViagemComData: (id) => aoCriarViagemComData(id, deps),
    });
    if (!r.ok) throw new Error('não gravou');
    const tripId = r.viagem.tripId;
    expect(s.ids()).toEqual([`${tripId}:eve_reminder`, `${tripId}:return_checklist`]);

    // A tela da lista abre e gera a lista: é ela que pede a reavaliação (nenhuma passada da raiz).
    const passadas: Promise<unknown>[] = [];
    const medicao = await criarMedicaoDoApp(ctx);
    const aoGerar = () => void passadas.push(reavaliarLembretes(deps, tripId));
    const dados = await lerDadosDaLista(ctx, tripId, { medicao, aoGerar });
    await Promise.all(passadas);
    const total = await contarItensASeparar(ctx, tripId);
    expect(dados?.secoes.flatMap((sec) => sec.itens).length).toBe(total);
    expect(s.ids()).toEqual([`${tripId}:pack_reminder`, `${tripId}:eve_reminder`, `${tripId}:return_checklist`]);
    expect(s.lista()[0]?.corpo).toBe(`Faltam 3 dias: ${String(total)} itens para separar`);

    // Voltar à tela não gera de novo nem pede outra passada.
    await lerDadosDaLista(ctx, tripId, { medicao, aoGerar });
    expect(passadas.length).toBe(1);
  });

  it('editar respostas antes de a lista abrir: salvar gera a lista e o reagendamento da tela já põe o de 3 dias', async () => {
    const { ctx } = await novoBancoDeTeste();
    const s = imitacao();
    const deps = { ctx, sistema: s.sistema };
    const respostas = { ...RESPOSTAS_PADRAO, tipo: 'tent_car' as const, noites: 2, dataDeIda: '18/12/2099' };
    const r = await gravarNovaViagem(ctx, respostas, { aoCriarViagemComData: (id) => aoCriarViagemComData(id, deps) });
    if (!r.ok) throw new Error('não gravou');
    const tripId = r.viagem.tripId;
    // A ordem de `app/viagem/[id]/editar.tsx`: grava (e gera a lista) e só depois reagenda.
    const salvo = await salvarRespostas(ctx, tripId, { ...respostas, criancas: 1 }, '');
    expect(salvo.ok).toBe(true);
    await reagendarLembretesDaViagem(deps, tripId);
    expect(s.ids()).toEqual([`${tripId}:pack_reminder`, `${tripId}:eve_reminder`, `${tripId}:return_checklist`]);
  });

  it('falha do sistema de avisos não derruba quem chama', async () => {
    const { ctx, tripId } = await viagemComLista();
    const quebrado: SistemaDeAvisos = { ...imitacao().sistema, listarAgendados: () => Promise.reject(new Error('sem serviço')) };
    await expect(semFalhar(() => reagendarLembretesDaViagem({ ctx, sistema: quebrado, agora: () => ANTES }, tripId))).resolves.toBeNull();
    await expect(aoCriarViagemComData(tripId, { ctx, sistema: quebrado })).resolves.toBeUndefined();
  });
});

describe('ligação com a marcação da 1.4: o aviso de 3 dias acompanha os itens a separar (RET-04)', () => {
  type Dados = { secoes: SecaoDaLista[] };

  it('agruparPassadas: pedidos durante uma passada viram uma passada só, logo depois; erro não para a fila', async () => {
    let passadas = 0;
    let soltar: () => void = () => undefined;
    const pedir = agruparPassadas(async () => {
      passadas++;
      if (passadas === 1) await new Promise<void>((r) => (soltar = r));
      if (passadas === 2) throw new Error('falhou');
    });
    const primeira = pedir();
    for (let i = 0; i < 10; i++) void pedir();
    soltar();
    await primeira;
    expect(passadas).toBe(2);
    await pedir();
    expect(passadas).toBe(3);
  });

  it('marcar na lista reavalia depois de gravar: o número cai e o aviso some no último item (sem esperar o segundo plano)', async () => {
    const { ctx, tripId } = await viagemComLista();
    const s = imitacao();
    const deps = { ctx, sistema: s.sistema, agora: () => ANTES };
    await reagendarLembretesDaViagem(deps, tripId);
    let passadas = 0;
    const reavaliar = agruparPassadas(() => {
      passadas++;
      return reavaliarLembretes(deps, tripId);
    });
    let dados: Dados | null = { secoes: secoesDaLista(await lerItens(ctx, tripId)) };
    const marcacao = criarMarcacao<Dados>({
      ctx,
      medicao: await criarMedicaoDoApp(ctx),
      dados: () => dados,
      trocar: (novos) => {
        dados = novos;
      },
      recarregar: () => undefined,
      depoisDeMudarEstado: () => void reavaliar(),
    });
    const ids = (dados as Dados).secoes.flatMap((sec) => sec.itens.map((i) => i.id));
    const total = await contarItensASeparar(ctx, tripId);
    expect(ids.length).toBe(total);
    const [primeiro, ...resto] = ids;
    if (!primeiro) throw new Error('lista vazia');
    // Espera, sem chamar a reavaliação daqui, que a marcação a peça depois de gravar.
    const esperar = async (condicao: () => boolean) => {
      for (let i = 0; i < 200 && !condicao(); i++) await new Promise((r) => setTimeout(r, 10));
    };
    const corpoDe3Dias = () => s.lista().find((a) => a.id === `${tripId}:pack_reminder`)?.corpo;

    marcacao.tocar(primeiro, 'separei');
    const esperado = `Faltam 3 dias: ${String(total - 1)} itens para separar`;
    await esperar(() => corpoDe3Dias() === esperado);
    expect(corpoDe3Dias()).toBe(esperado);
    expect(passadas).toBe(1);

    // "Preciso comprar" não muda o que falta separar: nenhuma passada a mais.
    const antes = passadas;
    marcacao.alternarCompra(resto[0] ?? primeiro);
    await new Promise((r) => setTimeout(r, 50));
    expect(passadas).toBe(antes);

    // Toques seguidos até o último item: bem menos passadas que toques, e o aviso some.
    for (const id of resto) marcacao.tocar(id, 'carro');
    await esperar(() => corpoDe3Dias() === undefined);
    expect(await contarItensASeparar(ctx, tripId)).toBe(0);
    expect(s.ids()).toEqual([`${tripId}:eve_reminder`, `${tripId}:return_checklist`]);
    expect(passadas - antes).toBeLessThan(resto.length);
  });
});

describe('permissão: explicação antes do pedido (RET-03), negada e alarme exato (D2, P19)', () => {
  it('etapas pelo estado do aparelho', () => {
    expect(etapaPeloEstado({ permissao: 'nao-pedida', alarmeExato: false, alarmeRecusado: false })).toBe('explicar');
    expect(etapaPeloEstado({ permissao: 'negada', alarmeExato: false, alarmeRecusado: false })).toBe('negada');
    expect(etapaPeloEstado({ permissao: 'concedida', alarmeExato: false, alarmeRecusado: false })).toBe('alarme');
    expect(etapaPeloEstado({ permissao: 'concedida', alarmeExato: false, alarmeRecusado: true })).toBe('pronto');
    expect(etapaPeloEstado({ permissao: 'concedida', alarmeExato: true, alarmeRecusado: false })).toBe('pronto');
  });

  it('primeira viagem com data: explica; depois de concluída, nunca mais', async () => {
    const { ctx } = await novoBancoDeTeste();
    const s = imitacao();
    const deps = { ctx, sistema: s.sistema };
    expect(await precisaExplicarPermissao(deps)).toBe(true);
    await concluirExplicacao(ctx);
    expect(await lerEstado(ctx, CHAVE_PERMISSAO_EXPLICADA)).not.toBeNull();
    expect(await precisaExplicarPermissao(deps)).toBe(false);
    expect(s.chamadas.pedidos).toBe(0); // conferir o estado nunca mostra o pedido do sistema
  });

  it('com tudo concedido, a explicação não aparece', async () => {
    const { ctx } = await novoBancoDeTeste();
    expect(await precisaExplicarPermissao({ ctx, sistema: imitacao({ permissao: 'concedida', alarmeExato: true }).sistema })).toBe(false);
  });

  it('permitir: o pedido do sistema vem só depois do toque, e segue para o alarme exato', async () => {
    const { ctx } = await novoBancoDeTeste();
    const s = imitacao({ respostaAoPedido: 'concedida' });
    const deps = { ctx, sistema: s.sistema };
    expect(etapaPeloEstado(await lerEstadoDaPermissao(deps))).toBe('explicar');
    expect(s.chamadas.pedidos).toBe(0);
    expect(await permitirAvisos(deps)).toBe('alarme');
    expect(s.chamadas.pedidos).toBe(1);
  });

  it('alarme exato concedido na tela do sistema: pronto, sem recusa gravada', async () => {
    const { ctx } = await novoBancoDeTeste();
    const s = imitacao({ permissao: 'concedida', respostaAoAlarme: true });
    expect(await responderAlarmeExato({ ctx, sistema: s.sistema }, true)).toBe('pronto');
    expect(await lerEstado(ctx, CHAVE_ALARME_RECUSADO)).toBeNull();
    expect(s.chamadas.pedidosDeAlarme).toBe(1);
  });

  it('alarme exato recusado (ou "seguir sem isso"): o app não pede de novo (D2)', async () => {
    for (const abrir of [true, false]) {
      const { ctx } = await novoBancoDeTeste();
      const s = imitacao({ permissao: 'concedida', respostaAoAlarme: false });
      const deps = { ctx, sistema: s.sistema };
      expect(await responderAlarmeExato(deps, abrir)).toBe('pronto');
      expect(s.chamadas.pedidosDeAlarme).toBe(abrir ? 1 : 0);
      expect(await lerEstado(ctx, CHAVE_ALARME_RECUSADO)).not.toBeNull();
      expect(etapaPeloEstado(await lerEstadoDaPermissao(deps))).toBe('pronto');
      expect(await precisaExplicarPermissao(deps)).toBe(false);
    }
  });

  it('negada: a tela mostra o estado "negada" e os lembretes seguem agendados, sem quebrar', async () => {
    const { ctx, tripId } = await viagemComLista();
    const s = imitacao({ respostaAoPedido: 'negada' });
    const deps = { ctx, sistema: s.sistema };
    expect(await permitirAvisos(deps)).toBe('negada');
    // Se a pessoa ligar os avisos depois, nas configurações, os lembretes já estão lá.
    await reagendarLembretesDaViagem({ ...deps, agora: () => ANTES }, tripId);
    expect(s.ids()).toHaveLength(3);
    // Negada de antes (o sistema não pergunta mais): a explicação abre direto no estado negado.
    const { ctx: ctx2 } = await novoBancoDeTeste();
    const negadaAntes = imitacao({ permissao: 'negada' });
    expect(await precisaExplicarPermissao({ ctx: ctx2, sistema: negadaAntes.sistema })).toBe(true);
    expect(etapaPeloEstado(await lerEstadoDaPermissao({ ctx: ctx2, sistema: negadaAntes.sistema }))).toBe('negada');
  });

  it('Android 13+: a permissão nunca pedida vem como "denied" do expo-notifications; o que vale é "ainda pode perguntar"', () => {
    // Leitura real do emulador (Android 16, expo-notifications 58.1.9) antes de qualquer pedido:
    // status "denied", granted false, canAskAgain true. Isso é "não pedida", não recusa.
    expect(permissaoPelaResposta({ granted: false, canAskAgain: true })).toBe('nao-pedida');
    expect(permissaoPelaResposta({ granted: false, canAskAgain: false })).toBe('negada');
    expect(permissaoPelaResposta({ granted: true, canAskAgain: true })).toBe('concedida');
  });

  it('recusou uma vez (o Android ainda perguntaria): a tela e os Ajustes mostram negada, porque o app já pediu', async () => {
    const { ctx } = await viagemComLista();
    const base = imitacao();
    // O sistema do Android 13+ depois de uma recusa: sem permissão, mas ainda pode perguntar.
    const sistema: SistemaDeAvisos = { ...base.sistema, lerPermissao: async () => 'nao-pedida', pedirPermissao: async () => 'negada' };
    const deps = { ctx, sistema };
    expect(await lerPermissaoDoAviso(deps)).toBe('nao-pedida');
    expect(await precisaExplicarPermissao(deps)).toBe(true);
    expect(await permitirAvisos(deps)).toBe('negada');
    expect(await lerPermissaoDoAviso(deps)).toBe('negada');
    expect(etapaPeloEstado(await lerEstadoDaPermissao(deps))).toBe('negada');
    // Permitida depois nas configurações do sistema: vale o que o sistema diz.
    const depois = { ctx, sistema: { ...sistema, lerPermissao: async (): Promise<PermissaoDeAviso> => 'concedida' } };
    expect(await lerPermissaoDoAviso(depois)).toBe('concedida');
    // Pedido pelos Ajustes também conta como pedido.
    const { ctx: ctx2 } = await viagemComLista();
    await pedirPermissaoDoAviso({ ctx: ctx2, sistema });
    expect(await lerPermissaoDoAviso({ ctx: ctx2, sistema })).toBe('negada');
  });
  it('Ajustes sem viagem com data: nada de "Permitir avisos", só o texto neutro (P28, RET-03)', async () => {
    const base = { ligados: true, alarmeExato: true };
    const bloco = (permissao: PermissaoDeAviso, comData: boolean, extra: Partial<typeof base> = {}) =>
      blocoDaPermissaoNosAjustes({ ...base, ...extra, permissao, temViagemComData: comData });
    expect(bloco('nao-pedida', false)).toBe('quando-houver-data');
    expect(bloco('nao-pedida', true)).toBe('nao-pedida');
    expect(bloco('negada', false)).toBe('negada');
    expect(bloco('negada', true)).toBe('negada');
    expect(bloco('concedida', false)).toBe('nenhum');
    expect(bloco('concedida', true, { alarmeExato: false })).toBe('sem-alarme-exato');
    expect(bloco('nao-pedida', true, { ligados: false })).toBe('nenhum');
    expect(textos.ajustesDoApp.avisosQuandoHouverData).toBe('O app pede para mandar avisos quando você criar uma viagem com data.');

    // Viagem sem data não conta; com data conta; apagada deixa de contar.
    const semData = await viagemComLista(null);
    expect(await temViagemComData(semData.ctx)).toBe(false);
    const comData = await viagemComLista();
    expect(await temViagemComData(comData.ctx)).toBe(true);
    await apagarViagem(comData.ctx, comData.tripId);
    expect(await temViagemComData(comData.ctx)).toBe(false);
  });
});
