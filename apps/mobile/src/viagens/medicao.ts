// Medição usada pelas telas da viagem até a 1.11 integrar o provedor (`useMedicao()`, decisão P20):
// a porta da B6 (`criarMedicao`) sobre o armazenamento no banco cifrado da B4
// (`criarArmazenamentoNoBanco`), o mesmo par que a 1.11 vai pôr no provedor. Quando o provedor
// existir, as telas trocam esta função por `useMedicao()` e este arquivo sai (combinado no rebase).
import type { ContextoDeAcesso } from '../dados/acesso/contexto';
import { criarArmazenamentoNoBanco } from '../dados/armazenamentoDeEventos';
import { criarMedicao, type Medicao } from '../medicao';

export function medicaoNoBanco(ctx: ContextoDeAcesso): Medicao {
  return criarMedicao({ armazenamento: criarArmazenamentoNoBanco(ctx), agora: () => new Date(), gerarId: ctx.gerarId });
}
