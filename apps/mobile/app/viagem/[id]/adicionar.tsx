import { carregarCatalogo } from '@campinguim/core';
import { useLocalSearchParams, useRouter } from 'expo-router';
import { useMemo, useState } from 'react';
import { StyleSheet, View } from 'react-native';

import {
  Botao,
  CabecalhoEtapa,
  CampoTexto,
  Contador,
  Divisoria,
  Folha,
  marcaDaEtapa,
  Mensagem,
  Opcao,
  Opcoes,
  Resultado,
  Rodape,
  Rota,
  Tela,
  Texto,
  Vazio,
} from '../../../src/componentes';
import { useBanco } from '../../../src/dados/ProvedorDoBanco';
import { guardarAviso, useItensDaViagem } from '../../../src/lista/edicao/ganchos';
import { adicionarNaLista, type NovoItemDaPessoa } from '../../../src/lista/edicao/operacoes';
import { sugestoesDoCatalogo } from '../../../src/lista/edicao/sugestoes';
import { LIMITES_DA_EDICAO } from '../../../src/lista/edicao/validacao';
import { nomeDaCategoria } from '../../../src/lista/modelo';
import { useReavaliarLembretes } from '../../../src/lembretes/ganchos';
import { useMedicao } from '../../../src/medicao/ProvedorDaMedicao';
import { t, textos } from '../../../src/textos';

// Adicionar item (SPEC, seção 7: "busca no catálogo e texto livre; sugere itens do catálogo que não
// estão na lista"; PRD E1-04; feature 1.3). Sem protótipo: composta com os componentes da B2 (decisão
// P3). A pessoa escolhe um item do catálogo (que guarda a chave, P12) ou escreve o nome e escolhe a
// categoria entre as 11; define a quantidade e toca em "Adicionar à lista". Grava no aparelho e volta
// à lista, que diz "Item adicionado.". Reaproveitada pelo "faltou" (1.7).
// Um mascote nesta tela: o da parada atual na rota.
type Escolha = { tipo: 'catalogo'; chave: string } | { tipo: 'livre' } | null;

const CATEGORIAS = carregarCatalogo().categorias.map((c) => c.key);

export default function AdicionarItem() {
  const router = useRouter();
  const { id } = useLocalSearchParams<{ id: string }>();
  const banco = useBanco();
  const medicao = useMedicao();
  const reavaliarLembretes = useReavaliarLembretes(id);
  const itens = useItensDaViagem(id);
  const [termo, setTermo] = useState('');
  const [escolha, setEscolha] = useState<Escolha>(null);
  const [categoria, setCategoria] = useState<string | null>(null);
  const [qty, setQty] = useState(1);
  const [erro, setErro] = useState<string | null>(null);
  const [ocupado, setOcupado] = useState(false);
  const voltar = () => (router.canGoBack() ? router.back() : router.replace(`/viagem/${id ?? ''}`));

  const sugestoes = useMemo(() => (itens ? sugestoesDoCatalogo(itens, termo) : []), [itens, termo]);
  const nome = termo.trim();

  function mudarTermo(texto: string) {
    setTermo(texto);
    setErro(null);
    // O item do catálogo escolhido que a nova busca esconde deixa de estar escolhido.
    if (escolha?.tipo === 'catalogo') {
      const chave = escolha.chave;
      if (!itens || !sugestoesDoCatalogo(itens, texto).some((s) => s.chave === chave)) setEscolha(null);
    }
  }

  function escolher(proxima: Escolha) {
    setEscolha(proxima);
    setErro(null);
  }

  const pronto = escolha?.tipo === 'catalogo' || (escolha?.tipo === 'livre' && nome !== '');

  async function adicionar() {
    if (!id || banco.estado !== 'pronto' || !escolha || ocupado) return;
    let novo: NovoItemDaPessoa;
    if (escolha.tipo === 'catalogo') novo = { tipo: 'catalogo', chave: escolha.chave, qty };
    else {
      if (!categoria) {
        setErro(textos.adicionarItem.erroCategoria);
        return;
      }
      novo = { tipo: 'livre', nome, categoria, qty };
    }
    setOcupado(true);
    try {
      const r = await adicionarNaLista(banco.banco.ctx, id, novo, { medicao, depois: reavaliarLembretes });
      if (!r.ok) {
        setErro(r.erro);
        return;
      }
      guardarAviso(id, textos.adicionarItem.adicionado);
      voltar();
    } catch (falha) {
      console.error(`[campinguim:lista] erro ao adicionar o item: ${falha instanceof Error ? falha.message : String(falha)}`);
      setErro(textos.item.erroAoGravar);
    } finally {
      setOcupado(false);
    }
  }

  return (
    <Tela
      testID="adicionar-item-tela"
      rodape={
        <Rodape
          acoes={<Botao texto={textos.adicionarItem.acao} desativado={!pronto || ocupado} aoTocar={() => void adicionar()} testID="adicionar-confirmar" />}
          discreto={<Mensagem texto={erro} testID="adicionar-erro" />}
        />
      }
    >
      <Rota atual="carregar" />
      <CabecalhoEtapa marca={marcaDaEtapa({ parada: 'carregar' })} titulo={textos.adicionarItem.titulo} subtitulo={textos.adicionarItem.intro} aoVoltar={voltar} />

      <View style={estilos.bloco}>
        <CampoTexto rotulo={textos.adicionarItem.busca} valor={termo} aoMudar={mudarTermo} testID="adicionar-busca" />
      </View>

      {nome !== '' ? (
        <View style={estilos.bloco}>
          <Folha>
            <Resultado
              nome={t('adicionarItem.textoLivre', { nome })}
              escolhido={escolha?.tipo === 'livre'}
              aoTocar={() => escolher({ tipo: 'livre' })}
              testID="adicionar-texto-livre"
            />
          </Folha>
        </View>
      ) : null}

      {escolha?.tipo === 'livre' ? (
        <View testID="adicionar-categorias">
          <Opcoes rotulo={textos.adicionarItem.categoria}>
            {CATEGORIAS.map((chave) => (
              <Opcao key={chave} texto={nomeDaCategoria(chave)} escolhida={categoria === chave} aoTocar={() => setCategoria(chave)} testID={`categoria-${chave}`} />
            ))}
          </Opcoes>
        </View>
      ) : null}

      {escolha ? (
        <View style={estilos.bloco}>
          <Folha>
            <Contador
              campo={textos.campos.quantidade}
              valor={qty}
              minimo={LIMITES_DA_EDICAO.quantidadeMinima}
              maximo={999}
              aoMudar={setQty}
              testID="adicionar-quantidade"
            />
          </Folha>
        </View>
      ) : null}

      <View style={estilos.bloco} testID="adicionar-sugestoes">
        <Texto uso="rotulo" cor="textoSuave" titulo style={estilos.rotulo}>
          {textos.adicionarItem.sugestoes}
        </Texto>
        {sugestoes.length === 0 && itens ? (
          <Vazio texto={nome === '' ? textos.adicionarItem.tudoNaLista : textos.adicionarItem.semResultado} testID="adicionar-vazio" />
        ) : (
          <Folha>
            {sugestoes.map((s, i) => (
              <View key={s.chave}>
                {i > 0 ? <Divisoria /> : null}
                <Resultado
                  nome={s.nome}
                  detalhe={s.nomeDaCategoria}
                  escolhido={escolha?.tipo === 'catalogo' && escolha.chave === s.chave}
                  aoTocar={() => escolher({ tipo: 'catalogo', chave: s.chave })}
                  testID={`sugestao-${s.chave}`}
                />
              </View>
            ))}
          </Folha>
        )}
      </View>
    </Tela>
  );
}

const estilos = StyleSheet.create({
  bloco: { marginTop: 16 },
  rotulo: { marginBottom: 8 },
});
