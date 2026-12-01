// A faixa de resumo no alto da lista nova (feature 1.9; PRD E1-11: "A mudança é mostrada ao usuário";
// P40 D5): só na primeira abertura, com uma linha por item que mudou pelo aprendizado e "Desfazer" em cada
// uma. Linhas no `LinhaAlerta` da B2 (ícone "entrou" para o que faltou, "informação" para o que sobrou), já
// no estado em que o botão diz "Desfazer". O item desfeito sai da faixa; a mensagem sai no rodapé da Lista.
import { StyleSheet, View } from 'react-native';

import { Divisoria, Folha, LinhaAlerta, Texto } from '../componentes';
import { Icone } from '../icones/Icone';
import type { ItemGravado } from '../lista/conversao';
import { t, textos } from '../textos';
import { tokens } from '../tema';
import { linhaDoResumo } from './mudancas';

type Props = {
  itens: readonly ItemGravado[];
  aoDesfazer: (item: ItemGravado) => void;
};

export function FaixaDoQueMudou({ itens, aoDesfazer }: Props) {
  return (
    <View style={estilos.bloco} testID="aprendizado-resumo">
      <View style={estilos.titulo}>
        <Icone nome="info" cor="textoSuave" recorte="fundo" tamanho={tokens.icone.bloco} />
        <Texto uso="rotulo" cor="textoSuave" titulo style={estilos.encolhe}>
          {textos.novaViagem.oQueMudou}
        </Texto>
      </View>
      {itens.length > 0 ? (
        <>
          <Texto cor="textoSuave" style={estilos.contagem} testID="aprendizado-resumo-contagem">
            {t('aprendizado.mudaram', { n: itens.length })}
          </Texto>
          <Folha>
            {itens.map((item, i) => (
              <View key={item.id}>
                {i > 0 ? <Divisoria /> : null}
                <LinhaAlerta
                  tipo={item.aprendizado?.tipo === 'faltou' ? 'entrou' : 'informacao'}
                  texto={linhaDoResumo(item) ?? item.nome}
                  ciente
                  aoMudarCiente={() => aoDesfazer(item)}
                  testID={`aprendizado-resumo-${item.catalogKey ?? item.id}`}
                />
              </View>
            ))}
          </Folha>
        </>
      ) : null}
    </View>
  );
}

const estilos = StyleSheet.create({
  bloco: { marginTop: 16 },
  titulo: { flexDirection: 'row', alignItems: 'center', gap: 8, marginBottom: 4 },
  encolhe: { flexShrink: 1 },
  contagem: { marginBottom: 8 },
});
