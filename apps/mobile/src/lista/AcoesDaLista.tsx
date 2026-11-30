// As duas ações secundárias da lista (1.2 e 1.3): "Adicionar item" e "Editar respostas". Ficam na barra
// do alto, abaixo do progresso e dos filtros (decisão P33): o rodapé é da ação principal da etapa
// ("Vou sair" na 1.5, "Checklist da volta" na 1.8). Compactas: uma linha, rótulo numa linha só a 100 %
// (padding menor; "Editar respostas", o rótulo mais largo, com um pouco mais de espaço) e na altura do
// alvo mínimo de 44 dp. Com a letra grande (115 % ou mais) os dois botões empilham, cada um com o
// rótulo numa linha só.
import { StyleSheet, View, type ViewStyle } from 'react-native';

import { Botao } from '../componentes';
import { tokens, useTema } from '../tema';
import { textos } from '../textos';

type Props = {
  aoAdicionar: () => void;
  aoEditarRespostas: () => void;
  /** "Faltou algo" (1.7): o ponto de entrada da tela "Durante a estadia"; só existe quando o "faltou" está disponível. */
  aoFaltouAlgo?: (() => void) | undefined;
};

/** A partir daqui a letra é grande: os botões empilham. */
export const LETRA_QUE_EMPILHA = 1.15;

export function AcoesDaLista({ aoAdicionar, aoEditarRespostas, aoFaltouAlgo }: Props) {
  const { fator } = useTema();
  const empilha = fator >= LETRA_QUE_EMPILHA;
  const comum: ViewStyle = { minHeight: tokens.alvo.minimo, paddingVertical: 0, paddingHorizontal: 8, gap: 0 };
  return (
    <View style={estilos.linha} testID="lista-acoes">
      <Botao tipo="secundario" texto={textos.adicionarItem.abrir} aoTocar={aoAdicionar} testID="adicionar-item" style={empilha ? { ...comum, flexBasis: '100%' } : comum} />
      <Botao
        tipo="secundario"
        texto={textos.acoes.editarRespostas}
        aoTocar={aoEditarRespostas}
        testID="editar-respostas"
        style={empilha ? { ...comum, flexBasis: '100%' } : { ...comum, flexGrow: 1.25 }}
      />
      {aoFaltouAlgo ? (
        <Botao tipo="secundario" texto={textos.acoes.faltouAlgo} icone="faltou" aoTocar={aoFaltouAlgo} testID="faltou-algo-lista" style={empilha ? { ...comum, flexBasis: '100%' } : comum} />
      ) : null}
    </View>
  );
}

const estilos = StyleSheet.create({
  linha: { flexDirection: 'row', flexWrap: 'wrap', gap: tokens.espaco.entreBotoes, marginTop: 16 },
});
