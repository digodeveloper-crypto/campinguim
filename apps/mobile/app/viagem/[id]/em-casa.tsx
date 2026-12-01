import { useLocalSearchParams, useRouter } from 'expo-router';
import { Fragment, useState } from 'react';
import { StyleSheet, View } from 'react-native';

import { respostaDoItem } from '../../../src/aprendizado/emCasa';
import { useEmCasa } from '../../../src/aprendizado/ganchos';
import { Botao, CabecalhoEtapa, Divisoria, Folha, marcaDaEtapa, Mensagem, MensagemErro, Opcao, Rodape, Rota, Tela, Texto, Vazio } from '../../../src/componentes';
import { Icone } from '../../../src/icones/Icone';
import { quantidadeDoItem } from '../../../src/lista/modelo';
import { t, textos } from '../../../src/textos';

// Em casa (protótipo Rumo, tela 9, passo 1; parada 5, Em casa; PRD E1-11; feature 1.9). Os consumíveis da
// lista, todos num passo (P17), cada um com "sobrou" e "faltou" (excludentes; tocar de novo desmarca); o
// que a pessoa marcou "faltou" na estadia já vem respondido (P40 D3). Cada toque grava na hora: sair e
// voltar guarda o que foi respondido. "Pular" e "Próxima" encerram o passo; os passos 2 e 3 (pergunta do
// camping e sugestão) são da etapa 3, então encerrar fecha o registro da viagem (`closed`, P6, P40 D4).
// Abre pela Lista ("Em casa" no rodapé, P33) depois do checklist da volta concluído. Tudo no aparelho,
// sem rede. Um mascote nesta tela: o da rota.
export default function TelaEmCasa() {
  const router = useRouter();
  const { id } = useLocalSearchParams<{ id: string }>();
  const { leitura, erro, anuncio, recarregar, tocar, concluir } = useEmCasa(id);
  const [concluindo, setConcluindo] = useState(false);
  const aViagem = () => router.replace(`/viagem/${id}`);
  const voltar = () => (router.canGoBack() ? router.back() : aViagem());

  if (leitura.estado === 'carregando') {
    return (
      <Tela testID="em-casa-carregando">
        <Texto cor="textoSuave" style={estilos.bloco}>
          {textos.emCasa.carregando}
        </Texto>
      </Tela>
    );
  }
  if (leitura.estado === 'erro' || !leitura.dados) {
    const naoExiste = leitura.estado === 'pronto';
    return (
      <Tela testID="em-casa-erro">
        <CabecalhoEtapa marca={marcaDaEtapa({ parada: 'casa' })} titulo={textos.emCasa.titulo} aoVoltar={voltar} />
        <View style={estilos.bloco}>
          {naoExiste ? (
            <MensagemErro mensagem={textos.viagem.naoEncontrada} acao={textos.acoes.verViagens} aoAgir={() => router.replace('/inicio')} />
          ) : (
            <MensagemErro mensagem={textos.estadosGerais.erro} acao={textos.acoes.tentarDeNovo} aoAgir={recarregar} testID="em-casa-erro-mensagem" />
          )}
        </View>
      </Tela>
    );
  }

  const { itens, situacao } = leitura.dados;
  const encerrar = () => {
    setConcluindo(true);
    void concluir().finally(() => setConcluindo(false));
  };

  const rodape =
    situacao === 'fechada' ? (
      <Rodape acoes={<Botao tipo="secundario" texto={textos.acoes.verViagens} aoTocar={() => router.replace('/inicio')} testID="em-casa-ver-viagens" />} />
    ) : situacao === 'aberta' ? (
      <Rodape
        acoes={
          <>
            <Botao tipo="secundario" texto={textos.acoes.pular} desativado={concluindo} aoTocar={encerrar} testID="em-casa-pular" />
            <Botao texto={textos.acoes.proxima} desativado={concluindo} aoTocar={encerrar} testID="em-casa-proxima" />
          </>
        }
        discreto={<Mensagem texto={erro ?? anuncio} testID="em-casa-mensagem" />}
      />
    ) : (
      <Rodape acoes={<Botao tipo="secundario" texto={textos.volta.voltarAViagem} aoTocar={aViagem} testID="em-casa-voltar-a-viagem" />} />
    );

  return (
    <Tela testID="em-casa" rodape={rodape}>
      <Rota atual="casa" />
      <CabecalhoEtapa marca={marcaDaEtapa({ parada: 'casa' })} titulo={textos.emCasa.titulo} subtitulo={textos.emCasa.intro} aoVoltar={voltar} />

      {situacao === 'antesDaVolta' ? <Vazio texto={textos.emCasa.antesDaVolta} testID="em-casa-antes-da-volta" /> : null}

      {situacao === 'fechada' ? (
        <View style={estilos.bloco} testID="em-casa-fim">
          <Folha>
            <View style={estilos.linhaFim} accessible accessibilityLiveRegion="polite">
              <Icone nome="casa" />
              <Texto uso="linhaNome" style={estilos.encolhe}>
                {textos.emCasa.fim}
              </Texto>
            </View>
          </Folha>
        </View>
      ) : null}

      {situacao === 'aberta' ? (
        <View style={estilos.bloco} testID="em-casa-sobrou-e-faltou">
          <Texto uso="subtitulo" titulo>
            {textos.emCasa.sobrouEFaltou}
          </Texto>
          {itens.length === 0 ? (
            <Vazio texto={textos.emCasa.vazio} testID="em-casa-vazio" />
          ) : (
            <Folha style={estilos.folha}>
              {itens.map((item, i) => {
                const resposta = respostaDoItem(item);
                const quantidade = quantidadeDoItem(item);
                const chave = item.catalogKey ?? item.id;
                return (
                  <Fragment key={item.id}>
                    {i > 0 ? <Divisoria /> : null}
                    <View style={estilos.item} testID={`em-casa-item-${chave}`}>
                      <Texto uso="linhaNome" titulo>
                        {item.nome}
                      </Texto>
                      {quantidade ? (
                        <Texto uso="secundario" cor="textoSuave">
                          {t('emCasa.levado', { q: quantidade })}
                        </Texto>
                      ) : null}
                      {/* Uma escolhida (radio), como `Opcoes` da B2, com o nome do item antes da quantidade (protótipo). */}
                      <View accessibilityRole="radiogroup" accessibilityLabel={item.nome} style={estilos.opcoes}>
                        <Opcao texto={textos.estados.sobrou} escolhida={resposta === 'sobrou'} aoTocar={() => void tocar(item, 'sobrou')} testID={`em-casa-${chave}-sobrou`} />
                        <Opcao texto={textos.estados.faltou} escolhida={resposta === 'faltou'} aoTocar={() => void tocar(item, 'faltou')} testID={`em-casa-${chave}-faltou`} />
                      </View>
                    </View>
                  </Fragment>
                );
              })}
            </Folha>
          )}
        </View>
      ) : null}
    </Tela>
  );
}

const estilos = StyleSheet.create({
  bloco: { marginTop: 16 },
  folha: { marginTop: 8 },
  encolhe: { flexShrink: 1 },
  item: { paddingHorizontal: 12, paddingVertical: 12, gap: 2 },
  opcoes: { flexDirection: 'row', flexWrap: 'wrap', gap: 8, marginTop: 6 },
  linhaFim: { flexDirection: 'row', alignItems: 'center', gap: 10, paddingVertical: 12, paddingHorizontal: 12, minHeight: 44 },
});
