// Gravar a viagem nova no aparelho (feature 1.1): confere as respostas, cria a viagem, a família
// organizadora e as pessoas numa transação (camada da B4) e registra `trip_created` (B6).
// Sem conta (E1-14): `owner_profile_id` e `updated_by` ficam nulos e a viagem fica só no aparelho.
import type { ContextoDeAcesso } from '../dados/acesso/contexto';
import { criarViagem, type ViagemCriada } from '../dados/acesso/viagens';
import type { Medicao } from '../medicao';
import { aoCriarViagemComData as aoCriarViagemComDataPadrao } from './aoCriarViagemComData';
import { propriedadesDoEvento, validar, type ErrosDoFormulario, type RespostasDaViagem } from './formulario';

export type ResultadoDaGravacao = { ok: true; viagem: ViagemCriada } | { ok: false; erros: ErrosDoFormulario };

export type OpcoesDaGravacao = {
  /** Registro de eventos; sem ele, a viagem é gravada sem medir (a medição nunca impede a gravação). */
  medicao?: Medicao | undefined;
  /** Ponto de entrada da 1.6 (lembretes e permissão), chamado só para viagem com data (RET-03). */
  aoCriarViagemComData?: (tripId: string) => Promise<void> | void;
};

/**
 * Grava a viagem. Resposta inválida volta com os erros por campo e nada é gravado.
 * Erro do banco sobe para a tela (mensagem de erro com "Tentar de novo").
 */
export async function gravarNovaViagem(ctx: ContextoDeAcesso, respostas: RespostasDaViagem, opcoes: OpcoesDaGravacao = {}): Promise<ResultadoDaGravacao> {
  const conferida = validar(respostas);
  if (!conferida.ok) return conferida;
  const criada = await criarViagem(ctx, conferida.viagem);
  // `registrar` nunca lança erro (B6): medir não atrapalha a gravação.
  await opcoes.medicao?.registrar('trip_created', propriedadesDoEvento(conferida.viagem));
  if (conferida.viagem.start_date) await (opcoes.aoCriarViagemComData ?? aoCriarViagemComDataPadrao)(criada.tripId);
  return { ok: true, viagem: criada };
}
