// Quais ações a barra do alto da lista mostra (decisão P37, sobre a P33): sempre no máximo DUAS.
// Enquanto a lista se monta (planning, packing): "Adicionar item" e "Editar respostas". Depois da
// saída (traveling, returning): "Adicionar item" e "Faltou algo"; "Editar respostas" some, porque as
// respostas da viagem já não mudam depois da saída. Função pura: a tela só desenha o que ela devolve.
export type AcaoDaBarra = 'adicionar' | 'editar' | 'faltou';

export function acoesDaBarra(status: string | null): readonly AcaoDaBarra[] {
  switch (status) {
    case 'traveling':
    case 'returning':
      return ['adicionar', 'faltou'];
    case 'closed':
      return ['adicionar'];
    default:
      return ['adicionar', 'editar'];
  }
}
