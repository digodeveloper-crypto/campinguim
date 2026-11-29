// Agrupa pedidos seguidos de reavaliação dos lembretes (feature 1.6, ligada à marcação da 1.4).
// Marcar 68 itens em sequência não pode virar 68 passadas pelo sistema de avisos: enquanto uma passada
// roda, os pedidos que chegam viram uma passada só, feita logo depois (que lê o número já atualizado).

/** Devolve a função que pede uma passada. Erro numa passada não impede as próximas. */
export function agruparPassadas(executar: () => Promise<unknown>): () => Promise<void> {
  let rodando: Promise<void> | null = null;
  let deNovo = false;
  const rodar = async (): Promise<void> => {
    do {
      deNovo = false;
      try {
        await executar();
      } catch {
        // Quem executa já registra (`semFalhar`); aqui só não deixa a fila parar.
      }
    } while (deNovo);
    rodando = null;
  };
  return () => {
    if (rodando) {
      deNovo = true;
      return rodando;
    }
    rodando = rodar();
    return rodando;
  };
}
