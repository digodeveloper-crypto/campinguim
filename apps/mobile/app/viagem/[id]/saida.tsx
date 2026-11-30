import { useLocalSearchParams, useRouter } from 'expo-router';
import { Fragment, useRef, useState } from 'react';
import { StyleSheet, View } from 'react-native';

import { Botao, CabecalhoEtapa, Categoria, Divisoria, FaixaTarefa, Folha, marcaDaEtapa, MensagemErro, Regua, Rodape, Rota, Tela, Texto, Vazio } from '../../../src/componentes';
import { useAvisoDeSaida } from '../../../src/lista/saida/ganchos';
import { LinhaDaSaida } from '../../../src/lista/saida/LinhaDaSaida';
import { montarAviso, type AvisoDeSaida } from '../../../src/lista/saida/regra';
import type { SecaoDaSaida } from '../../../src/lista/saida/secoes';
import { t, textos } from '../../../src/textos';

// O aviso de saída (protótipo Rumo, tela 6; parada 1, Carregar; PRD E1-06; feature 1.5). Aberto pelo
// "Vou sair" da lista quando há pendência: o que está separado e fora do carro, o que não foi separado
// (as duas listas por categoria, como a lista principal) e as tarefas da véspera por fazer, num grupo
// próprio (P30). Marcar "está no carro" ali tira o item da lista e atualiza o "x de y no carro".
// "Sair assim mesmo" (com item fora do carro) e "Confirmar saída" (carga fechada) fazem o mesmo: a
// viagem passa a `traveling` (P6) e a pessoa volta à tela da viagem. O mascote é o do cabeçalho: em
// alerta com item fora do carro e comemorando quando a carga fecha, também ao abrir a tela já fechada
// (D5); nunca dois ao mesmo tempo, por isso a rota vai sem o dela.
export default function TelaDoAvisoDeSaida() {
  const router = useRouter();
  const { id } = useLocalSearchParams<{ id: string }>();
  const { leitura, marcacao, fazerTarefa, confirmar, recarregar } = useAvisoDeSaida(id);
  const [falhou, setFalhou] = useState(false);
  const confirmando = useRef(false);
  const voltar = () => (router.canGoBack() ? router.back() : router.replace(`/viagem/${id ?? ''}`));

  if (leitura.estado === 'carregando') {
    return (
      <Tela testID="saida-carregando">
        <Texto cor="textoSuave" style={estilos.bloco}>
          {textos.lista.carregando}
        </Texto>
      </Tela>
    );
  }
  if (leitura.estado === 'erro' || !leitura.dados) {
    const naoExiste = leitura.estado === 'pronto';
    return (
      <Tela testID="saida-erro">
        <CabecalhoEtapa marca={marcaDaEtapa({ parada: 'carregar' })} titulo={textos.avisoDeSaida.titulo} aoVoltar={voltar} />
        <View style={estilos.bloco}>
          {naoExiste ? (
            <MensagemErro mensagem={textos.viagem.naoEncontrada} acao={textos.acoes.verViagens} aoAgir={() => router.replace('/inicio')} />
          ) : (
            <MensagemErro mensagem={textos.estadosGerais.erro} acao={textos.acoes.tentarDeNovo} aoAgir={recarregar} testID="saida-erro-mensagem" />
          )}
        </View>
      </Tela>
    );
  }

  const { viagem, secoes, tarefas } = leitura.dados;
  const aviso = montarAviso(secoes, tarefas);
  const { cargaFechada, contagem } = aviso;

  const sair = () => {
    if (confirmando.current) return;
    confirmando.current = true;
    setFalhou(false);
    // O número é o que a pessoa vê agora; os toques ainda na fila de gravação já estão nele.
    void confirmar(contagem.foraDoCarro).then((resultado) => {
      confirmando.current = false;
      if (resultado && (resultado.confirmou || resultado.motivo === 'ja-saiu')) voltar();
      else setFalhou(true);
    });
  };

  return (
    <Tela
      testID="saida"
      rodape={
        <Rodape
          acoes={<Botao texto={cargaFechada ? textos.acoes.confirmarSaida : textos.acoes.sairAssimMesmo} aoTocar={sair} testID="confirmar-saida" />}
          discreto={falhou ? <MensagemErro mensagem={textos.estadosGerais.erro} acao={textos.acoes.tentarDeNovo} aoAgir={sair} testID="saida-falhou" /> : null}
        />
      }
    >
      <Rota atual="carregar" comMascote={false} />
      <CabecalhoEtapa
        marca={marcaDaEtapa({ parada: 'carregar' })}
        titulo={textos.avisoDeSaida.titulo}
        subtitulo={viagem.name ?? textos.viagem.nomeSemData}
        aoVoltar={voltar}
        mascote={cargaFechada ? 'pose-comemorando' : 'pose-alerta'}
      />

      <Progresso aviso={aviso} />

      <View style={estilos.bloco} testID="saida-separados-fora">
        <Texto uso="rotulo" cor="textoSuave" titulo style={estilos.rotulo}>
          {textos.avisoDeSaida.separadosFora}
        </Texto>
        <Grupo secoes={aviso.separadosFora} vazio={textos.avisoDeSaida.separadosForaVazio} chave="separados" aoLevar={(itemId) => marcacao.tocar(itemId, 'carro')} />
      </View>

      <View style={estilos.bloco} testID="saida-nao-separados">
        <Texto uso="rotulo" cor="textoSuave" titulo style={estilos.rotulo}>
          {textos.avisoDeSaida.naoSeparados}
        </Texto>
        <Grupo secoes={aviso.naoSeparados} vazio={textos.avisoDeSaida.naoSeparadosVazio} chave="nao-separados" aoLevar={(itemId) => marcacao.tocar(itemId, 'carro')} />
      </View>

      {aviso.tarefas.length > 0 ? (
        <View style={estilos.bloco} testID="saida-tarefas">
          <Texto uso="rotulo" cor="textoSuave" titulo style={estilos.rotulo}>
            {textos.lista.tarefasDaVespera}
          </Texto>
          <View style={estilos.tarefas}>
            {aviso.tarefas.map((tarefa) => (
              <FaixaTarefa key={tarefa.key} tarefa={tarefa.texto} feito={false} aoMudar={() => fazerTarefa(tarefa.key)} testID={`saida-tarefa-${tarefa.key}`} />
            ))}
          </View>
        </View>
      ) : null}
    </Tela>
  );
}

/** O "x de y no carro" dos itens, o que falta e a régua; anunciado a cada mudança (região `polite`). */
function Progresso({ aviso }: { aviso: AvisoDeSaida }) {
  const { contagem, cargaFechada } = aviso;
  const numero = t('lista.progressoNoCarro', { feitos: contagem.noCarro, total: contagem.total });
  // Com item separado fora do carro, a frase é a do protótipo; só com itens a separar, a da lista.
  const frase = cargaFechada
    ? t('avisoDeSaida.completo', { feitos: contagem.noCarro, total: contagem.total })
    : contagem.separadosFora > 0
      ? t('avisoDeSaida.faltam', { n: contagem.separadosFora })
      : t('lista.faltam', { n: contagem.foraDoCarro });
  return (
    <View style={estilos.bloco} accessible accessibilityLiveRegion="polite" accessibilityLabel={t('lista.progressoFalado', { progresso: numero, resto: frase })} testID="saida-progresso">
      <Texto uso="numeroProgresso" semLeitura testID="saida-progresso-total">
        {numero}
      </Texto>
      <Texto cor="textoSuave" semLeitura testID="saida-progresso-frase">
        {frase}
      </Texto>
      <Regua feitos={contagem.noCarro} total={contagem.total} />
    </View>
  );
}

/** Um dos dois blocos: as categorias com os itens, ou a frase de vazio. */
function Grupo({ secoes, vazio, chave, aoLevar }: { secoes: SecaoDaSaida[]; vazio: string; chave: string; aoLevar: (itemId: string) => void }) {
  if (secoes.length === 0) {
    return (
      <Folha>
        <Vazio texto={vazio} testID={`saida-${chave}-vazio`} />
      </Folha>
    );
  }
  return (
    <View>
      {secoes.map((secao) => (
        <Categoria key={`${secao.categoria}-${chave}`} nome={secao.nome} feitos={secao.noCarro} total={secao.total} testID={`saida-${chave}-${secao.categoria}`}>
          <Folha>
            {secao.itens.map((item, i) => (
              <Fragment key={item.id}>
                {i > 0 ? <Divisoria /> : null}
                <LinhaDaSaida item={item} aoLevarAoCarro={() => aoLevar(item.id)} />
              </Fragment>
            ))}
          </Folha>
        </Categoria>
      ))}
    </View>
  );
}

const estilos = StyleSheet.create({
  bloco: { marginTop: 16 },
  rotulo: { marginBottom: 8 },
  tarefas: { gap: 8 },
});
