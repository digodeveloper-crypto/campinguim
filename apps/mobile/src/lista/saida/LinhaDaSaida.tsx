// Linha de um item do aviso de saída (feature 1.5; protótipo Rumo, tela 6): nome, quantidade, estado e
// um só botão, "está no carro" (`Alternancia` de 44 dp com o nome falado "{nome}: está no carro").
// Sem os dois passos da lista: aqui o que falta é levar o item ao carro. Sem mascote (DESIGN.md 8).
import { StyleSheet, View } from 'react-native';

import { Alternancia, ESTADOS, Faixa, LinhaEstado, Texto } from '../../componentes';
import { t } from '../../textos';
import { tokens, useTema } from '../../tema';
import type { ItemGravado } from '../conversao';
import { estadoNaTela, quantidadeDoItem } from '../modelo';

type Props = { item: ItemGravado; aoLevarAoCarro: () => void };

export function LinhaDaSaida({ item, aoLevarAoCarro }: Props) {
  const { cores } = useTema();
  const estado = estadoNaTela(item);
  const quantidade = quantidadeDoItem(item);
  const id = item.catalogKey ?? item.id;
  return (
    <View testID={`saida-item-${id}`} style={[estilos.item, { backgroundColor: cores.superficie }]}>
      {/* Fora do carro, a separar ou separei: a faixa de 4 à esquerda (DESIGN.md 5). */}
      <Faixa cor="separei" />
      <View style={estilos.texto} accessible accessibilityLabel={t('estados.falado', { nome: item.nome, quantidade, estado: ESTADOS[estado].falado })}>
        <Texto uso="itemNome" semLeitura>
          {item.nome}
        </Texto>
        <View style={estilos.meta}>
          <Texto uso="secundario" cor="textoSuave" semLeitura>
            {quantidade}
          </Texto>
          <LinhaEstado estado={estado} />
          {item.estado.needBuy ? <LinhaEstado estado="comprar" /> : null}
        </View>
      </View>
      <Alternancia icone="carro" ligado={false} falado={t('avisoDeSaida.noCarroAria', { nome: item.nome })} aoTocar={aoLevarAoCarro} testID={`saida-carro-${id}`} />
    </View>
  );
}

const estilos = StyleSheet.create({
  item: { flexDirection: 'row', flexWrap: 'wrap', alignItems: 'center', gap: 12, paddingVertical: 4, paddingHorizontal: 12, minHeight: tokens.alvo.item },
  texto: { flexGrow: 1, flexShrink: 1, flexBasis: 0, minWidth: 120, minHeight: 52, justifyContent: 'center', gap: 2 },
  meta: { flexDirection: 'row', flexWrap: 'wrap', alignItems: 'center', columnGap: 10, rowGap: 2 },
});
