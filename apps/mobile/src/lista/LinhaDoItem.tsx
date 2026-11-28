// Linha de um item da lista (feature 1.2; protótipo Rumo, tela 4): nome, quantidade e estado, no
// `ItemLista` da B2. Ponto de extensão das features seguintes, para não mexerem na tela inteira:
//   - 1.4 liga `aoMudar` (os dois passos de marcação: "separei" e "está no carro");
//   - 1.3 liga `aoAbrir` (a tela do item).
// Sem mascote (nunca em linha de lista, DESIGN.md 8). A etiqueta "depende do camping" não aparece
// na etapa 1 (decisão P9).
import { ItemLista, type EstadoItem } from '../componentes';
import type { ItemGravado } from './conversao';
import { estadoNaTela, quantidadeDoItem } from './modelo';

type Props = {
  item: ItemGravado;
  aoMudar?: ((novo: EstadoItem) => void) | undefined;
  aoAbrir?: (() => void) | undefined;
};

export function LinhaDoItem({ item, aoMudar, aoAbrir }: Props) {
  return (
    <ItemLista
      nome={item.nome}
      quantidade={quantidadeDoItem(item)}
      estado={estadoNaTela(item)}
      {...(aoMudar ? { aoMudar } : {})}
      {...(aoAbrir ? { aoAbrir } : {})}
      testID={`item-${item.catalogKey ?? item.id}`}
    />
  );
}
