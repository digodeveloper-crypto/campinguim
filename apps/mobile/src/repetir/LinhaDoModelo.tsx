// Linha de um modelo salvo (feature 1.10): nome e detalhe ("2 noites · 4 pessoas") num alvo de 56 que cria
// a viagem; abaixo, "Renomear" e "Apagar". Renomear troca a linha pelo campo do nome; apagar pede a
// confirmação na própria linha (sem caixa do sistema). Peças da B2, sem mascote.
import { useState } from 'react';
import { Pressable, StyleSheet, View } from 'react-native';

import { Botao, CampoTexto, Discreto, LinhaDeBotoes, Texto } from '../componentes';
import { Icone } from '../icones/Icone';
import { t, textos } from '../textos';
import { tokens, useTema } from '../tema';
import type { LinhaDoModelo as Modelo } from './leitura';
import { conferirNomeDoModelo } from './modelo';

export type ModoDaLinha = 'normal' | 'renomear' | 'apagar';

type Props = {
  modelo: Modelo;
  modo: ModoDaLinha;
  ocupado: boolean;
  aoUsar: () => void;
  aoMudarModo: (modo: ModoDaLinha) => void;
  /** Devolve a mensagem de erro, ou nulo quando gravou. */
  aoRenomear: (nome: string) => Promise<string | null>;
  aoApagar: () => void;
  testID: string;
};

export function LinhaDoModelo({ modelo, modo, ocupado, aoUsar, aoMudarModo, aoRenomear, aoApagar, testID }: Props) {
  const { cores } = useTema();
  const [nome, setNome] = useState(modelo.nome);
  const [erro, setErro] = useState<string | null>(null);
  const detalhe = modelo.detalhe ?? textos.novaViagem.modeloInvalido;
  const n = textos.novaViagem;

  if (modo === 'renomear') {
    const salvar = async () => {
      const conferido = conferirNomeDoModelo(nome);
      if (!conferido.ok) return setErro(conferido.erro);
      setErro(await aoRenomear(conferido.valor));
    };
    return (
      <View style={estilos.edicao} testID={`${testID}-renomear`}>
        <CampoTexto rotulo={n.novoNome} valor={nome} aoMudar={setNome} erro={erro} testID={`${testID}-nome`} />
        <View style={estilos.botoes}>
          <LinhaDeBotoes>
            <Botao texto={n.salvarNome} tipo="secundario" desativado={ocupado} aoTocar={() => void salvar()} testID={`${testID}-salvar-nome`} />
            <Discreto texto={n.cancelar} aoTocar={() => aoMudarModo('normal')} testID={`${testID}-cancelar`} />
          </LinhaDeBotoes>
        </View>
      </View>
    );
  }

  if (modo === 'apagar') {
    return (
      <View style={estilos.edicao} testID={`${testID}-confirmar`}>
        <Texto>{t('novaViagem.confirmarApagar', { nome: modelo.nome })}</Texto>
        <View style={estilos.botoes}>
          <LinhaDeBotoes>
            <Botao texto={n.apagar} tipo="secundario" desativado={ocupado} aoTocar={aoApagar} testID={`${testID}-apagar-sim`} />
            <Discreto texto={n.cancelar} aoTocar={() => aoMudarModo('normal')} testID={`${testID}-cancelar`} />
          </LinhaDeBotoes>
        </View>
      </View>
    );
  }

  return (
    <View testID={testID}>
      <Pressable
        onPress={aoUsar}
        disabled={ocupado || modelo.detalhe === null}
        accessibilityRole="button"
        accessibilityState={{ disabled: ocupado || modelo.detalhe === null }}
        accessibilityLabel={t('novaViagem.usarAria', { nome: modelo.nome, detalhe })}
        style={({ pressed }) => [estilos.linha, { backgroundColor: pressed ? cores.fundo : cores.superficie }]}
        testID={`${testID}-usar`}
      >
        <View style={estilos.texto}>
          <Texto uso="linhaNome" semLeitura>
            {modelo.nome}
          </Texto>
          <Texto uso="secundario" cor="textoSuave" semLeitura>
            {detalhe}
          </Texto>
        </View>
        {modelo.detalhe === null ? null : <Icone nome="direita" />}
      </Pressable>
      <View style={estilos.acoes}>
        <Discreto texto={n.renomear} falado={t('novaViagem.renomearAria', { nome: modelo.nome })} aoTocar={() => aoMudarModo('renomear')} testID={`${testID}-renomear-abrir`} />
        <Discreto texto={n.apagar} falado={t('novaViagem.apagarAria', { nome: modelo.nome })} aoTocar={() => aoMudarModo('apagar')} testID={`${testID}-apagar`} />
      </View>
    </View>
  );
}

const estilos = StyleSheet.create({
  linha: { flexDirection: 'row', alignItems: 'center', gap: 12, minHeight: tokens.alvo.linha, paddingVertical: 10, paddingHorizontal: 12 },
  texto: { flex: 1, minWidth: 0, gap: 2 },
  acoes: { flexDirection: 'row', flexWrap: 'wrap', paddingHorizontal: 4 },
  edicao: { paddingHorizontal: 12, paddingVertical: 12 },
  botoes: { marginTop: 12 },
});
