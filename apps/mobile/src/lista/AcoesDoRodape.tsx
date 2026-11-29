// As duas ações do rodapé da lista (1.2 e 1.3): "Adicionar item" e "Editar respostas". A 100 %, uma
// linha só, cada rótulo numa linha (padding menor e "Editar respostas", o rótulo mais largo, com um
// pouco mais de espaço). Com a letra grande (130 % ou mais) os dois botões empilham, cada um com o
// rótulo numa linha só e na altura do alvo mínimo, para o rodapé não passar de cerca de um sexto da
// tela a 200 % (QA da 1.3, rodada 1: o rodapé alto encurtava a área da lista).
import type { ViewStyle } from 'react-native';

import { Botao } from '../componentes';
import { tokens, useTema } from '../tema';
import { textos } from '../textos';

type Props = { aoAdicionar: () => void; aoEditarRespostas: () => void };

/** A partir daqui a letra é grande: os botões empilham. */
export const LETRA_QUE_EMPILHA = 1.15;

export function AcoesDoRodape({ aoAdicionar, aoEditarRespostas }: Props) {
  const { fator } = useTema();
  const empilha = fator >= LETRA_QUE_EMPILHA;
  const comum: ViewStyle = empilha ? { flexBasis: '100%', minHeight: tokens.alvo.minimo, paddingVertical: 0 } : { paddingHorizontal: 8, gap: 0 };
  return (
    <>
      <Botao tipo="secundario" texto={textos.adicionarItem.abrir} aoTocar={aoAdicionar} testID="adicionar-item" style={comum} />
      <Botao
        tipo="secundario"
        texto={textos.acoes.editarRespostas}
        aoTocar={aoEditarRespostas}
        testID="editar-respostas"
        style={empilha ? comum : { ...comum, flexGrow: 1.25 }}
      />
    </>
  );
}
