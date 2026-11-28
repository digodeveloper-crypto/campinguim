import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

import { ehUsuarioAtivo, type EventoQualquer } from '@campinguim/core/eventos';
import { describe, expect, it } from 'vitest';

import { lerEstado } from '../dados/acesso/local';
import { novoBancoDeTeste } from '../dados/__testes__/bancoDeTeste';
import { criarArmazenamentoDoApp } from './armazenamentoDoApp';
import { contarEventosPorNome } from './diagnostico';
import {
  CANAL_NA_ETAPA_1,
  CHAVE_DA_PRIMEIRA_ABERTURA,
  criarMedicaoAdiada,
  criarMedicaoDoApp,
  MEDICAO_VAZIA,
  registrarAberturaDoApp,
  type ArmazenamentoDeEventos,
} from './index';
import { criarMedicao } from './registrador';

// A medição do app (feature 1.11): o registrador da B6 sobre o banco local da B4 (SQLite do Node),
// com `install_id`, abertura, origem da instalação, "em breve" e o funil da etapa 1 (RET-10).

const INSTANTE = new Date('2026-11-27T12:00:00.000Z');
const DEPOIS = '2026-12-01T00:00:00.000Z';

type LinhaDeEvento = {
  id: string;
  name: string;
  props: string;
  at: string;
  install_id: string | null;
  profile_id: string | null;
};

async function montar() {
  const { ctx, sqlite } = await novoBancoDeTeste();
  const recusados: { nome: string; erros: readonly string[] }[] = [];
  const medicao = await criarMedicaoDoApp(ctx, {
    agora: () => INSTANTE,
    aoRecusar: (nome, erros) => recusados.push({ nome, erros }),
  });
  const linhas = () =>
    sqlite.prepare('select id, name, props, at, install_id, profile_id from evento_local order by at, rowid').all() as LinhaDeEvento[];
  return { ctx, sqlite, medicao, recusados, linhas };
}

describe('instância da medição do app', () => {
  it('registra um evento válido e ele aparece em evento_local com id, nome, hora e install_id do aparelho', async () => {
    const { ctx, medicao, linhas } = await montar();
    const instalacao = (await ctx.db.getOptional<{ valor: string }>("select valor from estado_local where chave = 'install_id'"))?.valor;
    expect(instalacao).toMatch(/^[0-9a-f-]{36}$/);

    const r = await medicao.registrar('coming_soon_tapped', { feature: 'gear_inventory' });
    expect(r.ok).toBe(true);
    const [linha, ...resto] = linhas();
    expect(resto).toEqual([]);
    expect(linha).toMatchObject({
      name: 'coming_soon_tapped',
      props: JSON.stringify({ feature: 'gear_inventory' }),
      at: '2026-11-27T12:00:00.000Z',
      install_id: instalacao,
      profile_id: null,
    });
    expect(linha?.id).toBe(r.ok ? r.id : '');
  });

  it('o install_id é o mesmo em todos os eventos do aparelho', async () => {
    const { medicao, linhas } = await montar();
    await medicao.registrar('app_opened', { origin: 'icon' });
    await medicao.registrar('coming_soon_tapped', { feature: 'menu_planner' });
    const ids = new Set(linhas().map((l) => l.install_id));
    expect(ids.size).toBe(1);
    expect([...ids][0]).not.toBeNull();
  });

  it('evento inválido nunca chega ao armazenamento e não derruba o app (registrar não lança)', async () => {
    const { medicao, linhas, recusados } = await montar();
    const ruins: [string, unknown][] = [
      ['app_opened', { origin: 'icon', email: 'carla.silva@example.com' }],
      ['app_opened', { origin: 'janela' }],
      ['coming_soon_tapped', { feature: 'Inventário de equipamento' }],
      ['evento_que_nao_existe', {}],
      ['install_attributed', { channel: 'amigos-da-carla' }],
    ];
    for (const [nome, props] of ruins) {
      const r = await medicao.registrar(nome as never, props as never);
      expect(r.ok, nome).toBe(false);
      expect(JSON.stringify(r)).not.toContain('carla');
    }
    expect(linhas()).toEqual([]);
    expect(await medicao.contarPendentes()).toBe(0);
    expect(recusados).toHaveLength(ruins.length);
    expect(JSON.stringify(recusados)).not.toContain('carla');
  });

  it('armazenamento que falha: registrar devolve o motivo, sem lançar', async () => {
    const quebrado: ArmazenamentoDeEventos = {
      guardar: () => Promise.reject(new Error('disco cheio')),
      listarPendentes: () => Promise.reject(new Error('disco cheio')),
      marcarEnviados: () => Promise.reject(new Error('disco cheio')),
      contarPendentes: () => Promise.reject(new Error('disco cheio')),
    };
    const medicao = criarMedicao({ armazenamento: quebrado, agora: () => INSTANTE, gerarId: () => 'evento-00000001' });
    await expect(medicao.registrar('app_opened', { origin: 'icon' })).resolves.toEqual({ ok: false, motivo: 'armazenamento' });
    await expect(medicao.contarPendentes()).resolves.toBe(0);
  });
});

describe('medição adiada (o banco ainda abre)', () => {
  it('o evento registrado antes do banco abrir é guardado quando ele abre', async () => {
    const { ctx, linhas } = await montar();
    const { medicao, ligar } = criarMedicaoAdiada();
    const cedo = medicao.registrar('coming_soon_tapped', { feature: 'gear_inventory' });
    const real = await criarMedicaoDoApp(ctx, { agora: () => INSTANTE });
    ligar(real);
    expect(await cedo).toMatchObject({ ok: true });
    expect(linhas().map((l) => l.name)).toEqual(['coming_soon_tapped']);
    expect(await medicao.contarPendentes()).toBe(1);
  });

  it('banco que não abre: registrar devolve falha e nada lança', async () => {
    const { medicao, ligar } = criarMedicaoAdiada();
    const cedo = medicao.registrar('app_opened', { origin: 'icon' });
    ligar(null);
    await expect(cedo).resolves.toEqual({ ok: false, motivo: 'armazenamento' });
    await expect(medicao.contarPendentes()).resolves.toBe(0);
  });

  it('fora do provedor, useMedicao devolve a medição vazia, que não guarda e não lança', async () => {
    await expect(MEDICAO_VAZIA.registrar('app_opened', { origin: 'icon' })).resolves.toEqual({ ok: false, motivo: 'armazenamento' });
    expect(MEDICAO_VAZIA.faixaDe(42000)).toBe('150-500');
  });
});

describe('abertura do app e origem da instalação (RET-10, DAT-04)', () => {
  it('app_opened a cada abertura, com a origem', async () => {
    const { ctx, medicao, linhas } = await montar();
    await registrarAberturaDoApp({ medicao, ctx, origem: 'icon' });
    await registrarAberturaDoApp({ medicao, ctx, origem: 'notification' });
    await registrarAberturaDoApp({ medicao, ctx, origem: 'icon' });
    const aberturas = linhas().filter((l) => l.name === 'app_opened');
    expect(aberturas.map((l) => JSON.parse(l.props))).toEqual([{ origin: 'icon' }, { origin: 'notification' }, { origin: 'icon' }]);
  });

  it('install_attributed só na primeira abertura, com channel unknown e sem invite_token_hash', async () => {
    const { ctx, medicao, linhas } = await montar();
    expect(await lerEstado(ctx, CHAVE_DA_PRIMEIRA_ABERTURA)).toBeNull();
    await registrarAberturaDoApp({ medicao, ctx, origem: 'icon' });
    await registrarAberturaDoApp({ medicao, ctx, origem: 'icon' });
    await registrarAberturaDoApp({ medicao, ctx, origem: 'notification' });
    const atribuicoes = linhas().filter((l) => l.name === 'install_attributed');
    expect(atribuicoes).toHaveLength(1);
    expect(JSON.parse(atribuicoes[0]?.props ?? '{}')).toEqual({ channel: CANAL_NA_ETAPA_1 });
    expect(CANAL_NA_ETAPA_1).toBe('unknown');
    expect(await lerEstado(ctx, CHAVE_DA_PRIMEIRA_ABERTURA)).not.toBeNull();
    // A atribuição vem antes da primeira abertura.
    expect(linhas().map((l) => l.name)).toEqual(['install_attributed', 'app_opened', 'app_opened', 'app_opened']);
  });

  it('se o registro da atribuição falha, a marca não é gravada e a próxima abertura tenta de novo', async () => {
    const { ctx } = await montar();
    const falha = {
      registrar: () => Promise.resolve({ ok: false, motivo: 'armazenamento' } as const),
      faixaDe: () => '',
      contarPendentes: () => Promise.resolve(0),
    };
    await registrarAberturaDoApp({ medicao: falha, ctx, origem: 'icon' });
    expect(await lerEstado(ctx, CHAVE_DA_PRIMEIRA_ABERTURA)).toBeNull();
    const real = await criarMedicaoDoApp(ctx, { agora: () => INSTANTE });
    await registrarAberturaDoApp({ medicao: real, ctx, origem: 'icon' });
    expect(await lerEstado(ctx, CHAVE_DA_PRIMEIRA_ABERTURA)).not.toBeNull();
    expect(await contarEventosPorNome(ctx)).toEqual({ install_attributed: 1, app_opened: 1 });
  });

  it('banco quebrado na abertura: não lança', async () => {
    const { ctx, medicao } = await montar();
    const ctxQuebrado = { ...ctx, db: { ...ctx.db, getOptional: () => Promise.reject(new Error('sem banco')) } } as typeof ctx;
    await expect(registrarAberturaDoApp({ medicao, ctx: ctxQuebrado, origem: 'icon' })).resolves.toBeUndefined();
  });
});

describe('"em breve" (DAT-05)', () => {
  it('cada toque é contado, para inventário e cardápio', async () => {
    const { ctx, medicao, linhas } = await montar();
    await medicao.registrar('coming_soon_tapped', { feature: 'gear_inventory' });
    await medicao.registrar('coming_soon_tapped', { feature: 'menu_planner' });
    await medicao.registrar('coming_soon_tapped', { feature: 'menu_planner' });
    expect(linhas().map((l) => (JSON.parse(l.props) as { feature: string }).feature)).toEqual(['gear_inventory', 'menu_planner', 'menu_planner']);
    expect(await contarEventosPorNome(ctx)).toEqual({ coming_soon_tapped: 3 });
  });

  it('função fora da lista fechada é recusada', async () => {
    const { medicao, linhas } = await montar();
    const r = await medicao.registrar('coming_soon_tapped', { feature: 'gps' } as never);
    expect(r.ok).toBe(false);
    expect(linhas()).toEqual([]);
  });

  it('a seção entra na parte de baixo do Início da 1.1 (P1), sem raiz nem tela própria', () => {
    const app = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', '..', 'app');
    expect(fs.readFileSync(path.join(app, 'inicio.tsx'), 'utf8')).toMatch(/<SecaoEmBreve\s*\/>/);
    expect(fs.existsSync(path.join(app, 'em-breve.tsx'))).toBe(false);
  });
});

describe('funil completo da etapa 1 (RET-10)', () => {
  it('abriu, criou viagem, marcou "está no carro", fez a volta e criou a segunda viagem: tudo registrado, e o usuário é ativo', async () => {
    const { ctx, medicao } = await montar();
    await registrarAberturaDoApp({ medicao, ctx, origem: 'icon' });
    await medicao.registrar('trip_created', { kind: 'tent_car', nights: 2, people: 2, has_dates: true, has_destination: true, from_previous: false });
    await medicao.registrar('list_generated', { items_added: 40, items_removed: 0 });
    await medicao.registrar('item_state_changed', { catalog_key: 'lanterna', to_state: 'in_car' });
    await medicao.registrar('departure_checked', { left_behind_count: 0 });
    await medicao.registrar('return_checklist_done', { unchecked_count: 0 });
    await medicao.registrar('trip_created', { kind: 'tent_car', nights: 3, people: 2, has_dates: false, has_destination: true, from_previous: true });

    const eventos: EventoQualquer[] = await criarArmazenamentoDoApp(ctx, 'instalacao').listarPendentes(100);
    const passosDoFunil = [
      eventos.some((e) => e.nome === 'install_attributed'),
      eventos.some((e) => e.nome === 'app_opened'),
      eventos.some((e) => e.nome === 'trip_created' && !e.propriedades.from_previous),
      eventos.some((e) => e.nome === 'item_state_changed' && e.propriedades.to_state === 'in_car'),
      eventos.some((e) => e.nome === 'return_checklist_done'),
      eventos.some((e) => e.nome === 'trip_created' && e.propriedades.from_previous),
    ];
    expect(passosDoFunil).toEqual([true, true, true, true, true, true]);
    // Cada evento guardado tem data (DAT-01).
    for (const e of eventos) expect(e.ocorridoEm).toBe('2026-11-27T12:00:00.000Z');
    expect(ehUsuarioAtivo(eventos, DEPOIS)).toBe(true);
    // Sem nenhum evento de atividade, o aparelho não é ativo.
    expect(ehUsuarioAtivo(eventos.filter((e) => e.nome === 'app_opened'), DEPOIS)).toBe(false);
  });

  it('item escrito à mão entra no funil por is_custom, sem o nome digitado (P20)', async () => {
    const { ctx, medicao, linhas } = await montar();
    expect(await medicao.registrar('item_state_changed', { is_custom: true, to_state: 'in_car' })).toMatchObject({ ok: true });
    expect(await medicao.registrar('missing_marked', { is_custom: true })).toMatchObject({ ok: true });
    const comNome = await medicao.registrar('item_state_changed', { is_custom: true, to_state: 'in_car', name: 'Rede da Carla' } as never);
    expect(comNome.ok).toBe(false);
    const eventos = await criarArmazenamentoDoApp(ctx, 'instalacao').listarPendentes(100);
    expect(ehUsuarioAtivo(eventos, DEPOIS)).toBe(true);
    expect(JSON.stringify(linhas())).not.toContain('Carla');
  });
});

describe('fila no aparelho (nada sai dele na etapa 1)', () => {
  it('guarda os eventos sem internet, sem teto, e o envio fica para a 2.2', async () => {
    const { ctx, medicao } = await montar();
    for (let i = 0; i < 300; i++) await medicao.registrar('coming_soon_tapped', { feature: 'gear_inventory' });
    expect(await medicao.contarPendentes()).toBe(300);
    expect((await criarArmazenamentoDoApp(ctx, 'instalacao').listarPendentes(1000)).length).toBe(300);
  });

  it('nenhum arquivo de medição ou da seção "em breve" fala com a rede', () => {
    const raiz = path.dirname(fileURLToPath(import.meta.url));
    const pastas = [raiz, path.join(raiz, '..', 'emBreve')];
    const proibidos = /\bfetch\s*\(|XMLHttpRequest|WebSocket|sendBeacon|\bhttps?:\/\//;
    for (const pasta of pastas) {
      for (const arquivo of fs.readdirSync(pasta).filter((a) => /\.(ts|tsx)$/.test(a) && !a.endsWith('.test.ts'))) {
        expect(fs.readFileSync(path.join(pasta, arquivo), 'utf8'), arquivo).not.toMatch(proibidos);
      }
    }
  });
});

describe('privacidade: nenhum evento do app carrega dado pessoal', () => {
  it('tudo o que o app grava é identificador, número, verdadeiro/falso ou valor de lista fechada', async () => {
    const { ctx, medicao, linhas } = await montar();
    await registrarAberturaDoApp({ medicao, ctx, origem: 'icon' });
    await medicao.registrar('coming_soon_tapped', { feature: 'menu_planner' });
    await medicao.registrar('trip_created', { kind: 'backpack', nights: 1, people: 1, has_dates: false, has_destination: false, from_previous: false });
    await medicao.registrar('item_state_changed', { is_custom: true, to_state: 'set_aside' });
    await medicao.registrar('expense_added', { catalog_key: 'carne', amount_band: medicao.faixaDe(42000), split_rule: 'shares' });

    // Tentativas de pôr dado pessoal: todas recusadas, nada vai para o banco.
    const tentativas: [string, unknown][] = [
      ['trip_created', { kind: 'tent_car', nights: 2, people: 2, has_dates: true, has_destination: true, from_previous: false, destination_name: 'Cunha' }],
      ['expense_added', { catalog_key: 'carne', amount_band: '420,00', split_rule: 'shares' }],
      ['expense_added', { catalog_key: 'carne', amount_band: 'R$ 420', split_rule: 'shares' }],
      ['suggestion_sent', { options_count: 1, has_text: true, text: 'mais sombra' }],
      ['destination_set', { camping_id: 'Recanto das Águas', had_data: false }],
      ['need_buy_marked', { catalog_key: 'Lanterna de mão' }],
      ['need_buy_marked', { is_custom: true, name: 'Lanterna da Carla' }],
      ['install_attributed', { channel: 'unknown', email: 'carla@example.com' }],
    ];
    for (const [nome, props] of tentativas) expect((await medicao.registrar(nome as never, props as never)).ok, nome).toBe(false);

    const todas = linhas();
    expect(todas.map((l) => l.name)).toEqual(['install_attributed', 'app_opened', 'coming_soon_tapped', 'trip_created', 'item_state_changed', 'expense_added']);
    for (const l of todas) {
      for (const [chave, valor] of Object.entries(JSON.parse(l.props) as Record<string, unknown>)) {
        expect(['string', 'number', 'boolean'], `${l.name}.${chave}`).toContain(typeof valor);
        if (typeof valor === 'string') expect(valor, `${l.name}.${chave}`).toMatch(/^[a-z0-9_-]+$/);
      }
      expect(l.profile_id).toBeNull();
    }
    const tudo = JSON.stringify(todas);
    expect(tudo).not.toMatch(/@|Carla|Cunha|Recanto|420|R\$/);
    // O valor em dinheiro entrou só como faixa.
    expect((JSON.parse(todas[5]?.props ?? '{}') as { amount_band: string }).amount_band).toBe('150-500');
  });
});
