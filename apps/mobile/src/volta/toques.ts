// Ligação dos toques do checklist da volta com a tela (feature 1.8), fora do React para rodar nos testes
// do Node. O toque responde na hora: troca o estado na memória da tela e só então grava no aparelho,
// uma gravação por vez e na ordem dos toques (SPEC §4: "o app nunca espera a rede para responder a um
// toque"). Se uma gravação falha, a tela relê o que está no aparelho. Mesma forma de `criarMarcacao` (1.4).
import type { ContextoDeAcesso } from '../dados/acesso/contexto';
import type { Medicao } from '../medicao';
import { aposConferido, aposSecar, comEstadoNovo } from './modelo';
import { concluirVolta, marcarTarefaDaVolta, tocarEmConferido, tocarEmSecar, type DadosDaVolta, type ResultadoDaConclusao } from './estado';

type Entrada = {
  ctx: ContextoDeAcesso | null;
  medicao: Medicao;
  /** Os dados que a tela mostra agora (a memória é a verdade do toque; o banco a segue). */
  dados: () => DadosDaVolta | null;
  trocar: (dados: DadosDaVolta) => void;
  /** Relê tudo do aparelho (depois de uma gravação que falhou). */
  recarregar: () => void;
  /** Depois de gravar o que muda os avisos (o sinal de "secar", a conclusão): a 1.6 reavalia (E1-10). */
  reavaliarLembretes?: () => void;
  agora?: () => number;
};

export type Volta = {
  /** Toque em "conferido" de um item (ou em "feito" de um item-tarefa). */
  conferir: (itemId: string) => void;
  /** Toque em "secar ou lavar em casa". */
  secar: (itemId: string) => void;
  /** "Feito" numa tarefa de desmontagem. */
  tarefa: (key: string, feito: boolean) => void;
  /** Conclui a volta e espera as gravações dos toques anteriores. */
  concluir: () => Promise<ResultadoDaConclusao | null>;
};

export function criarVolta({ ctx, medicao, dados, trocar, recarregar, reavaliarLembretes, agora }: Entrada): Volta {
  let fila: Promise<unknown> = Promise.resolve();
  const depois = () => {
    try {
      reavaliarLembretes?.();
    } catch {
      // O que vem depois da gravação (lembretes) nunca para a fila dos toques.
    }
  };
  const gravar = <T>(trabalho: (ctx: ContextoDeAcesso) => Promise<T>, aoGravar?: (r: T) => void): Promise<T | null> => {
    if (!ctx) return Promise.resolve(null);
    const vez = fila.then(() => trabalho(ctx));
    fila = vez.then(
      (r) => {
        aoGravar?.(r);
      },
      (erro: unknown) => {
        console.error(`[campinguim:volta] erro ao gravar: ${erro instanceof Error ? erro.message : String(erro)}`);
        recarregar();
      },
    );
    return vez.catch(() => null);
  };

  return {
    conferir(itemId) {
      const atual = dados();
      const item = atual?.itens.find((i) => i.id === itemId);
      if (!atual || !item) return;
      trocar({ ...atual, itens: comEstadoNovo(atual.itens, itemId, aposConferido(item.estado.returnState)) });
      void gravar((c) => tocarEmConferido(c, itemId, agora), (r) => r.mudouOSinalDeSecar && depois());
    },
    secar(itemId) {
      const atual = dados();
      const item = atual?.itens.find((i) => i.id === itemId);
      if (!atual || !item) return;
      trocar({ ...atual, itens: comEstadoNovo(atual.itens, itemId, aposSecar(item.estado.returnState)) });
      void gravar((c) => tocarEmSecar(c, itemId, agora), (r) => r.mudouOSinalDeSecar && depois());
    },
    tarefa(key, feito) {
      const atual = dados();
      if (!atual) return;
      const feitas = new Set(atual.feitas);
      if (feito) feitas.add(key);
      else feitas.delete(key);
      trocar({ ...atual, feitas });
      void gravar((c) => marcarTarefaDaVolta(c, atual.viagem.id, key, feito));
    },
    async concluir() {
      const atual = dados();
      if (!atual) return null;
      trocar({ ...atual, concluida: true });
      const r = await gravar((c) => concluirVolta(c, atual.viagem.id, medicao), depois);
      // Espera o que ainda estava na fila: o evento conta os itens como ficaram gravados.
      return r;
    },
  };
}
