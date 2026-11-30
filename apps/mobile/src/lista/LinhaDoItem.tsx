// Linha de um item da lista (feature 1.2; protótipo Rumo, tela 4): nome, quantidade e estado, no
// `ItemLista` da B2. Ponto de extensão das features seguintes, para não mexerem na tela inteira:
//   - 1.4 liga `aoMudar` (os dois passos de marcação: "separei" e "está no carro") e mostra a marca
//     "preciso comprar" (ícone e texto) abaixo da linha;
//   - 1.3 liga `aoAbrir` (a tela do item);
//   - 1.9 mostra a marca do aprendizado ("faltou na última viagem", "sobrou da última vez") com
//     "Desfazer" (`aoDesfazer`) abaixo da linha.
// Sem mascote (nunca em linha de lista, DESIGN.md 8). A etiqueta "depende do camping" não aparece
// na etapa 1 (decisão P9).
import { StyleSheet, View } from 'react-native';

import { MarcaDoAprendizado } from '../aprendizado/MarcaDoAprendizado';
import { ItemLista, LinhaEstado, type EstadoItem } from '../componentes';
import { useTema } from '../tema';
import type { ItemGravado } from './conversao';
import { estadoNaTela, quantidadeDoItem } from './modelo';

type Props = {
  item: ItemGravado;
  aoMudar?: ((novo: EstadoItem) => void) | undefined;
  aoAbrir?: (() => void) | undefined;
  aoDesfazer?: (() => void) | undefined;
};

export function LinhaDoItem({ item, aoMudar, aoAbrir, aoDesfazer }: Props) {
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
  if (!item.estado.needBuy && !item.estado.missing && !item.aprendizado) return linha;
  // "Preciso comprar" e "faltou" (1.7) são marcas à parte (PRD §10): ícone e texto na própria linha, nunca só cor.
  return (
    <View>
      {linha}
      {item.estado.needBuy ? (
        <View style={[estilos.compra, { backgroundColor: cores.superficie }]} testID={`item-${item.catalogKey ?? item.id}-comprar`}>
          <LinhaEstado estado="comprar" />
        </View>
      ) : null}
      {item.estado.missing ? (
        <View style={[estilos.compra, { backgroundColor: cores.superficie }]} testID={`item-${item.catalogKey ?? item.id}-faltou`}>
          <LinhaEstado estado="faltou" />
        </View>
      ) : null}
      <MarcaDoAprendizado item={item} aoDesfazer={aoDesfazer} />
    </View>
  );
}

const estilos = StyleSheet.create({
  compra: { paddingHorizontal: 16, paddingBottom: 8 },
});
