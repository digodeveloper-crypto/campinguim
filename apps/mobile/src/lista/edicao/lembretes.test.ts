import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';

import { describe, expect, it } from 'vitest';

import { novoBancoDeTeste } from '../../dados/__testes__/bancoDeTeste';
import { reagendarLembretesDaViagem, reavaliarLembretes } from '../../lembretes/motor';
import type { AvisoAgendado, SistemaDeAvisos } from '../../lembretes/sistema';
import { RESPOSTAS_PADRAO } from '../../viagens/formulario';
import { gravarNovaViagem } from '../../viagens/gravar';
import { contarItensASeparar, garantirLista, lerItens } from '../gravar';
import { adicionarNaLista, removerDaLista, restaurarNaLista } from './operacoes';

// Feature 1.3 ligada aos lembretes da 1.6 (RET-04): adicionar, remover e restaurar item mudam quantos
// itens faltam separar, e o aviso de 3 dias passa a dizer o número certo na hora, sem esperar a passada
// do segundo plano. A tela passa `reavaliarLembretes` em `depois`; aqui a operação é que o chama.

const ANTES = new Date(2026, 11, 1, 9).getTime();

function sistemaEmMemoria() {
  const agendados = new Map<string, AvisoAgendado>();
  const sistema: SistemaDeAvisos = {
    agendar: (l) => {
      agendados.set(l.id, { id: l.id, titulo: l.titulo, corpo: l.corpo, dados: {} });
      return Promise.resolve();
    },
    cancelar: (id) => {
      agendados.delete(id);
      return Promise.resolve();
    },
    listarAgendados: () => Promise.resolve([...agendados.values()]),
    lerPermissao: () => Promise.resolve('concedida'),
    pedirPermissao: () => Promise.resolve('concedida'),
    lerAlarmeExato: () => Promise.resolve(true),
    pedirAlarmeExato: () => Promise.resolve(true),
    abrirConfiguracoes: () => Promise.resolve(),
  };
  return { sistema, corpoDe3Dias: (tripId: string) => agendados.get(`${tripId}:pack_reminder`)?.corpo };
}

async function viagemComAviso() {
  const { ctx } = await novoBancoDeTeste();
  const r = await gravarNovaViagem(ctx, { ...RESPOSTAS_PADRAO, tipo: 'tent_car', noites: 2, criancas: 2, destino: 'Cunha', dataDeIda: '18/12/2026' }, { aoCriarViagemComData: () => undefined });
  if (!r.ok) throw new Error('não gravou');
  const tripId = r.viagem.tripId;
  await garantirLista(ctx, tripId);
  const s = sistemaEmMemoria();
  const deps = { ctx, sistema: s.sistema, agora: () => ANTES };
  await reagendarLembretesDaViagem(deps, tripId);
  // Passada completa (não agrupada), para o teste esperar o fim sem relógio.
  const chamadas: Promise<unknown>[] = [];
  const reavaliar = () => void chamadas.push(reavaliarLembretes(deps, tripId));
  const esperar = () => Promise.all(chamadas);
  const total = await contarItensASeparar(ctx, tripId);
  return { ctx, tripId, s, reavaliar, esperar, total };
}
const aviso = (n: number) => `Faltam 3 dias: ${String(n)} itens para separar`;

describe('a edição da lista reavalia o aviso de 3 dias (RET-04, ligação da 1.3 com a 1.6)', () => {
  it('adicionar um item à mão sobe o número do aviso; sem o gancho, o aviso fica velho', async () => {
    const v = await viagemComAviso();
    expect(v.s.corpoDe3Dias(v.tripId)).toBe(aviso(v.total));
    await adicionarNaLista(v.ctx, v.tripId, { tipo: 'catalogo', chave: 'lona_sombra', qty: 1 });
    await v.esperar();
    expect(v.s.corpoDe3Dias(v.tripId), 'sem o gancho nada muda').toBe(aviso(v.total));

    const r = await adicionarNaLista(v.ctx, v.tripId, { tipo: 'livre', nome: 'rede de descanso', categoria: 'lazer_documentos', qty: 1 }, { depois: v.reavaliar });
    expect(r.ok).toBe(true);
    await v.esperar();
    expect(v.s.corpoDe3Dias(v.tripId)).toBe(aviso(v.total + 2));
  });

  it('remover e restaurar reavaliam, e só quando algo mudou; a recusa não chama', async () => {
    const v = await viagemComAviso();
    const [item] = await lerItens(v.ctx, v.tripId);
    if (!item) throw new Error('lista vazia');
    let chamadas = 0;
    const depois = () => {
      chamadas++;
      v.reavaliar();
    };

    await removerDaLista(v.ctx, item.id, { depois });
    await v.esperar();
    expect(v.s.corpoDe3Dias(v.tripId)).toBe(aviso(v.total - 1));
    expect(chamadas).toBe(1);

    await removerDaLista(v.ctx, item.id, { depois }); // já removido: nada mudou
    expect(chamadas).toBe(1);

    await restaurarNaLista(v.ctx, item.id, { depois });
    await v.esperar();
    expect(v.s.corpoDe3Dias(v.tripId)).toBe(aviso(v.total));
    expect(chamadas).toBe(2);

    await restaurarNaLista(v.ctx, item.id, { depois }); // já na lista: nada mudou
    await adicionarNaLista(v.ctx, v.tripId, { tipo: 'livre', nome: '', categoria: 'lazer_documentos', qty: 1 }, { depois }); // nome vazio: recusado
    expect(chamadas).toBe(2);
  });

  it('falha no gancho não desfaz a gravação', async () => {
    const v = await viagemComAviso();
    const [item] = await lerItens(v.ctx, v.tripId);
    if (!item) throw new Error('lista vazia');
    const r = await removerDaLista(v.ctx, item.id, {
      depois: () => {
        throw new Error('sem serviço');
      },
    });
    expect(r.ok).toBe(true);
    expect((await lerItens(v.ctx, v.tripId)).find((i) => i.id === item.id)?.removido).toBe(true);
  });

  it('as três telas passam o gancho às operações (a passada da tela não roda nos testes de computador)', () => {
    const raiz = resolve(__dirname, '../../..');
    const fonte = (c: string) => readFileSync(resolve(raiz, c), 'utf8');
    expect(fonte('app/viagem/[id]/adicionar.tsx')).toMatch(/adicionarNaLista\([^)]*depois: reavaliarLembretes/s);
    expect(fonte('app/viagem/[id]/item/[itemId].tsx')).toMatch(/removerDaLista\([^)]*depois: reavaliarLembretes/s);
    expect(fonte('app/viagem/[id]/item/[itemId].tsx')).toMatch(/restaurarNaLista\([^)]*depois: reavaliarLembretes/s);
    expect(fonte('src/lista/edicao/SecaoRemovidos.tsx')).toMatch(/restaurarNaLista\([^)]*depois: reavaliarLembretes/s);
  });
});
