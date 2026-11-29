// Seção "Removidos da lista" no fim da tela Lista (feature 1.3; PRD E1-04: "o item pode ser restaurado";
// decisão P12). Cada item removido tem a ação "Restaurar", que o traz de volta para a categoria dele.
// Sem mascote (nunca em linha de lista). A mensagem "Item restaurado." fica numa região anunciada.
import { useState } from 'react';
import { StyleSheet, View } from 'react-native';

import { Discreto, Divisoria, Folha, Mensagem, Texto } from '../../componentes';
import { useBanco } from '../../dados/ProvedorDoBanco';
import { useReavaliarLembretes } from '../../lembretes/ganchos';
import { t, textos } from '../../textos';
import type { ItemGravado } from '../conversao';
import { nomeDaCategoria } from '../modelo';
import { restaurarNaLista } from './operacoes';

type Props = {
  /** Itens removidos pela pessoa, na ordem em que a tela os mostra. */
  itens: readonly ItemGravado[];
  /** Chamado depois de gravar a restauração, para a lista reler o banco. */
  aoRestaurar: () => void;
  /** A viagem dos itens: os lembretes dela são reavaliados depois de restaurar (1.6). */
  tripId: string;
};

export function SecaoRemovidos({ tripId, itens, aoRestaurar }: Props) {
  const banco = useBanco();
  const reavaliarLembretes = useReavaliarLembretes(tripId);
  const [aviso, setAviso] = useState<string | null>(null);

  async function restaurar(item: ItemGravado) {
    if (banco.estado !== 'pronto') return;
    try {
      const r = await restaurarNaLista(banco.banco.ctx, item.id, { depois: reavaliarLembretes });
      setAviso(r.ok ? textos.removidos.restaurado : r.erro);
    } catch (erro) {
      console.error(`[campinguim:lista] erro ao restaurar: ${erro instanceof Error ? erro.message : String(erro)}`);
      setAviso(textos.item.erroAoGravar);
    }
    aoRestaurar();
  }

  return (
    <View testID="lista-removidos">
      {itens.length > 0 ? (
        <View style={estilos.bloco}>
          <Texto uso="rotulo" cor="textoSuave" titulo style={estilos.rotulo}>
            {textos.removidos.titulo}
          </Texto>
          <Folha>
            {itens.map((item, i) => (
              <View key={item.id}>
                {i > 0 ? <Divisoria /> : null}
                <View style={estilos.linha} testID={`removido-${item.catalogKey ?? item.id}`}>
                  <View style={estilos.texto}>
                    <Texto uso="itemNome">{item.nome}</Texto>
                    <Texto uso="secundario" cor="textoSuave">
                      {nomeDaCategoria(item.categoria)}
                    </Texto>
                  </View>
                  <Discreto
                    texto={textos.removidos.restaurar}
                    falado={t('removidos.restaurarAria', { nome: item.nome })}
                    aoTocar={() => void restaurar(item)}
                    testID={`restaurar-${item.catalogKey ?? item.id}`}
                  />
                </View>
              </View>
            ))}
          </Folha>
        </View>
      ) : null}
      <Mensagem texto={aviso} testID="removidos-aviso" />
    </View>
  );
}

const estilos = StyleSheet.create({
  bloco: { marginTop: 16 },
  rotulo: { marginBottom: 8 },
  linha: { flexDirection: 'row', flexWrap: 'wrap', alignItems: 'center', columnGap: 12, minHeight: 64, paddingVertical: 6, paddingHorizontal: 12 },
  texto: { flexGrow: 1, flexShrink: 1, flexBasis: 160, minWidth: 0 },
});
