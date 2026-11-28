// Linha de um item da lista (feature 1.2; protótipo Rumo, tela 4): nome, quantidade e estado, no
// `ItemLista` da B2. Ponto de extensão das features seguintes, para não mexerem na tela inteira:
//   - 1.4 liga `aoMudar` (os dois passos de marcação: "separei" e "está no carro") e mostra a marca
//     "preciso comprar" (ícone e texto) abaixo da linha;
//   - 1.3 liga `aoAbrir` (a tela do item).
// Sem mascote (nunca em linha de lista, DESIGN.md 8). A etiqueta "depende do camping" não aparece
// na etapa 1 (decisão P9).
import { StyleSheet, View } from 'react-native';

import { ItemLista, LinhaEstado, type EstadoItem } from '../componentes';
import { useTema } from '../tema';
import type { ItemGravado } from './conversao';
import { estadoNaTela, quantidadeDoItem } from './modelo';

type Props = {
  item: ItemGravado;
  aoMudar?: ((novo: EstadoItem) => void) | undefined;
  aoAbrir?: (() => void) | undefined;
};

export function LinhaDoItem({ item, aoMudar, aoAbrir }: Props) {
  const { cores } = useTema();
  const linha = (
    <ItemLista
      nome={item.nome}
      quantidade={quantidadeDoItem(item)}
      estado={estadoNaTela(item)}
      {...(aoMudar ? { aoMudar } : {})}
      {...(aoAbrir ? { aoAbrir } : {})}
      testID={`item-${item.catalogKey ?? item.id}`}
    />
  );
  if (!item.estado.needBuy) return linha;
  // "Preciso comprar" é uma marca à parte (PRD §10): ícone e texto na própria linha, nunca só cor.
  return (
    <View>
      {linha}
      <View style={[estilos.compra, { backgroundColor: cores.superficie }]} testID={`item-${item.catalogKey ?? item.id}-comprar`}>
        <LinhaEstado estado="comprar" />
      </View>
    </View>
  );
}

const estilos = StyleSheet.create({
  compra: { paddingHorizontal: 16, paddingBottom: 8 },
});
