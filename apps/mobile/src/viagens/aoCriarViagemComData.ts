// Ponto de entrada da feature 1.6 (lembretes locais e pedido de permissão; RET-03, RET-04, E1-08).
// A 1.1 chama esta função depois de gravar uma viagem COM data e não faz mais nada: nenhum pedido de
// permissão acontece antes de a pessoa ter uma viagem com data, e a tela que explica o motivo antes
// do pedido do sistema é da 1.6 (SPEC §10). A 1.6 preenche o corpo (tela de permissão e agendamento).
export async function aoCriarViagemComData(_tripId: string): Promise<void> {
  // Vazia de propósito até a 1.6.
}
