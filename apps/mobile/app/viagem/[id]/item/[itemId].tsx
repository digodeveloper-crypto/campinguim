import { useLocalSearchParams, useRouter } from 'expo-router';
import { StyleSheet, View } from 'react-native';

import { Alternancia, BotaoMarca, CabecalhoEtapa, Folha, LinhaEstado, marcaDaEtapa, Mensagem, MensagemErro, Rota, Tela, Texto } from '../../../../src/componentes';
import { estadoNaTela, nomeDaCategoria } from '../../../../src/lista/modelo';
import { podeMarcarComprar } from '../../../../src/lista/marcacao/estados';
import { marcaDoItem } from '../../../../src/lista/marcacao/secoes';
import { useItemDaViagem } from '../../../../src/lista/marcacao/useItem';
import { t, textos } from '../../../../src/textos';

// A tela do item (protótipo Rumo, tela 5), por enquanto só o bloco de estado (feature 1.4; PRD E1-05):
// os dois passos de marcação, os mesmos da lista, e "preciso comprar", que só se marca em item a
// separar e sai quando o item é separado (PRD §10). Nome, quantidade, nota e "remover da lista" são
// da feature 1.3, que estende esta tela.
// Um mascote nesta tela: o da parada atual na rota.
export default function TelaDoItem() {
  const router = useRouter();
  const { id, itemId } = useLocalSearchParams<{ id: string; itemId: string }>();
  const { leitura, marcacao, recarregar } = useItemDaViagem(id, itemId);
  const voltar = () => (router.canGoBack() ? router.back() : router.replace(`/viagem/${id ?? ''}`));

  if (leitura.estado === 'carregando') return <Tela testID="item-carregando">{null}</Tela>;
  if (leitura.estado === 'erro') {
    return (
      <Tela testID="item-erro">
        <MensagemErro mensagem={textos.estadosGerais.erro} acao={textos.acoes.tentarDeNovo} aoAgir={recarregar} testID="item-erro-mensagem" />
      </Tela>
    );
  }
  const item = leitura.item;
  if (!item) {
    return (
      <Tela testID="item-nao-encontrado">
        <MensagemErro mensagem={textos.item.naoEncontrado} acao={textos.acoes.voltarALista} aoAgir={voltar} />
      </Tela>
    );
  }

  const separado = !podeMarcarComprar(marcaDoItem(item));
  const compra = item.estado.needBuy;
  return (
    <Tela testID="item">
      <Rota atual="carregar" />
      <CabecalhoEtapa marca={marcaDaEtapa({ parada: 'carregar' })} titulo={item.nome} subtitulo={nomeDaCategoria(item.categoria)} aoVoltar={voltar} />

      <View style={estilos.bloco}>
        <Texto uso="rotulo" cor="textoSuave" titulo style={estilos.rotulo}>
          {textos.item.estado}
        </Texto>
        <Folha>
          {/* Os mesmos dois passos da lista (a linha do item sem a ligação que abre esta tela). */}
          <View style={estilos.estado} testID="item-estado">
            <LinhaEstado estado={estadoNaTela(item)} />
            <View style={estilos.botoes}>
              <Alternancia
                icone="separei"
                ligado={item.estado.packState !== 'todo'}
                falado={t('lista.alternarSeparei', { nome: item.nome })}
                aoTocar={() => marcacao.tocar(item.id, 'separei')}
                testID="item-estado-separei"
              />
              <Alternancia
                icone="carro"
                ligado={item.estado.packState === 'in_car'}
                falado={t('lista.alternarNoCarro', { nome: item.nome })}
                aoTocar={() => marcacao.tocar(item.id, 'carro')}
                testID="item-estado-carro"
              />
            </View>
          </View>
        </Folha>
      </View>

      <View style={estilos.bloco}>
        <BotaoMarca
          texto={textos.estados.comprar}
          icone="comprar"
          ligado={compra}
          desativado={separado}
          falado={t('item.comprarAria', { nome: item.nome })}
          aoTocar={() => marcacao.alternarCompra(item.id)}
          testID="item-comprar"
        />
        {separado ? (
          <Texto uso="secundario" cor="textoSuave" style={estilos.dica} testID="item-comprar-dica">
            {textos.item.comprarSaiAoSeparar}
          </Texto>
        ) : null}
        <Mensagem texto={compra ? textos.item.marcadoParaComprar : null} testID="item-comprar-mensagem" />
      </View>
    </Tela>
  );
}

const estilos = StyleSheet.create({
  bloco: { marginTop: 16 },
  rotulo: { marginBottom: 8 },
  dica: { marginTop: 8 },
  estado: { flexDirection: 'row', flexWrap: 'wrap', alignItems: 'center', justifyContent: 'space-between', columnGap: 12, rowGap: 8, padding: 12 },
  botoes: { flexDirection: 'row', gap: 8 },
});
