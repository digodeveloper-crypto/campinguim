import { useState } from 'react';
import { Pressable, StyleSheet, View } from 'react-native';

import { Divisoria, Folha, Mensagem, Texto } from '../componentes';
import { useMedicao } from '../medicao/ProvedorDaMedicao';
import { t, textos } from '../textos';
import { tokens, useTema } from '../tema';
import { FUNCOES_EM_BREVE, type FuncaoEmBreve } from './funcoes';

// Seção "em breve" (DAT-05; SPEC, seção 7): as funções futuras, uma linha de 56 por função, com o nome
// e o rótulo "em breve". Cada toque é registrado como `coming_soon_tapped` (a medição conta o
// interesse) e mostra uma mensagem curta, anunciada pelo leitor de tela. Não existe tela de "em breve"
// no protótipo: montada só com componentes da B2 (decisão P3 de 27/11/2026). O Início (feature 1.1)
// inclui esta seção na parte de baixo (P1); a rota `em-breve` a mostra sozinha.

export function SecaoEmBreve({ comTitulo = true }: { comTitulo?: boolean }) {
  const { cores } = useTema();
  const medicao = useMedicao();
  const [mensagem, setMensagem] = useState<string | null>(null);

  const tocar = (funcao: FuncaoEmBreve) => {
    // Medir nunca atrapalha: o registro não lança erro e não precisa ser esperado.
    void medicao.registrar('coming_soon_tapped', { feature: funcao });
    setMensagem(textos.emBreve.mensagem);
  };

  return (
    <View testID="secao-em-breve" accessibilityLabel={textos.emBreve.aria} style={estilos.secao}>
      {comTitulo ? (
        <Texto uso="rotulo" cor="textoSuave" titulo>
          {textos.emBreve.titulo}
        </Texto>
      ) : null}
      <Folha style={estilos.folha}>
        {FUNCOES_EM_BREVE.map(({ funcao, texto, testID }, i) => (
          <View key={funcao}>
            {i > 0 ? <Divisoria /> : null}
            <Pressable
              testID={testID}
              onPress={() => tocar(funcao)}
              accessibilityRole="button"
              accessibilityLabel={t('emBreve.linhaAria', { nome: textos.emBreve[texto] })}
              style={({ pressed }) => [estilos.linha, pressed ? { backgroundColor: cores.fundo } : null]}
            >
              <Texto uso="linhaNome" semLeitura style={estilos.nome}>
                {textos.emBreve[texto]}
              </Texto>
              <Texto uso="estado" cor="textoSuave" semLeitura>
                {textos.emBreve.rotulo}
              </Texto>
            </Pressable>
          </View>
        ))}
      </Folha>
      <Mensagem texto={mensagem} testID="mensagem-em-breve" />
    </View>
  );
}

const estilos = StyleSheet.create({
  secao: { marginTop: 24, gap: 8 },
  folha: { overflow: 'hidden' },
  linha: {
    minHeight: tokens.alvo.linha,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    columnGap: 12,
    paddingHorizontal: 16,
    paddingVertical: 8,
  },
  nome: { flexShrink: 1, minWidth: 0 },
});
