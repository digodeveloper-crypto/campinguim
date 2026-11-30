import { useLocalSearchParams, useRouter } from 'expo-router';
import { useRef, useState } from 'react';
import { StyleSheet, View } from 'react-native';

import { Alternancia, Botao, BotaoMarca, CabecalhoEtapa, CampoTexto, Contador, Divisoria, Folha, LinhaEstado, marcaDaEtapa, Mensagem, MensagemErro, Rota, Tela, Texto } from '../../../../src/componentes';
import { useBanco } from '../../../../src/dados/ProvedorDoBanco';
import { Icone } from '../../../../src/icones/Icone';
import type { ItemGravado } from '../../../../src/lista/conversao';
import { useDadosDoItem, useGravarDepois, type DadosDoItem } from '../../../../src/lista/edicao/ganchos';
import { mudarNota, mudarQuantidade, removerDaLista, renomearItem, restaurarNaLista } from '../../../../src/lista/edicao/operacoes';
import { LIMITES_DA_EDICAO } from '../../../../src/lista/edicao/validacao';
import { useFaltouDoItem } from '../../../../src/estadia/ganchos';
import { podeMarcarComprar } from '../../../../src/lista/marcacao/estados';
import { marcaDoItem } from '../../../../src/lista/marcacao/secoes';
import { useItemDaViagem } from '../../../../src/lista/marcacao/useItem';
import { estadoNaTela, quantidadeDoItem } from '../../../../src/lista/modelo';
import { useReavaliarLembretes } from '../../../../src/lembretes/ganchos';
import { useMedicao } from '../../../../src/medicao/ProvedorDaMedicao';
import { t, textos } from '../../../../src/textos';

// Item da lista (protótipo Rumo, tela 5; PRD E1-04; feature 1.3): nome, quantidade com menos e mais,
// medida, motivo de estar na lista, nota e "Remover da lista" (com "Desfazer"). Cada mudança grava
// primeiro no aparelho, sem internet; nome e nota gravam pouco depois de a pessoa parar de digitar e
// ao sair da tela. O bloco de estado ("separei", "está no carro") e "preciso comprar" são da 1.4
// (PRD E1-05) e ficam em `BlocoDoEstado`, entre o motivo e a nota; item removido não os mostra.
// Um mascote nesta tela: o da parada atual na rota.
export default function TelaDoItem() {
  const router = useRouter();
  const { id, itemId } = useLocalSearchParams<{ id: string; itemId: string }>();
  const { leitura, recarregar } = useDadosDoItem(id, itemId);
  const voltar = () => (router.canGoBack() ? router.back() : router.replace(`/viagem/${id ?? ''}`));

  if (leitura.estado === 'carregando') {
    return (
      <Tela testID="item-carregando">
        <Texto cor="textoSuave" style={estilos.bloco}>
          {textos.item.carregando}
        </Texto>
      </Tela>
    );
  }
  if (leitura.estado === 'erro' || !leitura.dados) {
    const naoExiste = leitura.estado === 'pronto';
    return (
      <Tela testID="item-erro">
        <CabecalhoEtapa marca={marcaDaEtapa({ parada: 'carregar' })} titulo={textos.item.titulo} aoVoltar={voltar} />
        <View style={estilos.bloco}>
          {naoExiste ? (
            <MensagemErro mensagem={textos.item.naoEncontrado} acao={textos.acoes.voltarALista} aoAgir={voltar} testID="item-nao-encontrado" />
          ) : (
            <MensagemErro mensagem={textos.estadosGerais.erro} acao={textos.acoes.tentarDeNovo} aoAgir={recarregar} testID="item-erro-mensagem" />
          )}
        </View>
      </Tela>
    );
  }
  return <Item tripId={id ?? ''} dados={leitura.dados} aoVoltar={voltar} />;
}

function Item({ tripId, dados, aoVoltar }: { tripId: string; dados: DadosDoItem; aoVoltar: () => void }) {
  const banco = useBanco();
  const medicao = useMedicao();
  const reavaliarLembretes = useReavaliarLembretes(tripId);
  const { item, categoria, motivo } = dados;
  const ctx = banco.estado === 'pronto' ? banco.banco.ctx : null;

  const [nome, setNome] = useState(item.nome);
  const [nota, setNota] = useState(item.nota ?? '');
  const [qty, setQty] = useState(item.qty);
  const [editada, setEditada] = useState(item.qtyEditada);
  const [removido, setRemovido] = useState(item.removido);
  const [falha, setFalha] = useState(false);
  // As gravações da quantidade e da remoção seguem uma atrás da outra, na ordem em que a pessoa tocou.
  const fila = useRef<Promise<void>>(Promise.resolve());

  const gravarNome = useGravarDepois(nome, item.nome, (texto) => (ctx ? renomearItem(ctx, item.id, texto) : Promise.resolve({ ok: false, erro: textos.item.erroAoGravar })));
  const gravarNota = useGravarDepois(nota, item.nota ?? '', (texto) => (ctx ? mudarNota(ctx, item.id, texto) : Promise.resolve({ ok: false, erro: textos.item.erroAoGravar })));

  function gravar(passo: () => Promise<{ ok: boolean }>) {
    fila.current = fila.current.then(async () => {
      try {
        const r = await passo();
        setFalha(!r.ok);
      } catch (erro) {
        console.error(`[campinguim:lista] erro ao gravar o item: ${erro instanceof Error ? erro.message : String(erro)}`);
        setFalha(true);
      }
    });
  }

  function aoMudarQuantidade(valor: number) {
    if (!ctx) return;
    setQty(valor);
    if (valor !== item.qty) setEditada(true);
    gravar(() => mudarQuantidade(ctx, item.id, valor));
  }

  function alternarRemocao() {
    if (!ctx) return;
    const remover = !removido;
    setRemovido(remover);
    gravar(() => (remover ? removerDaLista(ctx, item.id, { medicao, depois: reavaliarLembretes }) : restaurarNaLista(ctx, item.id, { depois: reavaliarLembretes })));
  }

  async function sair() {
    await Promise.all([gravarNome.descarregar(), gravarNota.descarregar(), fila.current]);
    aoVoltar();
  }

  const atual: ItemGravado = { ...item, nome: gravarNome.gravado, qty, qtyEditada: editada };
  const medida = qty !== null && quantidadeDoItem(atual) !== String(qty) ? quantidadeDoItem(atual) : null;

  return (
    <Tela testID="item">
      <Rota atual="carregar" />
      <CabecalhoEtapa marca={marcaDaEtapa({ parada: 'carregar' })} titulo={gravarNome.gravado} subtitulo={categoria} aoVoltar={() => void sair()} />

      <View style={estilos.bloco}>
        <CampoTexto rotulo={textos.item.nome} valor={nome} aoMudar={setNome} erro={gravarNome.erro} testID="item-nome" />
      </View>

      <View style={estilos.bloco}>
        <Folha testID="item-dados">
          {qty !== null ? (
            <Contador
              campo={textos.campos.quantidade}
              valor={qty}
              minimo={LIMITES_DA_EDICAO.quantidadeMinima}
              maximo={Math.max(999, qty)}
              aoMudar={aoMudarQuantidade}
              testID="item-quantidade"
            />
          ) : (
            <Linha rotulo={textos.campos.quantidade} valor={quantidadeDoItem(atual)} testID="item-tarefa" />
          )}
          {medida ? (
            <>
              <Divisoria />
              <Linha rotulo={textos.item.medida} valor={medida} testID="item-medida" />
            </>
          ) : null}
          {motivo ? (
            <>
              <Divisoria />
              <Linha rotulo={textos.campos.motivo} valor={motivo} icone testID="item-motivo" />
            </>
          ) : null}
        </Folha>
      </View>

      {removido ? null : <BlocoDoEstado tripId={tripId} itemId={item.id} />}

      <View style={estilos.bloco}>
        <CampoTexto rotulo={textos.campos.nota} valor={nota} aoMudar={setNota} longo opcional erro={gravarNota.erro} testID="item-nota" />
      </View>

      <View style={estilos.bloco}>
        <Mensagem texto={removido ? textos.item.removido : null} testID="item-removido" />
        <Botao tipo="secundario" texto={removido ? textos.acoes.desfazer : textos.acoes.remover} aoTocar={alternarRemocao} testID={removido ? 'desfazer-remocao' : 'remover-item'} style={removido ? estilos.aposMensagem : undefined} />
      </View>

      {falha ? (
        <View style={estilos.bloco}>
          <MensagemErro mensagem={textos.item.erroAoGravar} testID="item-falha" />
        </View>
      ) : null}
    </Tela>
  );
}

/**
 * Os dois passos de marcação, os mesmos da lista, e "preciso comprar", que só se marca em item a
 * separar e sai quando o item é separado (PRD §10; feature 1.4). Lê o estado do aparelho por conta
 * própria: a marcação não mexe em nome, quantidade nem nota, e a edição não mexe no estado.
 */
function BlocoDoEstado({ tripId, itemId }: { tripId: string; itemId: string }) {
  const { leitura, marcacao } = useItemDaViagem(tripId, itemId);
  if (leitura.estado !== 'pronto' || !leitura.item) return null;
  const item = leitura.item;
  const separado = !podeMarcarComprar(marcaDoItem(item));
  const compra = item.estado.needBuy;
  return (
    <>
      <View style={estilos.bloco}>
        <Texto uso="rotulo" cor="textoSuave" titulo style={estilos.rotulo}>
          {textos.item.estado}
        </Texto>
        <Folha>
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

      <BlocoDoFaltou tripId={tripId} itemId={item.id} nome={item.nome} inicial={item.estado.missing} />
    </>
  );
}

/**
 * "Faltou" no item (PRD E1-09, feature 1.7): a linha da lista abre esta tela e este botão anota, em
 * dois toques. Só liga na data de ida ou depois de sair (P35 D2); desligar vale sempre. Não mexe em
 * estado, quantidade nem nota.
 */
function BlocoDoFaltou({ tripId, itemId, nome, inicial }: { tripId: string; itemId: string; nome: string; inicial: boolean }) {
  const faltou = useFaltouDoItem(tripId, itemId, inicial);
  const bloqueado = faltou.pronto && !faltou.disponivel && !faltou.faltou;
  return (
    <View style={estilos.bloco}>
      <BotaoMarca
        texto={textos.estados.faltou}
        icone="faltou"
        ligado={faltou.faltou}
        desativado={!faltou.pronto || bloqueado}
        falado={t('item.faltouAria', { nome })}
        aoTocar={faltou.alternar}
        testID="item-faltou"
      />
      {bloqueado ? (
        <Texto uso="secundario" cor="textoSuave" style={estilos.dica} testID="item-faltou-dica">
          {textos.estadia.itemDisponibilidade}
        </Texto>
      ) : null}
      <Mensagem texto={faltou.faltou ? textos.estadia.itemAnotado : null} testID="item-faltou-mensagem" />
      {faltou.erro ? <MensagemErro mensagem={textos.estadia.erroAoGravar} testID="item-faltou-erro" /> : null}
    </View>
  );
}

function Linha({ rotulo, valor, icone = false, testID }: { rotulo: string; valor: string; icone?: boolean; testID?: string }) {
  return (
    <View style={estilos.linha} accessible accessibilityLabel={t('viagem.respostaAria', { campo: rotulo, valor })} testID={testID}>
      {icone ? <Icone nome="entrou" /> : null}
      <View style={estilos.texto}>
        <Texto uso="secundario" cor="textoSuave" semLeitura>
          {rotulo}
        </Texto>
        <Texto semLeitura>{valor}</Texto>
      </View>
    </View>
  );
}

const estilos = StyleSheet.create({
  bloco: { marginTop: 16 },
  rotulo: { marginBottom: 8 },
  dica: { marginTop: 8 },
  estado: { flexDirection: 'row', flexWrap: 'wrap', alignItems: 'center', justifyContent: 'space-between', columnGap: 12, rowGap: 8, padding: 12 },
  botoes: { flexDirection: 'row', gap: 8 },
  aposMensagem: { marginTop: 8 },
  linha: { flexDirection: 'row', alignItems: 'center', gap: 12, minHeight: 56, paddingVertical: 8, paddingHorizontal: 12 },
  texto: { flex: 1, minWidth: 0, gap: 2 },
});
