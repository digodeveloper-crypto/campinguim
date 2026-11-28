// "Editar respostas" (feature 1.2; PRD E1-02: "mudar uma resposta recalcula a lista e mostra quantos
// itens entraram e saíram"; decisões R2 e P5). Grava as respostas novas da viagem pela camada da B4
// e recalcula a lista. Usa as mesmas regras do formulário da 1.1 (`validar`, `nomeAutomatico`).
//
// Nome da viagem (R2): automático, editável aqui.
//   - campo em branco: volta ao nome automático das respostas novas;
//   - nome que a pessoa não tocou e que era o automático: acompanha as respostas (mudar o destino ou
//     a data muda o nome automático);
//   - nome escrito pela pessoa: fica.
import { carregarCatalogo, type Catalogo } from '@campinguim/core';

import type { ContextoDeAcesso } from '../dados/acesso/contexto';
import { adicionarPessoa, alterarFamilia, alterarViagem, listarFamilias, listarPessoas, obterViagem, removerPessoa, type Viagem } from '../dados/acesso/viagens';
import type { FaixaDeIdade } from '../dados/valores';
import type { Medicao } from '../medicao';
import { nomeAutomatico, validar, type ErrosDoFormulario, type RespostasDaViagem } from '../viagens/formulario';
import { garantirLista, recalcularEGravar, ViagemNaoEncontrada } from './gravar';
import type { MudancaDaLista } from './modelo';

/** O nome que fica gravado depois de editar (regra R2 acima). */
export function nomeDepoisDeEditar(viagem: Pick<Viagem, 'name' | 'destination_name' | 'start_date'>, digitado: string, automaticoNovo: string): string {
  const nome = digitado.trim();
  if (nome === '') return automaticoNovo;
  const atual = (viagem.name ?? '').trim();
  const eraAutomatico = atual === nomeAutomatico(viagem.destination_name, viagem.start_date);
  if (nome === atual && eraAutomatico) return automaticoNovo;
  return nome;
}

export type ResultadoDaEdicao = { ok: true; mudanca: MudancaDaLista } | { ok: false; erros: ErrosDoFormulario };

export type OpcoesDaEdicao = { medicao?: Medicao | undefined; catalogo?: Catalogo | undefined };

/** Grava as respostas e recalcula a lista. Resposta inválida volta com os erros e nada é gravado. */
export async function salvarRespostas(
  ctx: ContextoDeAcesso,
  tripId: string,
  respostas: RespostasDaViagem,
  nomeDigitado: string,
  opcoes: OpcoesDaEdicao = {},
): Promise<ResultadoDaEdicao> {
  const conferida = validar(respostas);
  if (!conferida.ok) return conferida;
  const viagem = await obterViagem(ctx, tripId);
  if (!viagem) throw new ViagemNaoEncontrada(`viagem ${tripId}`);
  const nova = conferida.viagem;

  await alterarViagem(ctx, tripId, {
    name: nomeDepoisDeEditar(viagem, nomeDigitado, nova.name),
    kind: nova.kind,
    start_date: nova.start_date ?? null,
    end_date: nova.end_date ?? null,
    nights: nova.nights,
    climate: nova.climate ?? null,
    rain: nova.rain ?? null,
    destination_name: nova.destination_name ?? null,
  });

  // A família organizadora (a única na etapa 1; viagem de grupo é a E2-06).
  const [familia] = await listarFamilias(ctx, tripId);
  if (familia) {
    await alterarFamilia(ctx, familia.id, { pets: nova.familia.pets });
    const pessoas = (await listarPessoas(ctx, tripId)).filter((p) => p.family_id === familia.id);
    const faixas: FaixaDeIdade[] = ['adult', 'teen', 'child', 'toddler'];
    for (const faixa of faixas) {
      const desejadas = nova.pessoas.filter((p) => p.age_band === faixa).length;
      const atuais = pessoas.filter((p) => p.age_band === faixa);
      for (let i = atuais.length; i < desejadas; i += 1) await adicionarPessoa(ctx, familia.id, { age_band: faixa, label: null });
      // Sai a pessoa mais nova da faixa (as pessoas não têm nome na etapa 1, PRV-01).
      for (const p of atuais.slice(desejadas).reverse()) await removerPessoa(ctx, p.id);
    }
  }

  const catalogo = opcoes.catalogo ?? carregarCatalogo();
  if (viagem.status === 'planning') {
    // Lista ainda não gerada (a tela da lista não chegou a abrir): gera com as respostas novas.
    const g = await garantirLista(ctx, tripId, { medicao: opcoes.medicao, catalogo });
    return { ok: true, mudanca: { entraram: g.gerada ? g.itens : 0, sairam: 0, quantidades: 0 } };
  }
  const r = await recalcularEGravar(ctx, tripId, { medicao: opcoes.medicao, catalogo });
  return { ok: true, mudanca: { entraram: r.entraram.length, sairam: r.sairam.length, quantidades: r.quantidadesAlteradas.length } };
}
