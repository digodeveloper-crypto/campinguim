// "Anotar o que faltou" (protótipo Rumo, tela 7; PRD E1-09; decisão P35 D5): o painel que abre de baixo,
// com "Escrever o nome" e "Ou escolha da lista". A B2 só tem o painel da legenda, então este é montado
// aqui com `Modal` e os componentes que existem, no mesmo desenho (borda `texto`, cabeça de 56, "Fechar"
// de 48, sem animação). Escolher um item da lista é um toque; o que não está na lista se escreve (e
// ganha uma categoria entre as 11) ou se acha no catálogo, como em "adicionar item" (1.3).
import { carregarCatalogo } from '@campinguim/core';
import { useEffect, useMemo, useState, type ReactNode } from 'react';
import { AccessibilityInfo, Modal, Pressable, ScrollView, StyleSheet, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { Botao, BotaoFechar, CampoTexto, Divisoria, Folha, Mensagem, Opcao, Opcoes, Resultado, Texto, Vazio } from '../componentes';
import { Icone } from '../icones/Icone';
import type { ItemGravado } from '../lista/conversao';
import { normalizarBusca, sugestoesDoCatalogo } from '../lista/edicao/sugestoes';
import { nomeDaCategoria, secoesDaLista } from '../lista/modelo';
import { t, textos } from '../textos';
import { comOpacidade, tokens, useTema } from '../tema';
import type { NovoQueFaltou } from './operacoes';

const CATEGORIAS = carregarCatalogo().categorias.map((c) => c.key);
/** Quantas sugestões do catálogo o painel mostra de uma vez (a busca afina o resto). */
const SUGESTOES_NO_PAINEL = 6;

type Props = {
  aberto: boolean;
  aoFechar: () => void;
  /** Todos os itens da viagem (os removidos só servem para a busca não os repetir). */
  itens: readonly ItemGravado[];
  /** Toque num item da lista. Devolve a mensagem de erro, ou nulo quando gravou. */
  aoEscolher: (itemId: string) => Promise<string | null>;
  /** Item que não estava na lista. Devolve a mensagem de erro, ou nulo quando gravou. */
  aoAnotarNovo: (novo: NovoQueFaltou) => Promise<string | null>;
};

export function PainelDoFaltou(props: Props) {
  // O conteúdo só existe com o painel aberto: o texto e a categoria escolhidos nascem vazios a cada abertura.
  return (
    <Modal visible={props.aberto} transparent animationType="none" onRequestClose={props.aoFechar} statusBarTranslucent>
      {props.aberto ? <ConteudoDoPainel {...props} /> : null}
    </Modal>
  );
}

function ConteudoDoPainel({ aoFechar, itens, aoEscolher, aoAnotarNovo }: Props) {
  const { cores } = useTema();
  const margens = useSafeAreaInsets();
  const [nome, setNome] = useState('');
  const [categoria, setCategoria] = useState<string | null>(null);
  const [erro, setErro] = useState<string | null>(null);
  const [ocupado, setOcupado] = useState(false);

  useEffect(() => {
    AccessibilityInfo.announceForAccessibility(textos.estadia.painelTitulo);
  }, []);

  const termo = nome.trim();
  const busca = normalizarBusca(termo);
  const secoes = useMemo(() => {
    const palavras = busca.split(' ').filter(Boolean);
    const naLista = itens.filter((i) => !i.removido && !i.estado.missing);
    return secoesDaLista(naLista)
      .map((s) => ({ ...s, itens: s.itens.filter((i) => palavras.every((p) => normalizarBusca(i.nome).includes(p))) }))
      .filter((s) => s.itens.length > 0);
  }, [itens, busca]);
  const sugestoes = useMemo(() => (termo === '' ? [] : sugestoesDoCatalogo(itens, termo).slice(0, SUGESTOES_NO_PAINEL)), [itens, termo]);

  async function gravar(passo: () => Promise<string | null>) {
    if (ocupado) return;
    setOcupado(true);
    try {
      const falha = await passo();
      if (falha) setErro(falha);
      else aoFechar();
    } finally {
      setOcupado(false);
    }
  }

  function anotarNome() {
    if (termo === '') {
      setErro(textos.item.erroNome);
      return;
    }
    if (!categoria) {
      setErro(textos.adicionarItem.erroCategoria);
      return;
    }
    void gravar(() => aoAnotarNovo({ tipo: 'livre', nome: termo, categoria }));
  }

  return (
    <>
      <View style={estilos.painel}>
        <Pressable
          style={[StyleSheet.absoluteFill, { backgroundColor: comOpacidade(cores.fundo, tokens.transparencia.painelFundo) }]}
          onPress={aoFechar}
          accessible={false}
          importantForAccessibility="no"
        />
        <View
          accessibilityViewIsModal
          testID="faltou-painel"
          style={[estilos.caixa, { borderColor: cores.texto, backgroundColor: cores.superficie, marginBottom: 12 + margens.bottom, marginTop: 12 + margens.top }]}
        >
          <ScrollView keyboardShouldPersistTaps="handled">
            <View style={estilos.cabeca}>
              <Texto uso="tituloPainel" titulo style={estilos.encolhe}>
                {textos.estadia.painelTitulo}
              </Texto>
              <BotaoFechar aoTocar={aoFechar} testID="faltou-fechar" />
            </View>

            <CampoTexto
              rotulo={textos.estadia.escreverONome}
              valor={nome}
              aoMudar={(texto) => {
                setNome(texto);
                setErro(null);
              }}
              testID="faltou-nome"
            />

            {termo !== '' ? (
              <View style={estilos.bloco} testID="faltou-novo">
                <Opcoes rotulo={textos.adicionarItem.categoria}>
                  {CATEGORIAS.map((chave) => (
                    // A caixa limita a largura: com a letra grande o nome longo quebra em vez de passar da borda do painel.
                    <View key={chave} style={estilos.opcaoCabe}>
                      <Opcao texto={nomeDaCategoria(chave)} escolhida={categoria === chave} aoTocar={() => setCategoria(chave)} testID={`faltou-categoria-${chave}`} />
                    </View>
                  ))}
                </Opcoes>
              </View>
            ) : null}
            <View style={estilos.bloco}>
              <Botao texto={termo === '' ? textos.acoes.anotar : t('estadia.anotarNome', { nome: termo })} desativado={ocupado} aoTocar={anotarNome} testID="faltou-anotar" style={estilos.anotar} />
              <Mensagem texto={erro} testID="faltou-erro" />
            </View>

            {sugestoes.length > 0 ? (
              <View style={estilos.bloco} testID="faltou-catalogo">
                <Texto uso="rotulo" cor="textoSuave" titulo style={estilos.rotulo}>
                  {textos.estadia.doCatalogo}
                </Texto>
                <Folha>
                  {sugestoes.map((s, i) => (
                    <View key={s.chave}>
                      {i > 0 ? <Divisoria /> : null}
                      <Resultado
                        nome={s.nome}
                        detalhe={s.nomeDaCategoria}
                        escolhido={false}
                        aoTocar={() => void gravar(() => aoAnotarNovo({ tipo: 'catalogo', chave: s.chave }))}
                        testID={`faltou-catalogo-${s.chave}`}
                      />
                    </View>
                  ))}
                </Folha>
              </View>
            ) : null}

            <View style={estilos.bloco} testID="faltou-da-lista">
              <Texto uso="rotulo" cor="textoSuave" titulo style={estilos.rotulo}>
                {textos.estadia.escolherDaLista}
              </Texto>
              {secoes.length === 0 ? <Vazio texto={textos.estadia.semItemNaLista} testID="faltou-da-lista-vazio" /> : null}
              {secoes.map((secao) => (
                // Com texto escrito as categorias abrem (só os itens que combinam); sem texto ficam fechadas.
                <CategoriaDoPainel key={`${secao.categoria}-${String(termo === '')}`} chave={secao.categoria} nome={secao.nome} abertaNoInicio={termo !== ''}>
                  <Folha>
                    {secao.itens.map((item, i) => (
                      <View key={item.id}>
                        {i > 0 ? <Divisoria /> : null}
                        <Resultado nome={item.nome} escolhido={false} aoTocar={() => void gravar(() => aoEscolher(item.id))} testID={`faltou-item-${item.catalogKey ?? item.id}`} />
                      </View>
                    ))}
                  </Folha>
                </CategoriaDoPainel>
              ))}
            </View>
          </ScrollView>
        </View>
      </View>
    </>
  );
}

/** Cabeça que recolhe e abre a categoria (a `Categoria` da B2 mostra "x de y no carro", que aqui não cabe). */
function CategoriaDoPainel({ chave, nome, abertaNoInicio, children }: { chave: string; nome: string; abertaNoInicio: boolean; children: ReactNode }) {
  const { cores } = useTema();
  const [aberta, setAberta] = useState(abertaNoInicio);
  return (
    <View style={estilos.categoria} testID={`faltou-cat-${chave}`}>
      <Pressable
        onPress={() => setAberta((a) => !a)}
        accessibilityRole="button"
        accessibilityLabel={nome}
        accessibilityState={{ expanded: aberta }}
        style={({ pressed }) => [estilos.categoriaCabeca, pressed ? { backgroundColor: cores.fundo } : null]}
      >
        <Texto uso="subtitulo" semLeitura style={estilos.encolhe}>
          {nome}
        </Texto>
        <View style={aberta ? estilos.girado : null}>
          <Icone nome="baixo" recorte="superficie" />
        </View>
      </Pressable>
      {aberta ? <View style={estilos.categoriaConteudo}>{children}</View> : null}
    </View>
  );
}

const estilos = StyleSheet.create({
  encolhe: { flex: 1, minWidth: 0 },
  painel: { flex: 1, justifyContent: 'flex-end' },
  caixa: {
    maxHeight: '100%',
    flexShrink: 1,
    marginHorizontal: 12,
    paddingTop: 8,
    paddingHorizontal: 16,
    paddingBottom: 16,
    borderWidth: tokens.borda.destaque,
    borderRadius: tokens.raio,
  },
  cabeca: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 12, minHeight: tokens.alvo.linha },
  bloco: { marginTop: 16 },
  opcaoCabe: { maxWidth: '100%' },
  // O rótulo leva o nome escrito e pode ser longo: o botão cresce em altura em vez de cortar o texto.
  anotar: { flexBasis: 'auto', flexShrink: 0 },
  rotulo: { marginBottom: 8 },
  categoria: { marginTop: 8 },
  categoriaCabeca: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 12, minHeight: tokens.alvo.linha },
  categoriaConteudo: { marginBottom: 8 },
  girado: { transform: [{ rotate: '180deg' }] },
});
