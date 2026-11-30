import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

import { carregarCatalogo } from '@campinguim/core';
import { describe, expect, it } from 'vitest';

import { listarItens, obterItem } from '../dados/acesso/itens';
import { alterarViagem } from '../dados/acesso/viagens';
import { lerLoteDeEventos } from '../dados/acesso/local';
import { novoBancoDeTeste } from '../dados/__testes__/bancoDeTeste';
import { garantirLista } from '../lista/gravar';
import { criarMedicaoDoApp } from '../medicao';
import { textos } from '../textos';
import { RESPOSTAS_PADRAO, type RespostasDaViagem } from '../viagens/formulario';
import { gravarNovaViagem } from '../viagens/gravar';
import { diaLocal, faltouDisponivel } from './disponibilidade';
import { anotarQueFaltou, lerQueFaltou, marcarFaltou, tirarDeFaltou } from './operacoes';

// Feature 1.7 ("Faltou" durante a estadia; PRD E1-09) contra o SQLite do Node, como a 1.2 e a 1.3.
// Viagem de referência da SPEC, seção 9: barraca com carro, 2 noites, 2 adultos, 2 crianças, 1 pet, frio,
// sem chuva. Sem data de ida, a menos que o teste diga o contrário.
const catalogo = carregarCatalogo();
const REFERENCIA: RespostasDaViagem = { ...RESPOSTAS_PADRAO, tipo: 'tent_car', noites: 2, criancas: 2, pets: 1, clima: 'cold' };
const semAvisoDa16 = { aoCriarViagemComData: () => undefined };

async function comLista(respostas: RespostasDaViagem = REFERENCIA) {
  const banco = await novoBancoDeTeste();
  const r = await gravarNovaViagem(banco.ctx, respostas, semAvisoDa16);
  if (!r.ok) throw new Error('respostas inválidas');
  const v = { ...banco, tripId: r.viagem.tripId };
  await garantirLista(v.ctx, v.tripId);
  return v;
}
type Viagem = Awaited<ReturnType<typeof comLista>>;

const idDe = async (v: Viagem, chave: string) => {
  const linha = (await listarItens(v.ctx, v.tripId, { incluirRemovidos: true })).find((l) => l.catalog_key === chave);
  if (!linha) throw new Error(`item ${chave} não está na lista`);
  return linha.id;
};
const eventos = async (v: Viagem, nome: string) => (await lerLoteDeEventos(v.ctx, 200)).filter((e) => e.name === nome).map((e) => JSON.parse(e.props) as unknown);
const hoje = new Date(2026, 11, 5, 15, 30);

describe('quando o "faltou" está disponível (D2; P15)', () => {
  it('em viagem de saída confirmada (`traveling`) vale sempre, com ou sem data', () => {
    expect(faltouDisponivel({ status: 'traveling', start_date: null }, hoje)).toBe(true);
    expect(faltouDisponivel({ status: 'traveling', start_date: '2027-03-10' }, hoje)).toBe(true);
  });

  it('em `packing` sem data de ida vale desde já (RET-02)', () => {
    expect(faltouDisponivel({ status: 'packing', start_date: null }, hoje)).toBe(true);
  });

  it('em `packing` com data só vale a partir do dia da ida, na hora local', () => {
    expect(faltouDisponivel({ status: 'packing', start_date: '2026-12-06' }, hoje)).toBe(false);
    expect(faltouDisponivel({ status: 'packing', start_date: '2026-12-05' }, hoje)).toBe(true);
    expect(faltouDisponivel({ status: 'packing', start_date: '2026-11-20' }, hoje)).toBe(true);
    // Um minuto antes da meia-noite do dia da ida ainda é o dia da ida; um minuto antes é véspera.
    expect(faltouDisponivel({ status: 'packing', start_date: '2026-12-06' }, new Date(2026, 11, 5, 23, 59))).toBe(false);
    expect(faltouDisponivel({ status: 'packing', start_date: '2026-12-06' }, new Date(2026, 11, 6, 0, 1))).toBe(true);
  });

  it('antes da lista (`planning`), na volta (`returning`) e depois de fechar (`closed`) não vale', () => {
    for (const status of ['planning', 'returning', 'closed', null]) {
      expect(faltouDisponivel({ status, start_date: null }, hoje), String(status)).toBe(false);
    }
  });

  it('o dia local tem zero à esquerda (o formato de `start_date`)', () => {
    expect(diaLocal(new Date(2027, 0, 3, 8, 0))).toBe('2027-01-03');
  });
});

describe('marcar e desmarcar "faltou" em item da lista (E1-09)', () => {
  it('grava `missing = 1` e não mexe em `pack_state`, `qty`, `need_buy` nem no resto', async () => {
    const v = await comLista();
    const id = await idDe(v, 'lanterna');
    const antes = await obterItem(v.ctx, id);
    const r = await marcarFaltou(v.ctx, id, { agora: () => hoje });
    expect(r).toMatchObject({ ok: true, mudou: true, item: { id, nome: 'Lanterna', catalogKey: 'lanterna' } });
    const depois = await obterItem(v.ctx, id);
    expect(depois).toMatchObject({ missing: 1, pack_state: antes?.pack_state, need_buy: antes?.need_buy, qty: antes?.qty, qty_edited: 0, removed: 0, origin: 'generated' });
  });

  it('item já separado ou no carro continua com o mesmo estado ao faltar', async () => {
    const v = await comLista();
    const id = await idDe(v, 'gas');
    const { alterarItem } = await import('../dados/acesso/itens');
    await alterarItem(v.ctx, id, { pack_state: 'in_car' });
    await marcarFaltou(v.ctx, id);
    expect(await obterItem(v.ctx, id)).toMatchObject({ missing: 1, pack_state: 'in_car' });
  });

  it('desmarcar volta a `missing = 0` e marcar de novo o que já está marcado não muda nada', async () => {
    const v = await comLista();
    const id = await idDe(v, 'lanterna');
    await marcarFaltou(v.ctx, id);
    expect(await marcarFaltou(v.ctx, id)).toMatchObject({ ok: true, mudou: false });
    expect(await tirarDeFaltou(v.ctx, id)).toMatchObject({ ok: true, mudou: true });
    expect((await obterItem(v.ctx, id))?.missing).toBe(0);
    expect(await tirarDeFaltou(v.ctx, id)).toMatchObject({ ok: true, mudou: false });
  });

  it('item que não existe ou foi removido da lista não se marca (D4); a mensagem é em português', async () => {
    const v = await comLista();
    expect(await marcarFaltou(v.ctx, 'nao-existe')).toEqual({ ok: false, erro: 'Este item não está mais na lista.' });
    const id = await idDe(v, 'grelha');
    const { removerItem } = await import('../dados/acesso/itens');
    await removerItem(v.ctx, id);
    expect(await marcarFaltou(v.ctx, id)).toEqual({ ok: false, erro: 'Este item não está mais na lista.' });
    expect((await obterItem(v.ctx, id))?.missing).toBe(0);
  });

  it('com data de ida no futuro e sem saída, marcar é recusado; na data de ida, vale; tirar vale sempre', async () => {
    const v = await comLista({ ...REFERENCIA, dataDeIda: '20/12/2026' });
    const id = await idDe(v, 'lanterna');
    expect(await marcarFaltou(v.ctx, id, { agora: () => hoje })).toEqual({ ok: false, erro: textos.estadia.indisponivel });
    expect((await obterItem(v.ctx, id))?.missing).toBe(0);
    expect(await marcarFaltou(v.ctx, id, { agora: () => new Date(2026, 11, 20, 9, 0) })).toMatchObject({ ok: true, mudou: true });
    // A viagem voltou para o planejamento (ou a data mudou): o que já estava anotado sai a qualquer hora.
    expect(await tirarDeFaltou(v.ctx, id)).toMatchObject({ ok: true, mudou: true });
  });

  it('depois de "Confirmar saída" (`traveling`) vale mesmo com a data de ida no futuro', async () => {
    const v = await comLista({ ...REFERENCIA, dataDeIda: '20/12/2026' });
    await alterarViagem(v.ctx, v.tripId, { status: 'traveling' });
    expect(await marcarFaltou(v.ctx, await idDe(v, 'lanterna'), { agora: () => hoje })).toMatchObject({ ok: true });
  });
});

describe('"faltou" em item que não estava na lista (E1-09; P15)', () => {
  it('item do catálogo fora da lista vira item manual, com a chave do catálogo, já marcado', async () => {
    const v = await comLista();
    expect((await listarItens(v.ctx, v.tripId)).some((l) => l.catalog_key === 'lona_sombra')).toBe(false);
    const r = await anotarQueFaltou(v.ctx, v.tripId, { tipo: 'catalogo', chave: 'lona_sombra' });
    if (!r.ok) throw new Error(r.erro);
    expect(await obterItem(v.ctx, r.item.id)).toMatchObject({
      origin: 'manual',
      catalog_key: 'lona_sombra',
      name: catalogo.porChave.get('lona_sombra')?.name,
      missing: 1,
      removed: 0,
      pack_state: 'todo',
      qty: 1,
    });
  });

  it('nome escrito vira item manual sem chave de catálogo, na categoria escolhida, já marcado', async () => {
    const v = await comLista();
    const r = await anotarQueFaltou(v.ctx, v.tripId, { tipo: 'livre', nome: '  Pilha AA da Carla ', categoria: 'ferramentas_energia' });
    if (!r.ok) throw new Error(r.erro);
    expect(r.item).toMatchObject({ nome: 'Pilha AA da Carla', catalogKey: null, categoria: 'ferramentas_energia' });
    expect(await obterItem(v.ctx, r.item.id)).toMatchObject({ origin: 'manual', catalog_key: null, name: 'Pilha AA da Carla', category: 'ferramentas_energia', missing: 1 });
  });

  it('nome vazio ou só com espaços é recusado e nada é criado', async () => {
    const v = await comLista();
    const antes = (await listarItens(v.ctx, v.tripId, { incluirRemovidos: true })).length;
    expect(await anotarQueFaltou(v.ctx, v.tripId, { tipo: 'livre', nome: '   ', categoria: 'abrigo' })).toEqual({ ok: false, erro: 'Escreva o nome do item.' });
    expect(await anotarQueFaltou(v.ctx, v.tripId, { tipo: 'livre', nome: '', categoria: 'abrigo' })).toMatchObject({ ok: false });
    expect((await listarItens(v.ctx, v.tripId, { incluirRemovidos: true })).length).toBe(antes);
  });

  it('categoria que não existe é recusada e nada é criado', async () => {
    const v = await comLista();
    const antes = (await listarItens(v.ctx, v.tripId, { incluirRemovidos: true })).length;
    expect(await anotarQueFaltou(v.ctx, v.tripId, { tipo: 'livre', nome: 'Pilha', categoria: 'inventada' })).toMatchObject({ ok: false });
    expect((await listarItens(v.ctx, v.tripId, { incluirRemovidos: true })).length).toBe(antes);
  });

  it('item do catálogo que já está na lista só é marcado: nada se duplica', async () => {
    const v = await comLista();
    const antes = (await listarItens(v.ctx, v.tripId)).length;
    const r = await anotarQueFaltou(v.ctx, v.tripId, { tipo: 'catalogo', chave: 'lanterna' });
    expect(r).toMatchObject({ ok: true, item: { id: await idDe(v, 'lanterna') } });
    expect((await listarItens(v.ctx, v.tripId)).length).toBe(antes);
  });

  it('o recálculo da lista não apaga o item anotado (item manual, L6)', async () => {
    const v = await comLista();
    const r = await anotarQueFaltou(v.ctx, v.tripId, { tipo: 'livre', nome: 'Pilha AA', categoria: 'ferramentas_energia' });
    if (!r.ok) throw new Error(r.erro);
    const { salvarRespostas } = await import('../lista/respostas');
    const novas = await salvarRespostas(v.ctx, v.tripId, { ...REFERENCIA, noites: 4 }, '');
    expect(novas.ok).toBe(true);
    expect(await obterItem(v.ctx, r.item.id)).toMatchObject({ missing: 1, deleted_at: null });
  });

  it('fora da data de ida o item novo também é recusado, e não cria nada', async () => {
    const v = await comLista({ ...REFERENCIA, dataDeIda: '20/12/2026' });
    const antes = (await listarItens(v.ctx, v.tripId, { incluirRemovidos: true })).length;
    expect(await anotarQueFaltou(v.ctx, v.tripId, { tipo: 'livre', nome: 'Pilha', categoria: 'abrigo' }, { agora: () => hoje })).toEqual({ ok: false, erro: textos.estadia.indisponivel });
    expect((await listarItens(v.ctx, v.tripId, { incluirRemovidos: true })).length).toBe(antes);
  });
});

describe('a lista de "faltou"', () => {
  it('mostra os marcados na ordem em que foram anotados, e começa vazia', async () => {
    const v = await comLista();
    expect(await lerQueFaltou(v.ctx, v.tripId)).toEqual([]);
    const lanterna = await idDe(v, 'lanterna');
    const gas = await idDe(v, 'gas');
    await marcarFaltou(v.ctx, gas);
    const escrito = await anotarQueFaltou(v.ctx, v.tripId, { tipo: 'livre', nome: 'Pilha AA', categoria: 'ferramentas_energia' });
    await marcarFaltou(v.ctx, lanterna);
    expect((await lerQueFaltou(v.ctx, v.tripId)).map((i) => i.nome)).toEqual(['Cartucho de gás', 'Pilha AA', 'Lanterna']);
    expect(escrito.ok).toBe(true);
  });

  it('tirar de "faltou" tira da lista; item removido depois não aparece', async () => {
    const v = await comLista();
    const gas = await idDe(v, 'gas');
    const lanterna = await idDe(v, 'lanterna');
    await marcarFaltou(v.ctx, gas);
    await marcarFaltou(v.ctx, lanterna);
    await tirarDeFaltou(v.ctx, gas);
    expect((await lerQueFaltou(v.ctx, v.tripId)).map((i) => i.id)).toEqual([lanterna]);
    const { removerItem } = await import('../dados/acesso/itens');
    await removerItem(v.ctx, lanterna);
    expect(await lerQueFaltou(v.ctx, v.tripId)).toEqual([]);
  });

  it('não mistura viagens: só os da viagem pedida', async () => {
    const v = await comLista();
    const outra = await gravarNovaViagem(v.ctx, REFERENCIA, semAvisoDa16);
    if (!outra.ok) throw new Error('respostas inválidas');
    await garantirLista(v.ctx, outra.viagem.tripId);
    await marcarFaltou(v.ctx, await idDe(v, 'gas'));
    expect(await lerQueFaltou(v.ctx, outra.viagem.tripId)).toEqual([]);
  });
});

describe('medição: `missing_marked` (B6; P20, P35 D3)', () => {
  it('registra com `catalog_key` no item do catálogo e com `is_custom` no escrito à mão, nunca o nome', async () => {
    const v = await comLista();
    const medicao = await criarMedicaoDoApp(v.ctx);
    await marcarFaltou(v.ctx, await idDe(v, 'lanterna'), { medicao });
    await anotarQueFaltou(v.ctx, v.tripId, { tipo: 'catalogo', chave: 'lona_sombra' }, { medicao });
    await anotarQueFaltou(v.ctx, v.tripId, { tipo: 'livre', nome: 'Pilha da Carla', categoria: 'ferramentas_energia' }, { medicao });
    expect(await eventos(v, 'missing_marked')).toEqual([{ catalog_key: 'lanterna' }, { catalog_key: 'lona_sombra' }, { is_custom: true }]);
    expect(JSON.stringify(await lerLoteDeEventos(v.ctx, 200))).not.toContain('Carla');
  });

  it('marcar o que já está marcado, desmarcar e o que é recusado não registram evento', async () => {
    const v = await comLista();
    const medicao = await criarMedicaoDoApp(v.ctx);
    const id = await idDe(v, 'lanterna');
    await marcarFaltou(v.ctx, id, { medicao });
    await marcarFaltou(v.ctx, id, { medicao });
    await tirarDeFaltou(v.ctx, id);
    await marcarFaltou(v.ctx, 'nao-existe', { medicao });
    await anotarQueFaltou(v.ctx, v.tripId, { tipo: 'livre', nome: ' ', categoria: 'abrigo' }, { medicao });
    expect(await eventos(v, 'missing_marked')).toEqual([{ catalog_key: 'lanterna' }]);
  });

  it('sem medição (ou com ela falhando) a anotação grava do mesmo jeito', async () => {
    const v = await comLista();
    const id = await idDe(v, 'lanterna');
    expect(await marcarFaltou(v.ctx, id, { medicao: undefined })).toMatchObject({ ok: true });
    expect((await obterItem(v.ctx, id))?.missing).toBe(1);
  });

  it('o item novo também avisa "item adicionado à mão" (é verdade) e chama o que a tela ligar depois', async () => {
    const v = await comLista();
    const medicao = await criarMedicaoDoApp(v.ctx);
    let chamadas = 0;
    await anotarQueFaltou(v.ctx, v.tripId, { tipo: 'livre', nome: 'Pilha', categoria: 'ferramentas_energia' }, { medicao, depois: () => (chamadas += 1) });
    expect(await eventos(v, 'item_added_manual')).toEqual([{ is_custom: true }]);
    expect(await eventos(v, 'missing_marked')).toEqual([{ is_custom: true }]);
    expect(chamadas).toBe(1);
  });
});

describe('dois toques a partir da lista (E1-09)', () => {
  const jornada = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', '..', '..', '..', 'e2e', 'jornadas', '1.7', 'faltou.yaml');
  const trecho = () => {
    const texto = fs.readFileSync(jornada, 'utf8');
    const inicio = texto.indexOf('# [dois-toques:inicio]');
    const fim = texto.indexOf('# [dois-toques:fim]');
    expect(inicio, 'marcador de início').toBeGreaterThan(-1);
    expect(fim, 'marcador de fim').toBeGreaterThan(inicio);
    return texto.slice(inicio, fim);
  };

  it('a jornada conta no máximo dois toques da lista até o item em "faltou"', () => {
    const toques = trecho()
      .split('\n')
      .filter((linha) => /^- (tapOn|longPressOn|doubleTapOn)\b/.test(linha));
    expect(toques.length).toBeGreaterThan(0);
    expect(toques.length).toBeLessThanOrEqual(2);
  });

  it('o trecho termina conferindo a anotação "faltou" na tela do item (a prova de que o segundo toque valeu)', () => {
    expect(trecho()).toMatch(/assertVisible:[\s\S]*faltou/);
  });
});
