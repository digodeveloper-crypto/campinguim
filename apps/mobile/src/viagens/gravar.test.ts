import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

import { describe, expect, it, vi } from 'vitest';

import { lerLoteDeEventos } from '../dados/acesso/local';
import { contarPorFaixa, listarFamilias, listarPessoas, listarViagens, obterViagem } from '../dados/acesso/viagens';
import { novoBancoDeTeste } from '../dados/__testes__/bancoDeTeste';
import { criarMedicaoDoApp } from '../medicao';
import { RESPOSTAS_PADRAO, type RespostasDaViagem } from './formulario';
import { gravarNovaViagem } from './gravar';

// Gravação contra o SQLite do Node, como `acesso.test.ts` (B4). Viagem de referência da SPEC §9.
const REFERENCIA: RespostasDaViagem = { ...RESPOSTAS_PADRAO, tipo: 'tent_car', noites: 2, criancas: 2, pets: 1, clima: 'cold' };

describe('gravar a viagem nova (1.1)', () => {
  it('a viagem de referência vira 1 trip, 1 trip_family organizadora e 4 trip_person, sem conta', async () => {
    const { ctx, sqlite } = await novoBancoDeTeste();
    const r = await gravarNovaViagem(ctx, REFERENCIA, { aoCriarViagemComData: () => undefined });
    expect(r.ok).toBe(true);
    if (!r.ok) return;
    const { tripId, familyId, personIds } = r.viagem;

    expect(await obterViagem(ctx, tripId)).toMatchObject({
      name: 'Viagem sem data',
      kind: 'tent_car',
      nights: 2,
      start_date: null,
      end_date: null,
      climate: 'cold',
      rain: 0,
      is_group: 0,
      status: 'planning', // P6: a 1.1 só cria em `planning`
      source_trip_id: null,
      destination_name: null,
      owner_profile_id: null, // E1-14: sem conta, só no aparelho
      updated_by: null,
    });
    expect(await listarFamilias(ctx, tripId)).toMatchObject([{ id: familyId, name: 'Minha família', pets: 1, is_organizer: 1 }]);
    expect(personIds).toHaveLength(4);
    expect(await contarPorFaixa(ctx, tripId)).toEqual({ adult: 2, teen: 0, child: 2, toddler: 0 });
    for (const p of await listarPessoas(ctx, tripId)) expect(p).toMatchObject({ family_id: familyId, trip_id: tripId, label: null, updated_by: null });
    const contar = (tabela: string) => (sqlite.prepare(`select count(*) as n from ${tabela}`).get() as { n: number }).n;
    expect([contar('trip'), contar('trip_family'), contar('trip_person'), contar('trip_member')]).toEqual([1, 1, 4, 0]);
  });

  it('com data e destino: datas gravadas e a 1.6 é chamada uma vez, com o id da viagem', async () => {
    const { ctx } = await novoBancoDeTeste();
    const aoCriarViagemComData = vi.fn();
    const r = await gravarNovaViagem(ctx, { ...REFERENCIA, dataDeIda: '18/12/2026', destino: ' Cunha ' }, { aoCriarViagemComData });
    if (!r.ok) throw new Error('não gravou');
    expect(await obterViagem(ctx, r.viagem.tripId)).toMatchObject({ name: 'Cunha, dez/2026', start_date: '2026-12-18', end_date: '2026-12-20', destination_name: 'Cunha' });
    expect(aoCriarViagemComData).toHaveBeenCalledTimes(1);
    expect(aoCriarViagemComData).toHaveBeenCalledWith(r.viagem.tripId);
  });

  it('sem data: a 1.6 não é chamada (nenhum pedido de permissão antes de haver viagem com data, RET-03)', async () => {
    const { ctx } = await novoBancoDeTeste();
    const aoCriarViagemComData = vi.fn();
    const r = await gravarNovaViagem(ctx, { ...REFERENCIA, destino: 'Cunha' }, { aoCriarViagemComData });
    if (!r.ok) throw new Error('não gravou');
    expect(await obterViagem(ctx, r.viagem.tripId)).toMatchObject({ name: 'Cunha', start_date: null, end_date: null, destination_name: 'Cunha' });
    expect(aoCriarViagemComData).not.toHaveBeenCalled();
  });

  it('resposta inválida não grava nada', async () => {
    const { ctx } = await novoBancoDeTeste();
    const r = await gravarNovaViagem(ctx, RESPOSTAS_PADRAO);
    expect(r).toEqual({ ok: false, erros: { tipo: expect.any(String), noites: expect.any(String) } });
    expect(await listarViagens(ctx)).toEqual([]);
  });

  it('registra trip_created uma única vez por viagem criada, pela medição do app (P24)', async () => {
    const { ctx } = await novoBancoDeTeste();
    const medicao = await criarMedicaoDoApp(ctx);
    await gravarNovaViagem(ctx, { ...REFERENCIA, dataDeIda: '18/12/2026' }, { medicao, aoCriarViagemComData: () => undefined });
    const eventos = await lerLoteDeEventos(ctx, 10);
    expect(eventos).toHaveLength(1);
    expect(eventos[0]).toMatchObject({ name: 'trip_created' });
    expect(JSON.parse(eventos[0]?.props ?? '{}')).toEqual({ kind: 'tent_car', nights: 2, people: 4, has_dates: true, has_destination: false, from_previous: false });

    // Segunda viagem: mais um evento, não dois; e resposta inválida não registra nada.
    await gravarNovaViagem(ctx, REFERENCIA, { medicao });
    await gravarNovaViagem(ctx, RESPOSTAS_PADRAO, { medicao });
    expect((await lerLoteDeEventos(ctx, 10)).map((e) => e.name)).toEqual(['trip_created', 'trip_created']);
  });

  it('a tela de nova viagem usa useMedicao() e registra por uma chamada só; o provisório da 1.1 saiu (P24)', () => {
    const app = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', '..', 'app', 'viagem', 'nova.tsx');
    const fonte = fs.readFileSync(app, 'utf8');
    expect(fonte).toContain('useMedicao()');
    expect(fonte).not.toMatch(/medicaoNoBanco|viagens\/medicao/);
    expect(fonte.match(/gravarNovaViagem\(/g)).toHaveLength(1);
    expect(fs.existsSync(path.resolve(path.dirname(fileURLToPath(import.meta.url)), 'medicao.ts'))).toBe(false);
  });

  it('a medição que falha não impede a gravação', async () => {
    const { ctx } = await novoBancoDeTeste();
    const medicao = { registrar: vi.fn(async () => ({ ok: false as const, motivo: 'armazenamento' as const })), faixaDe: () => '0-50', contarPendentes: async () => 0 };
    const r = await gravarNovaViagem(ctx, REFERENCIA, { medicao });
    expect(r.ok).toBe(true);
    expect(medicao.registrar).toHaveBeenCalledWith('trip_created', expect.objectContaining({ kind: 'tent_car' }));
  });
});
