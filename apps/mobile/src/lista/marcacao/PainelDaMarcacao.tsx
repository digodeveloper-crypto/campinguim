// Progresso total e filtros da lista (feature 1.4; protótipo Rumo, tela 4; DESIGN.md 7.4): o número
// grande "x de y no carro", o que falta, a régua (cheia em `carro`, vazia com borda `separei`) e os
// filtros. Sem mascote: o da tela é o da rota. Entra como filho de `BarraDaLista`.
import { StyleSheet, View } from 'react-native';

import { Filtro as BotaoFiltro, Regua, Texto } from '../../componentes';
import { t, textos } from '../../textos';
import { FILTROS, type Contagens, type Filtro } from './filtros';
import { progressoFalado, textoDoQueFalta } from './falas';
import type { Progresso } from './progresso';

const NOME_DO_FILTRO: Record<Filtro, string> = {
  todos: textos.filtros.todos,
  aSeparar: textos.filtros.aSeparar,
  separados: textos.filtros.separados,
  noCarro: textos.filtros.noCarro,
  comprar: textos.filtros.comprar,
};

type Props = {
  progresso: Progresso;
  contagens: Contagens;
  filtro: Filtro;
  aoFiltrar: (filtro: Filtro) => void;
  /** Estado da viagem: depois da saída a frase de progresso é a da estadia (P41). */
  status?: string | null;
  /** Volta concluída (1.8): a frase passa a ser a da volta (P45). */
  voltaConcluida?: boolean;
};

export function PainelDaMarcacao({ progresso, contagens, filtro, aoFiltrar, status = null, voltaConcluida = false }: Props) {
  return (
    <View>
      {/* Anunciado a cada mudança (região `polite`), como `aria-live` no protótipo. */}
      <View style={estilos.progresso} accessible accessibilityLiveRegion="polite" accessibilityLabel={progressoFalado(progresso, status, voltaConcluida)} testID="lista-progresso">
        <View style={estilos.numero}>
          <Texto uso="numeroProgresso" semLeitura testID="progresso-total">
            {t('lista.progressoNoCarro', { feitos: progresso.feitos, total: progresso.total })}
          </Texto>
          <Texto cor="textoSuave" semLeitura testID="progresso-faltam">
            {textoDoQueFalta(progresso, status, voltaConcluida)}
          </Texto>
        </View>
        <Regua feitos={progresso.feitos} total={progresso.total} />
      </View>

      <View style={estilos.bloco}>
        <Texto uso="rotulo" cor="textoSuave" titulo style={estilos.rotulo}>
          {textos.lista.mostrar}
        </Texto>
        <View style={estilos.filtros} testID="lista-filtros">
          {FILTROS.map((f) => (
            <BotaoFiltro
              key={f}
              texto={t('lista.filtro', { filtro: NOME_DO_FILTRO[f], n: contagens[f] })}
              falado={t('lista.filtroAria', { filtro: NOME_DO_FILTRO[f], n: contagens[f] })}
              ligado={filtro === f}
              // Tocar no filtro ligado volta a "todos" (protótipo Rumo, tela 4).
              aoTocar={() => aoFiltrar(filtro === f ? 'todos' : f)}
              testID={`filtro-${f}`}
            />
          ))}
        </View>
      </View>
    </View>
  );
}

const estilos = StyleSheet.create({
  progresso: { marginTop: 16 },
  numero: { flexDirection: 'row', flexWrap: 'wrap', alignItems: 'baseline', columnGap: 12, rowGap: 2 },
  bloco: { marginTop: 16 },
  rotulo: { marginBottom: 8 },
  filtros: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
});
