// Linha de um item na conferência da volta (feature 1.8; protótipo Rumo, tela 8; DESIGN.md 3.3 e 7.4):
// nome, quantidade, o estado (conferido, não conferido ou "secar ou lavar em casa", sempre com ícone e
// texto) e as duas alternâncias, "conferido" e "secar ou lavar em casa". O item que falta conferir leva
// a faixa de 4 `separei` à esquerda (destaque, E1-10). Sem mascote (nunca em linha de lista, DESIGN.md 8).
import { StyleSheet, View } from 'react-native';

import { Alternancia, Faixa, LinhaEstado, Mensagem, Texto } from '../componentes';
import type { ItemGravado } from '../lista/conversao';
import { quantidadeDoItem } from '../lista/modelo';
import { HORARIOS } from '../lembretes/configuracao';
import { t } from '../textos';
import { tokens, useTema } from '../tema';
import { nomeFaladoNaVolta } from './falas';
import { estadoNaTela } from './modelo';

type Props = {
  item: ItemGravado;
  aoConferir: () => void;
  aoSecar: () => void;
};

export function LinhaDaVolta({ item, aoConferir, aoSecar }: Props) {
  const { cores } = useTema();
  const estado = estadoNaTela(item.estado.returnState);
  const quantidade = quantidadeDoItem(item);
  const id = `volta-item-${item.catalogKey ?? item.id}`;
  return (
    <View testID={id} style={[estilos.item, { backgroundColor: cores.superficie }]}>
      {estado === 'naoConferido' ? <Faixa cor="separei" /> : null}
      <View style={estilos.texto}>
        <View accessible accessibilityLabel={nomeFaladoNaVolta(item.nome, quantidade, item.estado.returnState)} style={estilos.nome}>
          <Texto uso="itemNome" semLeitura>
            {item.nome}
          </Texto>
          <View style={estilos.meta}>
            <Texto uso="secundario" cor="textoSuave" semLeitura>
              {quantidade}
            </Texto>
            <LinhaEstado estado={estado} />
          </View>
        </View>
        {/* "Lembrete em 2 dias": só com o sinal ligado, anunciado quando aparece (protótipo, tela 8). */}
        <Mensagem
          texto={estado === 'secar' ? t('mensagens.lembrete', { dias: HORARIOS.secarABarraca.diasDepoisDaVolta }) : null}
          testID={`${id}-lembrete`}
        />
      </View>
      <View style={estilos.botoes} accessibilityLabel={item.nome}>
        <Alternancia
          icone="conferido"
          ligado={estado === 'conferido'}
          falado={t('volta.alternarConferido', { nome: item.nome })}
          aoTocar={aoConferir}
          testID={`${id}-conferido`}
        />
        <Alternancia
          icone="secar"
          ligado={estado === 'secar'}
          falado={t('volta.alternarSecar', { nome: item.nome })}
          aoTocar={aoSecar}
          testID={`${id}-secar`}
        />
      </View>
    </View>
  );
}

const estilos = StyleSheet.create({
  item: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    alignItems: 'center',
    gap: 12,
    paddingVertical: 4,
    paddingHorizontal: 12,
    minHeight: tokens.alvo.item,
  },
  texto: { flexGrow: 1, flexShrink: 1, flexBasis: 0, minWidth: 120, minHeight: 52, justifyContent: 'center' },
  nome: { gap: 2 },
  meta: { flexDirection: 'row', flexWrap: 'wrap', alignItems: 'center', columnGap: 10, rowGap: 2 },
  botoes: { flexDirection: 'row', gap: 8, marginLeft: 'auto' },
});
