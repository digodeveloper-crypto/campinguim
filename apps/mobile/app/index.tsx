import { router } from 'expo-router';
import { useEffect, useState } from 'react';
import { StyleSheet, View } from 'react-native';

import { MensagemErro } from '../src/componentes';
import { lerEstado } from '../src/dados/acesso/local';
import { listarViagens } from '../src/dados/acesso/viagens';
import { useBanco } from '../src/dados/ProvedorDoBanco';
import { textos } from '../src/textos';
import { tokens, useTema } from '../src/tema';
import { CHAVE_ABERTURA_VISTA, destinoDaRaiz } from '../src/viagens/navegacao';

// Raiz do app (feature 1.1; SPEC §7 "Mapa do app", NF-05; decisão P1): decide para onde o app abre
// e sai do caminho. Enquanto o banco abre (uma fração de segundo), só o fundo.
export default function Raiz() {
  const { cores } = useTema();
  const banco = useBanco();
  const [falhou, setFalhou] = useState(false);
  const ctx = banco.estado === 'pronto' ? banco.banco.ctx : null;

  useEffect(() => {
    if (!ctx) return;
    let vivo = true;
    Promise.all([listarViagens(ctx), lerEstado(ctx, CHAVE_ABERTURA_VISTA)])
      .then(([viagens, vista]) => {
        if (!vivo) return;
        const destino = destinoDaRaiz(viagens, vista !== null);
        if (destino.tela === 'abertura') router.replace('/abertura');
        else if (destino.tela === 'nova') router.replace('/viagem/nova');
        else if (destino.tela === 'inicio') router.replace('/inicio');
        else {
          // Direto na viagem em andamento, com o Início por baixo: "Voltar" leva a ele.
          router.replace('/inicio');
          router.push(`/viagem/${destino.id}`);
        }
      })
      .catch((erro: unknown) => {
        console.error(`[campinguim:viagens] erro na abertura: ${erro instanceof Error ? erro.message : String(erro)}`);
        if (vivo) setFalhou(true);
      });
    return () => {
      vivo = false;
    };
  }, [ctx]);

  // O banco não abriu: não há o que tentar dentro do app (a abertura repete no próximo início).
  if (falhou || banco.estado === 'erro') {
    return (
      <View style={[estilos.erro, { backgroundColor: cores.fundo }]} testID="raiz-erro">
        <MensagemErro mensagem={textos.estadosGerais.erro} />
      </View>
    );
  }
  return <View style={[estilos.tela, { backgroundColor: cores.fundo }]} testID="raiz" />;
}

const estilos = StyleSheet.create({
  tela: { flex: 1 },
  erro: { flex: 1, justifyContent: 'center', padding: tokens.espaco.margemTela },
});
