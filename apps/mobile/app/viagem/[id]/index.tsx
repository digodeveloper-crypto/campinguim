import { useLocalSearchParams, useRouter } from 'expo-router';
import { Fragment, useState } from 'react';
import { StyleSheet, View } from 'react-native';

import { FaixaDoQueMudou } from '../../../src/aprendizado/FaixaDoQueMudou';
import { useAprendizadoNaLista, useEmCasaDisponivel } from '../../../src/aprendizado/ganchos';
import { Botao, CabecalhoEtapa, Categoria, Discreto, Divisoria, FaixaTarefa, Folha, marcaDaEtapa, Mensagem, MensagemErro, Rodape, Rota, Tela, Texto, Vazio } from '../../../src/componentes';
import { jaSaiu } from '../../../src/estadia/disponibilidade';
import { AcoesDaLista } from '../../../src/lista/AcoesDaLista';
import { BarraDaLista, MudancaDaResposta } from '../../../src/lista/BarraDaLista';
import { useAvisoDaEdicao } from '../../../src/lista/edicao/ganchos';
import { SecaoRemovidos } from '../../../src/lista/edicao/SecaoRemovidos';
import { useListaDaViagem } from '../../../src/lista/ganchos';
import { LinhaDoItem } from '../../../src/lista/LinhaDoItem';
import { contarPorFiltro, secoesNoFiltro, type Filtro } from '../../../src/lista/marcacao/filtros';
import { PainelDaMarcacao } from '../../../src/lista/marcacao/PainelDaMarcacao';
import { itensDasSecoes, progressoDaLista } from '../../../src/lista/marcacao/progresso';
import { BotaoVouSair, SaidaConfirmada } from '../../../src/lista/saida/BotaoVouSair';
import { textos } from '../../../src/textos';
import { subtituloDaViagem } from '../../../src/viagens/descricao';

// A lista da viagem (protótipo Rumo, tela 4; parada 2, Carregar; PRD E1-02, E1-03; feature 1.2).
// Na primeira abertura a lista é gerada das respostas e gravada no aparelho, sem pedir conta (E1-01);
// a viagem passa a `packing` (P6). Mudar uma resposta ("Editar respostas", na barra do alto) recalcula e o
// rodapé anuncia "N entraram, M saíram".
// Pontos de extensão (cartão 1.2, item 10): a linha do item (`LinhaDoItem`: marcação da 1.4, abrir
// item da 1.3) e a barra do alto (`BarraDaLista`: progresso e filtros da 1.4, "Adicionar item" e "Editar
// respostas" em `AcoesDaLista`, 1.3); o "Vou sair" da 1.5 (`BotaoVouSair`) é a única ação principal do
// rodapé (uma por etapa, P33): abre o aviso de saída ou, sem pendência, confirma direto. Sem alertas
// do camping na etapa 1 (a tela 3 do protótipo é da 3.3).
// As tarefas de véspera (P10) vêm depois das categorias: são seis, e no alto empurravam a lista
// inteira para fora da primeira tela.
// Editar a lista (1.3): "Adicionar item" na barra do alto, o item que abre a própria tela e, no fim, a seção
// "Removidos" com "Restaurar".
// "Faltou algo" (1.7) é o ponto de entrada da estadia e só aparece depois da saída (P37: a barra tem sempre duas ações).
// Aprendizado (1.9): na primeira abertura da lista nova, a faixa "O que mudou pela última viagem" no alto,
// com "Desfazer" por item; a marca fica na linha do item. Em `returning`, com a volta concluída, a ação
// principal do rodapé passa a "Em casa" (P33).
// "Salvar como modelo" (1.10, P44 D1): ação discreta no fim da lista, fora do rodapé e da barra.
// "Voltar" leva ao Início (também quando o app abriu direto nesta viagem; decisão P1).
// Um mascote nesta tela: o da parada atual na rota.
export default function TelaDaLista() {
  const router = useRouter();
  const { id } = useLocalSearchParams<{ id: string }>();
  const { leitura, mudanca, recarregar, reler, marcar, marcacao } = useListaDaViagem(id);
  const [filtro, setFiltro] = useState<Filtro>('todos');
  const [avisoDaEdicao] = useAvisoDaEdicao(id);
  const voltar = () => (router.canGoBack() ? router.back() : router.replace('/inicio'));
  const dadosProntos = leitura.estado === 'pronto' ? leitura.dados : null;
  const emCasa = useEmCasaDisponivel(dadosProntos?.viagem ?? null);
  const aprendizado = useAprendizadoNaLista(id, dadosProntos ? itensDasSecoes(dadosProntos.secoes) : null, reler);

  if (leitura.estado === 'carregando') {
    return (
      <Tela testID="viagem-carregando">
        <Texto cor="textoSuave" style={estilos.bloco}>
          {textos.lista.carregando}
        </Texto>
      </Tela>
    );
  }
  if (leitura.estado === 'erro' || !leitura.dados) {
    const naoExiste = leitura.estado === 'pronto';
    return (
      <Tela testID="viagem-erro">
        <CabecalhoEtapa marca={marcaDaEtapa({ parada: 'carregar' })} titulo={textos.app.nome} aoVoltar={voltar} />
        <View style={estilos.bloco}>
          {naoExiste ? (
            <MensagemErro mensagem={textos.viagem.naoEncontrada} acao={textos.acoes.verViagens} aoAgir={() => router.replace('/inicio')} />
          ) : (
            <MensagemErro mensagem={textos.estadosGerais.erro} acao={textos.acoes.tentarDeNovo} aoAgir={recarregar} testID="viagem-erro-mensagem" />
          )}
        </View>
      </Tela>
    );
  }

  const dados = leitura.dados;
  const { viagem, secoes, removidos, tarefas } = dados;
  const itens = itensDasSecoes(secoes);
  const secoesVisiveis = secoesNoFiltro(secoes, filtro);
  // Depois da saída a viagem está no camping (P41): a rota e a marca do cabeçalho deixam de dizer "Carregar".
  // Com a volta concluída (`emCasa`), a parada é a da Volta (P45).
  const parada = emCasa ? 'volta' : jaSaiu(viagem.status) ? 'camping' : 'carregar';
  return (
    <Tela
      testID="viagem"
      // O rodapé é só da ação principal da etapa ("Vou sair", 1.5, P33) e das mensagens ("N entraram, M saíram";
      // "Item adicionado."; "Saída confirmada."); "Editar respostas" e "Adicionar item" ficam na barra do alto (1.3).
      rodape={
        <Rodape
          acoes={
            // Uma ação principal por etapa (P33): "Vou sair" em `packing` (1.5); depois da saída, "Checklist da volta" (1.8; P16, P30);
            // com a volta concluída, "Em casa" (1.9); fechada, nenhuma.
            viagem.status === 'closed' ? null : emCasa ? (
              <Botao texto={textos.emCasa.emCasa} aoTocar={() => router.push(`/viagem/${viagem.id}/em-casa`)} testID="abrir-em-casa" />
            ) : viagem.status === 'traveling' || viagem.status === 'returning' ? (
              <Botao texto={textos.volta.titulo} aoTocar={() => router.push(`/viagem/${viagem.id}/volta`)} testID="abrir-volta" />
            ) : (
              <BotaoVouSair dados={dados} aoConfirmar={recarregar} />
            )
          }
          discreto={
            <>
              <MudancaDaResposta mudanca={mudanca} />
              <Mensagem texto={avisoDaEdicao} testID="lista-aviso" />
              <SaidaConfirmada status={viagem.status} />
              <Mensagem texto={aprendizado.mensagem} testID="aprendizado-mensagem" />
            </>
          }
        />
      }
    >
      <Rota atual={parada} />
      <CabecalhoEtapa marca={marcaDaEtapa({ parada })} titulo={viagem.name ?? textos.viagem.nomeSemData} subtitulo={subtituloDaViagem(viagem)} aoVoltar={voltar} />
      <BarraDaLista dados={dados}>
        <PainelDaMarcacao progresso={progressoDaLista(itens, tarefas)} contagens={contarPorFiltro(itens)} filtro={filtro} aoFiltrar={setFiltro} status={viagem.status} voltaConcluida={emCasa} />
        <AcoesDaLista
          status={viagem.status}
          aoAdicionar={() => router.push(`/viagem/${viagem.id}/adicionar`)}
          aoEditarRespostas={() => router.push(`/viagem/${viagem.id}/editar`)}
          aoFaltouAlgo={() => router.push(`/viagem/${viagem.id}/estadia`)}
          voltaConcluida={emCasa}
          aoAbrirVolta={() => router.push(`/viagem/${viagem.id}/volta`)}
        />
      </BarraDaLista>

      {aprendizado.resumo && aprendizado.resumo.length > 0 ? <FaixaDoQueMudou itens={aprendizado.resumo} aoDesfazer={(item) => void aprendizado.aoDesfazer(item)} /> : null}

      <View style={estilos.bloco} testID="lista-categorias">
        {secoes.length === 0 ? <Vazio texto={textos.lista.vazia} testID="lista-vazia" /> : null}
        {secoes.length > 0 && secoesVisiveis.length === 0 ? <Vazio texto={textos.lista.filtroVazio} testID="filtro-vazio" /> : null}
        {secoesVisiveis.map((secao) => (
          // Com um filtro ligado as categorias abrem (protótipo Rumo, tela 4): a chave refaz a categoria.
          <Categoria key={`${secao.categoria}-${filtro}`} nome={secao.nome} feitos={secao.noCarro} total={secao.total} testID={`categoria-${secao.categoria}`}>
            <Folha>
              {secao.itens.map((item, i) => (
                <Fragment key={item.id}>
                  {i > 0 ? <Divisoria /> : null}
                  <LinhaDoItem
                    item={item}
                    aoMudar={(novo) => marcacao.mudarEstado(item.id, novo)}
                    aoAbrir={() => router.push(`/viagem/${viagem.id}/item/${item.id}`)}
                    aoDesfazer={() => void aprendizado.aoDesfazer(item)}
                  />
                </Fragment>
              ))}
            </Folha>
          </Categoria>
        ))}
      </View>

      {tarefas.length > 0 ? (
        <View style={estilos.bloco} testID="lista-tarefas">
          <Texto uso="rotulo" cor="textoSuave" titulo style={estilos.rotulo}>
            {textos.lista.tarefasDaVespera}
          </Texto>
          <View style={estilos.tarefas}>
            {tarefas.map((tarefa) => (
              <FaixaTarefa key={tarefa.key} tarefa={tarefa.texto} feito={tarefa.feito} aoMudar={(feito) => void marcar(tarefa.key, feito)} testID={`tarefa-${tarefa.key}`} />
            ))}
          </View>
        </View>
      ) : null}

      <SecaoRemovidos tripId={viagem.id} itens={removidos} aoRestaurar={reler} />

      <View style={estilos.modelo}>
        <Discreto texto={textos.novaViagem.salvarComoModelo} aoTocar={() => router.push(`/modelos?salvar=${viagem.id}`)} testID="salvar-como-modelo" />
      </View>
    </Tela>
  );
}

const estilos = StyleSheet.create({
  bloco: { marginTop: 16 },
  rotulo: { marginBottom: 8 },
  tarefas: { gap: 8 },
  modelo: { marginTop: 16, alignItems: 'flex-start' },
});
