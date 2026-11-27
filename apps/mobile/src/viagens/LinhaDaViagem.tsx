// Linha de uma viagem no Início: nome, detalhe ("2 noites · 18/12/2026 a 20/12/2026") e a seta.
// Composta com as peças da B2 (decisão P3: tela sem protótipo); alvo de 56, pressão como a do Rumo
// (`superficie` passa a `fundo`), sem mascote.
import { Pressable, StyleSheet, View } from 'react-native';

import { Texto } from '../componentes';
import { Icone } from '../icones/Icone';
import type { Viagem } from '../dados/acesso/viagens';
import { t } from '../textos';
import { tokens, useTema } from '../tema';
import { detalheDaViagem } from './descricao';

type Props = {
  viagem: Viagem;
  /** A viagem em andamento em destaque: nome maior. */
  destaque?: boolean;
  aoAbrir: () => void;
  testID?: string | undefined;
};

export function LinhaDaViagem({ viagem, destaque = false, aoAbrir, testID }: Props) {
  const { cores } = useTema();
  const nome = viagem.name ?? '';
  const detalhe = detalheDaViagem(viagem);
  return (
    <Pressable
      testID={testID}
      onPress={aoAbrir}
      accessibilityRole="button"
      accessibilityLabel={t('inicio.abrirAria', { nome, detalhe })}
      style={({ pressed }) => [estilos.linha, { backgroundColor: pressed ? cores.fundo : cores.superficie }]}
    >
      <View style={estilos.texto}>
        <Texto uso={destaque ? 'subtitulo' : 'linhaNome'} semLeitura>
          {nome}
        </Texto>
        <Texto uso="secundario" cor="textoSuave" semLeitura>
          {detalhe}
        </Texto>
      </View>
      <Icone nome="direita" />
    </Pressable>
  );
}

const estilos = StyleSheet.create({
  linha: { flexDirection: 'row', alignItems: 'center', gap: 12, minHeight: tokens.alvo.linha, paddingVertical: 10, paddingHorizontal: 12 },
  texto: { flex: 1, minWidth: 0, gap: 2 },
});
