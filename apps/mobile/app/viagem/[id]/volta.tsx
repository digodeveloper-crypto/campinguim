import { useLocalSearchParams, useRouter } from 'expo-router';
import { Fragment, useState } from 'react';
import { StyleSheet, View } from 'react-native';

import { Botao, CabecalhoEtapa, Categoria, Divisoria, FaixaTarefa, Folha, marcaDaEtapa, Mensagem, MensagemErro, Regua, Rodape, Rota, Tela, Texto, Vazio } from '../../../src/componentes';
import { Icone, type NomeIcone } from '../../../src/icones/Icone';
import { textos } from '../../../src/textos';
import { avisoDeNaoConferidos, progressoFalado, textoDoProgresso, textoDoQueFalta } from '../../../src/volta/falas';
import { useVoltaDaViagem } from '../../../src/volta/ganchos';
import { LinhaDaVolta } from '../../../src/volta/LinhaDaVolta';
import { contarNaoConferidos, estaConferido, progressoDaVolta, secoesDaVolta, tarefasDaVolta, tarefasDosItens } from '../../../src/volta/modelo';

// O checklist da volta (protótipo Rumo, tela 8; parada 4, Volta; PRD E1-10; feature 1.8). A lista de ida
// vira lista de conferência: a pessoa confere o que veio ("conferido"), marca o que precisa secar ou lavar
// em casa (um sinal só, P16), faz as tarefas de desmontagem e conclui a volta. O item que falta conferir
// fica destacado (faixa de 4 `separei`). Abre pela tela da viagem, depois que a saída foi confirmada
// (`traveling`, com ou sem data); ao abrir, a viagem passa a `returning` (P6). Concluir com itens sem
// conferir é permitido, com aviso (P16). Tudo no aparelho, sem rede. Um mascote nesta tela: o da rota.
export default function TelaDaVolta() {
  const router = useRouter();
  const { id } = useLocalSearchParams<{ id: string }>();
  const { leitura, recarregar, volta } = useVoltaDaViagem(id);
  const [confirmando, setConfirmando] = useState(false);
  const aViagem = () => router.replace(`/viagem/${id}`);
  const voltar = () => (router.canGoBack() ? router.back() : aViagem());

  if (leitura.estado === 'carregando') {
    return (
      <Tela testID="volta-carregando">
        <Texto cor="textoSuave" style={estilos.bloco}>
          {textos.volta.carregando}
        </Texto>
      </Tela>
    );
  }
  if (leitura.estado === 'erro' || !leitura.dados) {
    const naoExiste = leitura.estado === 'pronto';
    return (
      <Tela testID="volta-erro">
        <CabecalhoEtapa marca={marcaDaEtapa({ parada: 'volta' })} titulo={textos.app.nome} aoVoltar={voltar} />
        <View style={estilos.bloco}>
          {naoExiste ? (
            <MensagemErro mensagem={textos.viagem.naoEncontrada} acao={textos.acoes.verViagens} aoAgir={() => router.replace('/inicio')} />
          ) : (
            <MensagemErro mensagem={textos.estadosGerais.erro} acao={textos.acoes.tentarDeNovo} aoAgir={recarregar} testID="volta-erro-mensagem" />
          )}
        </View>
      </Tela>
    );
  }

  const { itens, feitas, concluida } = leitura.dados;
  const progresso = progressoDaVolta(itens);
  const naoConferidos = contarNaoConferidos(itens);
  const secoes = secoesDaVolta(itens);
  const tarefasDeItem = tarefasDosItens(itens);
  const tarefas = tarefasDaVolta(feitas);

  const concluir = () => {
    // Com itens sem conferir, o primeiro toque só mostra o aviso (P16: permitido, com aviso).
    if (naoConferidos > 0 && !confirmando) {
      setConfirmando(true);
      return;
    }
    setConfirmando(false);
    void volta.concluir();
  };

  const rodape = concluida ? (
    <Rodape
      acoes={<Botao tipo="secundario" texto={textos.volta.voltarAViagem} aoTocar={aViagem} testID="volta-voltar-a-viagem" />}
      discreto={<Mensagem texto={textos.volta.concluida} testID="volta-concluida" />}
    />
  ) : confirmando ? (
    <Rodape
      acoes={
        <>
          <Botao texto={textos.volta.concluirAssimMesmo} aoTocar={concluir} testID="volta-concluir-assim-mesmo" />
          <Botao tipo="secundario" texto={textos.volta.voltarAConferir} aoTocar={() => setConfirmando(false)} testID="volta-voltar-a-conferir" />
        </>
      }
      discreto={<Mensagem texto={avisoDeNaoConferidos(naoConferidos)} testID="volta-aviso" />}
    />
  ) : (
    <Rodape acoes={<Botao texto={textos.acoes.concluirVolta} aoTocar={concluir} testID="volta-concluir" />} />
  );

  return (
    <Tela testID="volta" rodape={rodape}>
      <Rota atual="volta" />
      <CabecalhoEtapa marca={marcaDaEtapa({ parada: 'volta' })} titulo={textos.volta.titulo} subtitulo={textos.volta.intro} aoVoltar={voltar} />

      {/* Anunciado a cada mudança (região `polite`), como `aria-live` no protótipo. */}
      <View style={estilos.progresso} accessible accessibilityLiveRegion="polite" accessibilityLabel={progressoFalado(progresso)} testID="volta-progresso">
        <View style={estilos.numero}>
          <Texto uso="numeroProgresso" semLeitura testID="volta-progresso-total">
            {textoDoProgresso(progresso)}
          </Texto>
          <Texto cor="textoSuave" semLeitura testID="volta-progresso-faltam">
            {textoDoQueFalta(progresso)}
          </Texto>
        </View>
        <Regua feitos={progresso.conferidos} total={progresso.total} volta />
      </View>

      <View style={estilos.bloco} testID="volta-desmontagem">
        <Titulo icone="barraca" texto={textos.volta.desmontagem} />
        <View style={estilos.tarefas}>
          {tarefas.desmontagem.map((tarefa) => (
            <FaixaTarefa key={tarefa.key} tarefa={tarefa.texto} feito={tarefa.feito} aoMudar={(feito) => volta.tarefa(tarefa.key, feito)} testID={`volta-tarefa-${tarefa.key}`} />
          ))}
        </View>
      </View>

      <View style={estilos.bloco} testID="volta-em-casa">
        <Titulo icone="casa" texto={textos.emCasa.emCasa} />
        <Folha>
          {tarefas.emCasa.map((tarefa, i) => (
            <Fragment key={tarefa.key}>
              {i > 0 ? <Divisoria /> : null}
              <View style={estilos.linhaEmCasa} testID={`volta-tarefa-${tarefa.key}`}>
                <Icone nome="casa" />
                <Texto style={estilos.encolhe}>{tarefa.texto}</Texto>
              </View>
            </Fragment>
          ))}
        </Folha>
      </View>

      {tarefasDeItem.length > 0 ? (
        <View style={estilos.bloco} testID="volta-tarefas">
          <Titulo icone="tarefa" texto={textos.volta.tarefas} />
          <View style={estilos.tarefas}>
            {tarefasDeItem.map((item) => (
              <FaixaTarefa
                key={item.id}
                tarefa={item.nome}
                feito={estaConferido(item.estado.returnState)}
                aoMudar={() => volta.conferir(item.id)}
                testID={`volta-item-${item.catalogKey ?? item.id}`}
              />
            ))}
          </View>
        </View>
      ) : null}

      <View style={estilos.bloco} testID="volta-conferir">
        <Titulo icone="conferido" texto={textos.volta.conferirOQueVolta} />
        {secoes.length === 0 && tarefasDeItem.length === 0 ? <Vazio texto={textos.volta.vazia} testID="volta-vazia" /> : null}
        {secoes.map((secao, i) => (
          <Categoria key={secao.categoria} nome={secao.nome} feitos={secao.conferidos} total={secao.itens.length} volta abertaNoInicio={i === 0} testID={`volta-categoria-${secao.categoria}`}>
            <Folha>
              {secao.itens.map((item, n) => (
                <Fragment key={item.id}>
                  {n > 0 ? <Divisoria /> : null}
                  <LinhaDaVolta item={item} aoConferir={() => volta.conferir(item.id)} aoSecar={() => volta.secar(item.id)} />
                </Fragment>
              ))}
            </Folha>
          </Categoria>
        ))}
      </View>
    </Tela>
  );
}

function Titulo({ icone, texto }: { icone: NomeIcone; texto: string }) {
  return (
    <View style={estilos.titulo}>
      <Icone nome={icone} />
      <Texto uso="rotulo" cor="textoSuave" titulo style={estilos.encolhe}>
        {texto}
      </Texto>
    </View>
  );
}

const estilos = StyleSheet.create({
  bloco: { marginTop: 16 },
  encolhe: { flexShrink: 1 },
  progresso: { marginTop: 16 },
  numero: { flexDirection: 'row', flexWrap: 'wrap', alignItems: 'baseline', columnGap: 12, rowGap: 2 },
  titulo: { flexDirection: 'row', alignItems: 'center', gap: 8, marginBottom: 8 },
  tarefas: { gap: 8 },
  linhaEmCasa: { flexDirection: 'row', alignItems: 'center', gap: 10, paddingVertical: 10, paddingHorizontal: 12, minHeight: 44 },
});
