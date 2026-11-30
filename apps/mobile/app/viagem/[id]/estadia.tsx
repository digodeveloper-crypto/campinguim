import { useLocalSearchParams, useRouter } from 'expo-router';
import { Fragment, useState } from 'react';
import { StyleSheet, View } from 'react-native';

import { Botao, CabecalhoEtapa, Discreto, Divisoria, Folha, LinhaEstado, marcaDaEtapa, Mensagem, MensagemErro, Rota, Tela, Texto, Vazio } from '../../../src/componentes';
import { PainelDoFaltou } from '../../../src/estadia/PainelDoFaltou';
import { useEstadia } from '../../../src/estadia/ganchos';
import { Icone } from '../../../src/icones/Icone';
import { t, textos } from '../../../src/textos';

// Durante a estadia (protótipo Rumo, tela 7; parada 3, No camping; PRD E1-09; SPEC, seção 7; feature
// 1.7). Na etapa 1 tem um bloco só: "Faltou", com o botão "Faltou algo", o painel de baixo e a lista do
// que a pessoa anotou ("Nada anotado." no começo). As "regras à mão" são da etapa 3 (E3-07) e não
// aparecem, nem o título vazio (decisão P35 D7). Funciona sem internet: tudo grava no aparelho.
// Disponível a partir da data de ida ou depois de "Confirmar saída" (P35 D2). Um mascote nesta tela, o
// do cabeçalho; a rota fica com o ponto cheio.
export default function TelaDaEstadia() {
  const router = useRouter();
  const { id } = useLocalSearchParams<{ id: string }>();
  const { leitura, mensagem, recarregar, acoes } = useEstadia(id);
  const [aberto, setAberto] = useState(false);
  const voltar = () => (router.canGoBack() ? router.back() : router.replace(`/viagem/${id ?? ''}`));

  if (leitura.estado === 'carregando') {
    return (
      <Tela testID="estadia-carregando">
        <Texto cor="textoSuave" style={estilos.bloco}>
          {textos.lista.carregando}
        </Texto>
      </Tela>
    );
  }
  if (leitura.estado === 'erro' || !leitura.dados) {
    const naoExiste = leitura.estado === 'pronto';
    return (
      <Tela testID="estadia-erro">
        <CabecalhoEtapa marca={marcaDaEtapa({ parada: 'camping' })} titulo={textos.estadia.titulo} aoVoltar={voltar} />
        <View style={estilos.bloco}>
          {naoExiste ? (
            <MensagemErro mensagem={textos.viagem.naoEncontrada} acao={textos.acoes.verViagens} aoAgir={() => router.replace('/inicio')} />
          ) : (
            <MensagemErro mensagem={textos.estadosGerais.erro} acao={textos.acoes.tentarDeNovo} aoAgir={recarregar} testID="estadia-erro-mensagem" />
          )}
        </View>
      </Tela>
    );
  }

  const { viagem, itens, faltou, disponivel } = leitura.dados;
  return (
    <Tela testID="estadia">
      <Rota atual="camping" comMascote={false} />
      <CabecalhoEtapa
        marca={marcaDaEtapa({ parada: 'camping' })}
        titulo={textos.estadia.titulo}
        subtitulo={viagem.name ?? textos.viagem.nomeSemData}
        aoVoltar={voltar}
        mascote="pose-camping"
      />

      <View style={estilos.bloco} testID="estadia-faltou">
        <View style={estilos.titulo}>
          <Icone nome="faltou" />
          <Texto uso="rotulo" cor="textoSuave" titulo style={estilos.encolhe}>
            {textos.estadia.faltou}
          </Texto>
        </View>

        <Botao tipo="secundario" texto={textos.acoes.faltouAlgo} icone="faltou" desativado={!disponivel} aoTocar={() => setAberto(true)} testID="faltou-algo" />
        {disponivel ? null : (
          <Texto uso="secundario" cor="textoSuave" style={estilos.dica} testID="faltou-indisponivel">
            {textos.estadia.indisponivel}
          </Texto>
        )}
        <Mensagem texto={mensagem} testID="faltou-mensagem" />

        <View style={estilos.lista}>
          {faltou.length === 0 ? (
            <Vazio texto={textos.estadia.faltouVazio} testID="faltou-vazio" />
          ) : (
            <Folha testID="faltou-lista">
              {faltou.map((item, i) => (
                <Fragment key={item.id}>
                  {i > 0 ? <Divisoria /> : null}
                  <View style={estilos.linha} testID={`faltou-linha-${item.catalogKey ?? item.id}`}>
                    <View style={estilos.encolhe}>
                      <Texto uso="linhaNome">{item.nome}</Texto>
                      <LinhaEstado estado="faltou" />
                    </View>
                    <Discreto texto={textos.estadia.tirar} falado={t('estadia.tirarAria', { nome: item.nome })} aoTocar={() => void acoes.tirar(item.id)} testID={`faltou-tirar-${item.catalogKey ?? item.id}`} />
                  </View>
                </Fragment>
              ))}
            </Folha>
          )}
        </View>
      </View>

      <PainelDoFaltou aberto={aberto} aoFechar={() => setAberto(false)} itens={itens} aoEscolher={acoes.marcar} aoAnotarNovo={acoes.anotarNovo} />
    </Tela>
  );
}

const estilos = StyleSheet.create({
  bloco: { marginTop: 16 },
  encolhe: { flex: 1, minWidth: 0 },
  titulo: { flexDirection: 'row', alignItems: 'center', gap: 8, marginBottom: 8 },
  dica: { marginTop: 8 },
  lista: { marginTop: 16 },
  linha: { flexDirection: 'row', flexWrap: 'wrap', alignItems: 'center', justifyContent: 'space-between', columnGap: 12, rowGap: 4, paddingVertical: 8, paddingHorizontal: 12 },
});
