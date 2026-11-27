import type { ArmazenamentoDeEventos } from './porta';
import type { ContextoDeAcesso } from '../dados/acesso/contexto';
import { guardarEvento, obterIdDaInstalacao, type PropriedadesDoEvento } from '../dados/acesso/local';
import { criarArmazenamentoNoBanco } from '../dados/armazenamentoDeEventos';

// A porta de eventos da B6 sobre o banco local (B4), do jeito que o app usa: igual a
// `criarArmazenamentoNoBanco`, mas cada evento guardado leva o `install_id` do aparelho (o
// identificador aleatório da instalação, sem relação com a pessoa), que a tabela `evento_local`
// já tem e a métrica por aparelho precisa (SPEC, seção 12). Ler, contar e apagar são os da B4.

export function criarArmazenamentoDoApp(ctx: ContextoDeAcesso, installId: string): ArmazenamentoDeEventos {
  const base = criarArmazenamentoNoBanco(ctx);
  return {
    ...base,
    async guardar(evento) {
      await guardarEvento(ctx, {
        id: evento.id,
        at: evento.ocorridoEm,
        name: evento.nome,
        props: evento.propriedades as PropriedadesDoEvento,
        installId,
      });
    },
  };
}

/** Lê (ou cria, na primeira vez) o identificador da instalação e monta o armazenamento do app. */
export async function abrirArmazenamentoDoApp(ctx: ContextoDeAcesso): Promise<ArmazenamentoDeEventos> {
  return criarArmazenamentoDoApp(ctx, await obterIdDaInstalacao(ctx));
}
