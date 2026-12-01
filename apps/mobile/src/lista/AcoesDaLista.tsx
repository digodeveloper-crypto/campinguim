// As ações secundárias da lista (1.2, 1.3 e 1.7), no máximo DUAS (decisão P37): "Adicionar item" e
// "Editar respostas" enquanto a lista se monta; "Adicionar item" e "Faltou algo" depois da saída (quem
// escolhe é `acoesDaBarra`); com a volta concluída, "Adicionar item" e "Checklist da volta" (P45). Ficam na barra do alto, abaixo do progresso e dos filtros (decisão P33): o
// rodapé é da ação principal da etapa ("Vou sair" na 1.5, "Checklist da volta" na 1.8). Compactas: uma
// linha, rótulo numa linha só a 100 % (padding menor; o rótulo mais largo com um pouco mais de espaço) e
// na altura do alvo mínimo de 44 dp. Com a letra grande (115 % ou mais) os dois botões empilham, cada um
// com o rótulo numa linha só.
import { StyleSheet, View, type ViewStyle } from 'react-native';

import { Botao } from '../componentes';
import { tokens, useTema } from '../tema';
import { textos } from '../textos';
import { acoesDaBarra } from './acoesDaBarra';

type Props = {
  /** Estado da viagem (P6): decide quais duas ações aparecem. */
  status: string | null;
  aoAdicionar: () => void;
  aoEditarRespostas: () => void;
  /** "Faltou algo" (1.7): o ponto de entrada da tela "Durante a estadia". */
  aoFaltouAlgo: () => void;
  /** A volta já foi concluída (1.8): "Checklist da volta" no lugar de "Faltou algo" (P45). */
  voltaConcluida?: boolean;
  /** "Checklist da volta" (P45): reabre o checklist para rever o que ficou para secar. */
  aoAbrirVolta?: () => void;
};

/** A partir daqui a letra é grande: os botões empilham. */
export const LETRA_QUE_EMPILHA = 1.15;

export function AcoesDaLista({ status, aoAdicionar, aoEditarRespostas, aoFaltouAlgo, voltaConcluida = false, aoAbrirVolta }: Props) {
  const { fator } = useTema();
  const empilha = fator >= LETRA_QUE_EMPILHA;
  const comum: ViewStyle = { minHeight: tokens.alvo.minimo, paddingVertical: 0, paddingHorizontal: 8, gap: 0 };
  const acoes = acoesDaBarra(status, voltaConcluida);
  return (
    <View style={estilos.linha} testID="lista-acoes">
      {acoes.includes('adicionar') ? (
        <Botao tipo="secundario" texto={textos.adicionarItem.abrir} aoTocar={aoAdicionar} testID="adicionar-item" style={empilha ? { ...comum, flexBasis: '100%' } : comum} />
      ) : null}
      {acoes.includes('editar') ? (
        <Botao
          tipo="secundario"
          texto={textos.acoes.editarRespostas}
          aoTocar={aoEditarRespostas}
          testID="editar-respostas"
          style={empilha ? { ...comum, flexBasis: '100%' } : { ...comum, flexGrow: 1.25 }}
        />
      ) : null}
      {acoes.includes('faltou') ? (
        <Botao
          tipo="secundario"
          texto={textos.acoes.faltouAlgo}
          icone="faltou"
          aoTocar={aoFaltouAlgo}
          testID="faltou-algo-lista"
          style={empilha ? { ...comum, flexBasis: '100%' } : { ...comum, flexGrow: 1.25 }}
        />
      ) : null}
      {acoes.includes('volta') && aoAbrirVolta ? (
        <Botao
          tipo="secundario"
          texto={textos.volta.titulo}
          aoTocar={aoAbrirVolta}
          testID="checklist-volta-lista"
          style={empilha ? { ...comum, flexBasis: '100%' } : { ...comum, flexGrow: 1.25 }}
        />
      ) : null}
    </View>
  );
}

const estilos = StyleSheet.create({
  linha: { flexDirection: 'row', flexWrap: 'wrap', gap: tokens.espaco.entreBotoes, marginTop: 16 },
});
