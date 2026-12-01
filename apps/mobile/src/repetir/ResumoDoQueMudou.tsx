// "O que mudou pela última viagem" (feature 1.10; SPEC §7; texto `novaViagem.oQueMudou`, o mesmo da faixa
// da 1.9): uma linha por mudança no `LinhaAlerta` da B2 (ícone "entrou" para o que faltou, "saiu" para o
// que sai, "informação" para o que sobrou), ou a frase de que nada mudou. Sem mascote.
import { formatarNumero } from '@campinguim/core/formato';
import { StyleSheet, View } from 'react-native';

import { Divisoria, Folha, LinhaAlerta, Texto, Vazio, type TipoAlerta } from '../componentes';
import { Icone } from '../icones/Icone';
import { t, textos } from '../textos';
import { tokens } from '../tema';
import { nadaMudou, type MudancaDaRepeticao } from './oQueMudou';

type Linha = { tipo: TipoAlerta; texto: string };

/** As linhas do resumo, na ordem: o que entra, o que diminui, o que sobrou em 1, o que sai. */
export function linhasDoResumo(m: MudancaDaRepeticao): Linha[] {
  return [
    ...m.entraram.map(({ nome }) => ({ tipo: 'entrou' as const, texto: t('novaViagem.entrou', { nome }) })),
    ...m.reduzidos.map(({ nome, de, para }) => ({ tipo: 'informacao' as const, texto: t('novaViagem.reduzido', { nome, de: formatarNumero(de), para: formatarNumero(para) }) })),
    ...m.sinalizados.map(({ nome }) => ({ tipo: 'informacao' as const, texto: t('novaViagem.sinalizado', { nome }) })),
    ...m.sairam.map(({ nome }) => ({ tipo: 'saiu' as const, texto: t('novaViagem.saiu', { nome }) })),
  ];
}

export function ResumoDoQueMudou({ mudanca }: { mudanca: MudancaDaRepeticao }) {
  const linhas = linhasDoResumo(mudanca);
  return (
    <View style={estilos.bloco} testID="repetir-resumo">
      <View style={estilos.titulo}>
        <Icone nome="info" cor="textoSuave" recorte="fundo" tamanho={tokens.icone.bloco} />
        <Texto uso="rotulo" cor="textoSuave" titulo style={estilos.encolhe}>
          {textos.novaViagem.oQueMudou}
        </Texto>
      </View>
      {nadaMudou(mudanca) ? (
        <Vazio texto={textos.novaViagem.nadaMudou} testID="repetir-nada-mudou" />
      ) : (
        <Folha>
          {linhas.map((linha, i) => (
            <View key={`${linha.tipo}-${String(i)}`}>
              {i > 0 ? <Divisoria /> : null}
              <LinhaAlerta tipo={linha.tipo} texto={linha.texto} testID={`repetir-mudou-${String(i)}`} />
            </View>
          ))}
        </Folha>
      )}
    </View>
  );
}

const estilos = StyleSheet.create({
  bloco: { marginTop: 16 },
  titulo: { flexDirection: 'row', alignItems: 'center', gap: 8, marginBottom: 8 },
  encolhe: { flexShrink: 1 },
});
