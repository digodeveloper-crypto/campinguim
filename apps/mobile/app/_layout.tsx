import { useFonts } from 'expo-font';
import { Stack } from 'expo-router';
import { StatusBar } from 'expo-status-bar';
import { StyleSheet, View } from 'react-native';

import { ProvedorDoBanco } from '../src/dados/ProvedorDoBanco';
import { mostrarAvisosComOAppAberto } from '../src/lembretes/avisosDoSistema';
import { origemDaAberturaPeloAviso, useAbrirTelaDoAviso, useLembretesEmDia } from '../src/lembretes/ganchos';
import { ProvedorDaMedicao } from '../src/medicao/ProvedorDaMedicao';
import { FONTES, TemaProvedor, useTema } from '../src/tema';

// Lembretes locais (1.6): o aviso que chega com o app aberto também aparece.
mostrarAvisosComOAppAberto();

function Pilha({ pronta }: { pronta: boolean }) {
  const { cores, escuro } = useTema();
  // Lembretes (1.6): avisos do sistema em dia com as viagens; tocar no aviso abre a viagem.
  useLembretesEmDia();
  useAbrirTelaDoAviso();
  return (
    <>
      {/* Ícones da barra de status legíveis no tema do aparelho (T9), também antes da primeira tela. */}
      <StatusBar style={escuro ? 'light' : 'dark'} />
      <Stack screenOptions={{ headerShown: false, contentStyle: { backgroundColor: cores.fundo } }} />
      {/* Até a fonte chegar, só o fundo. A navegação já fica montada para o link de abertura achar a tela. */}
      {pronta ? null : <View style={[StyleSheet.absoluteFill, { backgroundColor: cores.fundo }]} />}
    </>
  );
}

export default function Layout() {
  // Archivo embutida (DESIGN.md 4.1). Se a fonte falhar, o app abre com a fonte do sistema.
  const [carregadas, erro] = useFonts(FONTES);
  return (
    <ProvedorDoBanco>
      {/* A abertura por um lembrete conta com a origem `notification` (1.6 entrega à 1.11). */}
      <ProvedorDaMedicao origemDaAbertura={origemDaAberturaPeloAviso}>
        <TemaProvedor fontesProntas={carregadas}>
          <Pilha pronta={carregadas || Boolean(erro)} />
        </TemaProvedor>
      </ProvedorDaMedicao>
    </ProvedorDoBanco>
  );
}
