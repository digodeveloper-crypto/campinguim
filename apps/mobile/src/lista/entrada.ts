// A viagem gravada (SPEC, seção 3: `trip`, `trip_family`, `trip_person`) vista como entrada do motor
// de regras da B3 (`EntradaDaViagem`, `docs/regras.md`, seção 2). Feature 1.2.
//
// - Pessoas: uma por linha de `trip_person`, pela faixa de idade (A, C e T saem daqui no motor).
// - Clima sem resposta vale "ameno" e chuva sem resposta vale "não" (padrões R1 da 1.1).
// - Destino: `destination_name` ou `camping_id` preenchido (E1-13).
// - Dados do camping: sempre falso na etapa 1 (não há retrato do servidor; o retrato é da 3.3). Os
//   itens que dependem do camping entram como o motor define para "sem dados" (decisão P9), e a
//   etiqueta não aparece na etapa 1.
import type { EntradaDaViagem, FaixaEtaria, FamiliaDaViagem } from '@campinguim/core';

import type { ContextoDeAcesso } from '../dados/acesso/contexto';
import { listarFamilias, listarPessoas, obterViagem, type Familia, type Pessoa, type Viagem } from '../dados/acesso/viagens';
import { FAIXAS_DE_IDADE, type Clima, type TipoDeViagem } from '../dados/valores';

export class ViagemSemTipo extends Error {
  override name = 'ViagemSemTipo';
}

const ehFaixa = (faixa: string | null): faixa is FaixaEtaria => faixa !== null && (FAIXAS_DE_IDADE as readonly string[]).includes(faixa);

/** Monta a entrada do motor a partir das linhas gravadas. */
export function entradaDaViagem(viagem: Viagem, familias: readonly Familia[], pessoas: readonly Pessoa[]): EntradaDaViagem {
  if (!viagem.kind) throw new ViagemSemTipo(`viagem ${viagem.id} sem tipo`);
  const porFamilia: FamiliaDaViagem[] = familias.map((f) => ({
    id: f.id,
    pets: f.pets ?? 0,
    pessoas: pessoas
      .filter((p) => p.family_id === f.id)
      .flatMap((p) => (ehFaixa(p.age_band) ? [{ id: p.id, faixa: p.age_band }] : [])),
  }));
  return {
    tipo: viagem.kind as TipoDeViagem,
    noites: viagem.nights ?? 0,
    clima: (viagem.climate as Clima | null) ?? 'mild',
    chuva: viagem.rain === 1,
    familias: porFamilia,
    destino: Boolean(viagem.destination_name) || Boolean(viagem.camping_id),
    dadosDoCamping: false,
  };
}

export type ViagemParaLista = { viagem: Viagem; familias: Familia[]; pessoas: Pessoa[]; entrada: EntradaDaViagem };

/** Lê a viagem com as famílias e as pessoas e monta a entrada. Nulo se a viagem não existe mais. */
export async function lerViagemParaLista(ctx: ContextoDeAcesso, tripId: string): Promise<ViagemParaLista | null> {
  const viagem = await obterViagem(ctx, tripId);
  if (!viagem) return null;
  const [familias, pessoas] = await Promise.all([listarFamilias(ctx, tripId), listarPessoas(ctx, tripId)]);
  return { viagem, familias, pessoas, entrada: entradaDaViagem(viagem, familias, pessoas) };
}
