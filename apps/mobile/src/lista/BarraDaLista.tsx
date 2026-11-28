// Barra do alto da lista (feature 1.2): o resumo das respostas da viagem, com as datas. Ponto de
// extensão da 1.4 (progresso total e filtros entram aqui, abaixo do resumo), para não mexer na tela.
// A frase "N entraram, M saíram" fica no rodapé (`MudancaDaResposta`): a pessoa volta de "editar
// respostas" com a lista rolada onde estava, e o rodapé está sempre à vista.
// Sem mascote: o da tela é o da rota.
import type { ReactNode } from 'react';
import { StyleSheet, View } from 'react-native';

import { Divisoria, Folha, Mensagem, Texto } from '../componentes';
import type { Clima, TipoDeViagem } from '../dados/valores';
import { t, textos } from '../textos';
import { NOME_DO_CLIMA, NOME_DO_TIPO, textoDasDatas } from '../viagens/descricao';
import type { DadosDaLista } from './ganchos';
import { resumoDasRespostas, textoDaMudanca, type MudancaDaLista } from './modelo';

type Props = {
  dados: DadosDaLista;
  /** O que a 1.4 acrescenta (progresso e filtros). */
  children?: ReactNode;
};

export function BarraDaLista({ dados, children }: Props) {
  const { viagem, familia, pessoas } = dados;
  const resumo = resumoDasRespostas({
    tipo: viagem.kind ? NOME_DO_TIPO[viagem.kind as TipoDeViagem] : '',
    pessoas: pessoas.length,
    pets: familia?.pets ?? 0,
    clima: NOME_DO_CLIMA[(viagem.climate as Clima | null) ?? 'mild'],
    chuva: viagem.rain === 1,
  });
  const linhas: [string, string, string][] = [
    ['datas', textos.viagem.datas, textoDasDatas(viagem)],
    ['quem', textos.lista.resumoQuem, resumo],
  ];
  return (
    <View style={estilos.barra}>
      <View style={estilos.bloco}>
        <Texto uso="rotulo" cor="textoSuave" titulo style={estilos.rotulo}>
          {textos.viagem.respostas}
        </Texto>
        <Folha testID="viagem-respostas">
          {linhas.map(([chave, rotulo, valor], i) => (
            <View key={chave}>
              {i > 0 ? <Divisoria /> : null}
              <View style={estilos.linha} accessible accessibilityLabel={t('viagem.respostaAria', { campo: rotulo, valor })} testID={`resposta-${chave}`}>
                <Texto uso="secundario" cor="textoSuave" semLeitura>
                  {rotulo}
                </Texto>
                <Texto semLeitura>{valor}</Texto>
              </View>
            </View>
          ))}
        </Folha>
      </View>
      {children}
    </View>
  );
}

const estilos = StyleSheet.create({
  barra: { marginTop: 8 },
  bloco: { marginTop: 8 },
  rotulo: { marginBottom: 8 },
  linha: { gap: 2, minHeight: 56, justifyContent: 'center', paddingVertical: 8, paddingHorizontal: 12 },
});

/** A frase da mudança, anunciada (região `polite`); sem mudança, não ocupa espaço. */
export function MudancaDaResposta({ mudanca }: { mudanca: MudancaDaLista | null }) {
  return <Mensagem texto={mudanca ? textoDaMudanca(mudanca) : null} testID="lista-mudanca" />;
}
