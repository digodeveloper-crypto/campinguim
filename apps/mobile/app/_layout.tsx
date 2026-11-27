import { useFonts } from 'expo-font';
import { Stack } from 'expo-router';
import { StatusBar } from 'expo-status-bar';
import { StyleSheet, View } from 'react-native';

import { ProvedorDoBanco } from '../src/dados/ProvedorDoBanco';
import { ProvedorDaMedicao } from '../src/medicao/ProvedorDaMedicao';
import { FONTES, TemaProvedor, useTema } from '../src/tema';

function Pilha({ pronta }: { pronta: boolean }) {
  const { cores, escuro } = useTema();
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
      <ProvedorDaMedicao>
        <TemaProvedor fontesProntas={carregadas}>
          <Pilha pronta={carregadas || Boolean(erro)} />
        </TemaProvedor>
      </ProvedorDaMedicao>
    </ProvedorDoBanco>
  );
}
