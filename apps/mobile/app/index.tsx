import { useRootNavigationState, useRouter } from 'expo-router';
import { useEffect, useRef, useState } from 'react';
import { StyleSheet, View } from 'react-native';

import { MensagemErro } from '../src/componentes';
import { lerEstado } from '../src/dados/acesso/local';
import { listarViagens } from '../src/dados/acesso/viagens';
import { useBanco } from '../src/dados/ProvedorDoBanco';
import { textos } from '../src/textos';
import { tokens, useTema } from '../src/tema';
import { CHAVE_ABERTURA_VISTA, type DestinoDaRaiz, destinoDaRaiz, passosDaRaiz } from '../src/viagens/navegacao';

// Raiz do app (feature 1.1; SPEC §7 "Mapa do app", NF-05; decisão P1): decide para onde o app abre
// e sai do caminho. Enquanto o banco abre (uma fração de segundo), só o fundo.
// Navega pelo roteador desta árvore (`useRouter`) e só depois que o navegador montou: quando o
// Android recria a tela (por exemplo, ao mudar a letra do sistema com o app aberto), o roteador
// global ainda não está ligado e a raiz caía em "Algo não deu certo" (1.1-FIX).
export default function Raiz() {
  const { cores } = useTema();
  const banco = useBanco();
  const roteador = useRouter();
  const navegadorMontado = Boolean(useRootNavigationState()?.key);
  const [destino, setDestino] = useState<DestinoDaRaiz | null>(null);
  const [falhou, setFalhou] = useState(false);
  const navegou = useRef(false);
  const ctx = banco.estado === 'pronto' ? banco.banco.ctx : null;

  useEffect(() => {
    if (!ctx) return;
    let vivo = true;
    Promise.all([listarViagens(ctx), lerEstado(ctx, CHAVE_ABERTURA_VISTA)])
      .then(([viagens, vista]) => {
        if (vivo) setDestino(destinoDaRaiz(viagens, vista !== null));
      })
      .catch((erro: unknown) => {
        console.error(`[campinguim:viagens] erro na abertura: ${erro instanceof Error ? erro.message : String(erro)}`);
        if (vivo) setFalhou(true);
      });
    return () => {
      vivo = false;
    };
  }, [ctx]);

  useEffect(() => {
    // Uma vez só: o roteador pode trocar de identidade sem que o destino mude.
    if (!destino || !navegadorMontado || navegou.current) return;
    navegou.current = true;
    for (const passo of passosDaRaiz(destino)) roteador[passo.acao](passo.href);
  }, [destino, navegadorMontado, roteador]);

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
