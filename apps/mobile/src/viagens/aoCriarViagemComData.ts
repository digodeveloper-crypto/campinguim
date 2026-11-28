// Ponto de entrada da feature 1.6 (lembretes locais e pedido de permissão; RET-03, RET-04, E1-08).
// A 1.1 chama esta função depois de gravar uma viagem COM data: nenhum pedido de permissão acontece
// antes de a pessoa ter uma viagem com data. Aqui os lembretes da viagem são agendados no aparelho;
// a tela que explica o motivo antes do pedido do sistema (SPEC §10) é aberta pela nova viagem, quando
// `precisaExplicarPermissao` diz que sim (`app/viagem/[id]/permissao.tsx`).
// Sem o motor (`lembretes` ausente: testes da 1.1), não faz nada. Nunca impede a gravação.
import { reagendarLembretesDaViagem, semFalhar, type DependenciasDoMotor } from '../lembretes/motor';

export async function aoCriarViagemComData(tripId: string, lembretes?: DependenciasDoMotor): Promise<void> {
  if (!lembretes) return;
  await semFalhar(() => reagendarLembretesDaViagem(lembretes, tripId));
}
