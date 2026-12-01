// Quais ações a barra do alto da lista mostra (decisão P37, sobre a P33): sempre no máximo DUAS.
// Enquanto a lista se monta (planning, packing): "Adicionar item" e "Editar respostas". Depois da
// saída (traveling, returning): "Adicionar item" e "Faltou algo"; "Editar respostas" some, porque as
// respostas da viagem já não mudam depois da saída. Com a volta concluída (1.8), em `returning`, a estadia
// fechou: "Faltou algo" dá lugar a "Checklist da volta", para rever o que ficou para secar (P45); a ação
// principal do rodapé já é "Em casa" (1.9). Função pura: a tela só desenha o que ela devolve.
export type AcaoDaBarra = 'adicionar' | 'editar' | 'faltou' | 'volta';

export function acoesDaBarra(status: string | null, voltaConcluida = false): readonly AcaoDaBarra[] {
  switch (status) {
    case 'traveling':
      return ['adicionar', 'faltou'];
    case 'returning':
      return voltaConcluida ? ['adicionar', 'volta'] : ['adicionar', 'faltou'];
    case 'closed':
      return ['adicionar'];
    default:
      return ['adicionar', 'editar'];
  }
}
