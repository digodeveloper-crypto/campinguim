import { useRouter } from 'expo-router';
import type { ReactNode } from 'react';
import { StyleSheet, View } from 'react-native';

import { Botao, CabecalhoEtapa, Discreto, Divisoria, Folha, MensagemErro, Rodape, Tela, Texto, Vazio } from '../src/componentes';
import { SecaoEmBreve } from '../src/emBreve/SecaoEmBreve';
import { SecaoRepetir } from '../src/repetir/SecaoRepetir';
import { textos } from '../src/textos';
import { useViagens } from '../src/viagens/ganchos';
import { LinhaDaViagem } from '../src/viagens/LinhaDaViagem';
import { viagensDoInicio } from '../src/viagens/navegacao';

// Início (SPEC §7, "Mapa do app"; decisão P1; tela sem protótipo, composta com as peças da B2, P3):
// a viagem em andamento em destaque, as demais abaixo, e "Nova viagem" no rodapé.
// A seção "em breve" (1.11, DAT-05) fecha a parte de baixo (P1). "Repetir a última" e os modelos salvos
// (1.10, P44 D1) ficam logo abaixo da viagem em andamento, antes das outras viagens (que crescem com o
// tempo). Sem mascote nesta tela. No topo, "Ajustes" (1.6).
export default function Inicio() {
  const router = useRouter();
  const leitura = useViagens();
  const abrir = (id: string) => router.push(`/viagem/${id}`);

  let conteudo = null;
  if (leitura.estado === 'erro') {
    conteudo = <MensagemErro mensagem={textos.estadosGerais.erro} acao={textos.acoes.tentarDeNovo} aoAgir={leitura.recarregar} testID="inicio-erro" />;
  } else if (leitura.estado === 'pronto') {
    const { destaque, demais } = viagensDoInicio(leitura.dados);
    conteudo =
      leitura.dados.length === 0 ? (
        <Vazio texto={textos.estadosGerais.vazio} testID="inicio-vazio" />
      ) : (
        <>
          {destaque ? (
            <Secao titulo={textos.inicio.emAndamento}>
              <Folha>
                <LinhaDaViagem viagem={destaque} destaque aoAbrir={() => abrir(destaque.id)} testID="inicio-destaque" />
              </Folha>
            </Secao>
          ) : null}
          <SecaoRepetir />
          {demais.length > 0 ? (
            <Secao titulo={textos.inicio.outras}>
              <Folha>
                {demais.map((v, i) => (
                  <View key={v.id}>
                    {i > 0 ? <Divisoria /> : null}
                    <LinhaDaViagem viagem={v} aoAbrir={() => abrir(v.id)} testID={`inicio-viagem-${String(i)}`} />
                  </View>
                ))}
              </Folha>
            </Secao>
          ) : null}
        </>
      );
  }

  return (
    <Tela
      testID="inicio"
      rodape={<Rodape acoes={<Botao texto={textos.acoes.novaViagem} icone="mais" aoTocar={() => router.push('/viagem/nova')} testID="nova-viagem-botao" />} />}
    >
      {/* Ajustes (1.6, P1): discreto, no topo. */}
      <View style={estilos.topo}>
        <Discreto texto={textos.ajustesDoApp.abrir} aoTocar={() => router.push('/ajustes')} testID="inicio-ajustes" />
      </View>
      <CabecalhoEtapa marca={textos.app.nome} titulo={textos.inicio.titulo} subtitulo={textos.inicio.subtitulo} />
      <View style={estilos.conteudo}>{conteudo}</View>
      <SecaoEmBreve />
    </Tela>
  );
}

function Secao({ titulo, children }: { titulo: string; children: ReactNode }) {
  return (
    <View style={estilos.secao}>
      <Texto uso="rotulo" cor="textoSuave" titulo style={estilos.rotulo}>
        {titulo}
      </Texto>
      {children}
    </View>
  );
}

const estilos = StyleSheet.create({
  topo: { alignItems: 'flex-end' },
  conteudo: { marginTop: 8 },
  secao: { marginTop: 16 },
  rotulo: { marginBottom: 8 },
});
