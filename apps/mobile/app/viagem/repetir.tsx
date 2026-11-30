import { useLocalSearchParams, useRouter } from 'expo-router';
import { StyleSheet, View } from 'react-native';

import { Botao, CabecalhoEtapa, marcaDaEtapa, MensagemErro, Rodape, Rota, Tela, Texto } from '../../src/componentes';
import { useViagemRepetida } from '../../src/repetir/ganchos';
import { ResumoDoQueMudou } from '../../src/repetir/ResumoDoQueMudou';
import { t, textos } from '../../src/textos';
import { subtituloDaViagem } from '../../src/viagens/descricao';

// Viagem nova a partir da anterior (feature 1.10; PRD E1-12; SPEC §7: "'Repetir a última' e modelos salvos.
// Mostra o que mudou por aprendizado"). A viagem já foi criada pelo toque no Início; aqui a pessoa vê de onde
// ela veio e o que mudou pela última viagem, e segue para a lista ("Ver a lista"). Datas, nome e o resto se
// editam depois pela "Editar respostas" (1.2). Tela sem protótipo (P3), com as peças da B2.
// Um mascote nesta tela: o da parada atual na rota.
export default function ViagemRepetida() {
  const router = useRouter();
  const { id } = useLocalSearchParams<{ id: string }>();
  const { leitura, reler } = useViagemRepetida(id);
  const voltar = () => (router.canGoBack() ? router.back() : router.replace('/inicio'));
  const marca = marcaDaEtapa({ parada: 'carregar' });

  if (leitura.estado === 'carregando') {
    return (
      <Tela testID="repetir-carregando">
        <Texto cor="textoSuave" style={estilos.bloco}>
          {textos.novaViagem.carregando}
        </Texto>
      </Tela>
    );
  }
  if (leitura.estado === 'erro' || !leitura.dados) {
    return (
      <Tela testID="repetir-erro">
        <CabecalhoEtapa marca={marca} titulo={textos.app.nome} aoVoltar={voltar} />
        <View style={estilos.bloco}>
          {leitura.estado === 'pronto' ? (
            <MensagemErro mensagem={textos.viagem.naoEncontrada} acao={textos.acoes.verViagens} aoAgir={() => router.replace('/inicio')} />
          ) : (
            <MensagemErro mensagem={textos.estadosGerais.erro} acao={textos.acoes.tentarDeNovo} aoAgir={reler} />
          )}
        </View>
      </Tela>
    );
  }

  const { viagem, anterior, mudanca } = leitura.dados;
  return (
    <Tela
      testID="repetir"
      rodape={<Rodape acoes={<Botao texto={textos.acoes.verLista} aoTocar={() => router.replace(`/viagem/${viagem.id}`)} testID="repetir-ver-lista" />} />}
    >
      <Rota atual="carregar" />
      <CabecalhoEtapa marca={marca} titulo={viagem.name ?? textos.viagem.nomeSemData} subtitulo={subtituloDaViagem(viagem)} aoVoltar={voltar} />
      {anterior ? (
        <Texto cor="textoSuave" style={estilos.origem} testID="repetir-origem">
          {t('novaViagem.aPartirDe', { nome: anterior.name ?? textos.viagem.nomeSemData })}
        </Texto>
      ) : null}
      <ResumoDoQueMudou mudanca={mudanca} />
    </Tela>
  );
}

const estilos = StyleSheet.create({
  bloco: { marginTop: 16 },
  origem: { marginTop: 8 },
});
