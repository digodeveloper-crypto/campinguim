// Ligação da marcação com a tela (feature 1.4). O toque responde na hora: troca o estado na memória da
// tela e grava no aparelho em seguida, uma gravação por vez e na ordem dos toques (marcar 68 itens em
// sequência não trava nem embaralha). Se uma gravação falha, a tela relê o que está no aparelho.
import type { EstadoItem } from '../../componentes';
import type { ContextoDeAcesso } from '../../dados/acesso/contexto';
import type { Medicao } from '../../medicao';
import type { SecaoDaLista } from '../modelo';
import { alternarPrecisoComprar, aplicarToque, estadoDoBanco, podeMarcarComprar, toqueQueLeva, type Toque } from './estados';
import { alternarCompra, tocarNoItem } from './gravar';
import { acharItem, comMarcaNova, marcaDoItem } from './secoes';

/** O que a marcação precisa dos dados da tela: as categorias com os itens. */
type ComSecoes = { secoes: SecaoDaLista[] };

type Entrada<D extends ComSecoes> = {
  ctx: ContextoDeAcesso | null;
  medicao: Medicao;
  /** Os dados que a tela mostra agora (a memória é a verdade do toque; o banco a segue). */
  dados: () => D | null;
  /** Troca os dados da tela. */
  trocar: (dados: D) => void;
  /** Relê tudo do aparelho (depois de uma gravação que falhou). */
  recarregar: () => void;
  /** Depois de gravar uma mudança de estado: a 1.6 reavalia o aviso de 3 dias (itens a separar). */
  depoisDeMudarEstado?: () => void;
};

export type Marcacao = {
  /** Um toque no quadrado "separei" ou no carro. */
  tocar: (itemId: string, toque: Toque) => void;
  /** Um toque numa das duas alternâncias da linha: `novo` é o estado que a linha pede. */
  mudarEstado: (itemId: string, novo: EstadoItem) => void;
  /** "Preciso comprar", ligado ou desligado. */
  alternarCompra: (itemId: string) => void;
};

/** A fila de gravações: cada toque espera o anterior, sem prender a tela. */
export function criarMarcacao<D extends ComSecoes>({ ctx, medicao, dados, trocar, recarregar, depoisDeMudarEstado }: Entrada<D>): Marcacao {
  let fila: Promise<void> = Promise.resolve();
  const gravar = (trabalho: (ctx: ContextoDeAcesso) => Promise<unknown>, depois?: () => void) => {
    if (!ctx) return;
    fila = fila
      .then(() => trabalho(ctx))
      .then(
        () => {
          try {
            depois?.();
          } catch {
            // O que vem depois da gravação (lembretes) nunca para a fila dos toques.
          }
        },
        (erro: unknown) => {
          console.error(`[campinguim:lista] erro ao marcar: ${erro instanceof Error ? erro.message : String(erro)}`);
          recarregar();
        },
      );
  };

  const tocar = (itemId: string, toque: Toque) => {
    const atual = dados();
    const item = atual ? acharItem(atual.secoes, itemId) : null;
    if (!atual || !item) return;
    trocar({ ...atual, secoes: comMarcaNova(atual.secoes, itemId, aplicarToque(marcaDoItem(item), toque)) });
    gravar((c) => tocarNoItem(c, itemId, toque, medicao), depoisDeMudarEstado);
  };

  return {
    tocar,
    mudarEstado(itemId, novo) {
      const atual = dados();
      const item = atual ? acharItem(atual.secoes, itemId) : null;
      if (!item) return;
      // A linha (`ItemLista`) entrega o estado que pede; só vale o que um toque da regra alcança.
      const toque = toqueQueLeva(item.estado.packState, estadoDoBanco(novo));
      if (toque) tocar(itemId, toque);
    },
    alternarCompra(itemId) {
      const atual = dados();
      const item = atual ? acharItem(atual.secoes, itemId) : null;
      if (!atual || !item || !podeMarcarComprar(marcaDoItem(item))) return;
      trocar({ ...atual, secoes: comMarcaNova(atual.secoes, itemId, alternarPrecisoComprar(marcaDoItem(item))) });
      gravar((c) => alternarCompra(c, itemId, medicao));
    },
  };
}
