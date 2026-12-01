// A marca do aprendizado na linha do item (feature 1.9; P17, P40 D5): ícone e texto ("faltou na última
// viagem", "sobrou da última vez, de 10 para 8") e o botão "Desfazer". Fica embaixo da linha, como a marca
// "preciso comprar" da 1.4. Nunca só cor (DESIGN.md 3.3); sem mascote (DESIGN.md 8). O botão tem 44 de
// alvo; com letra grande desce de linha em vez de cortar.
import { StyleSheet, View } from 'react-native';

import { BotaoMarca, Texto } from '../componentes';
import { Icone } from '../icones/Icone';
import type { ItemGravado } from '../lista/conversao';
import { t, textos } from '../textos';
import { tokens, useTema } from '../tema';
import { marcaDoItem } from './mudancas';

type Props = {
  item: ItemGravado;
  aoDesfazer?: (() => void) | undefined;
};

export function MarcaDoAprendizado({ item, aoDesfazer }: Props) {
  const { cores, fator } = useTema();
  const marca = marcaDoItem(item);
  if (marca === null) return null;
  const id = `item-${item.catalogKey ?? item.id}-aprendizado`;
  return (
    <View style={[estilos.marca, { backgroundColor: cores.superficie }]} testID={id}>
      <Icone nome={item.aprendizado?.tipo === 'faltou' ? 'entrou' : 'info'} cor="textoSuave" tamanho={tokens.icone.estado} />
      <Texto uso="estado" cor="textoSuave" style={[estilos.texto, { minWidth: 120 * fator }]}>
        {marca}
      </Texto>
      {aoDesfazer ? (
        <BotaoMarca
          texto={textos.acoes.desfazer}
          ligado={false}
          falado={t('aprendizado.desfazerAria', { texto: `${item.nome}, ${marca}` })}
          aoTocar={aoDesfazer}
          testID={`${id}-desfazer`}
          style={estilos.botao}
        />
      ) : null}
    </View>
  );
}

const estilos = StyleSheet.create({
  marca: { flexDirection: 'row', flexWrap: 'wrap', alignItems: 'center', gap: 8, paddingHorizontal: 16, paddingBottom: 8 },
  texto: { flexGrow: 1, flexShrink: 1, flexBasis: 0 },
  botao: { marginLeft: 'auto' },
});
