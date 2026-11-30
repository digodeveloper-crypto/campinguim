// Bloco do Início da 1.10 (PRD E1-12; decisões P1, P18 e P44 D1/D5): "Repetir a última" (só quando existe
// viagem concluída) e a entrada dos modelos salvos. Um toque cria a viagem nova e abre o resumo do que mudou.
// Sem mascote; composto com as peças da B2 (P3: tela sem protótipo).
import { useRouter } from 'expo-router';
import { useState } from 'react';
import { StyleSheet, View } from 'react-native';

import { Botao, Discreto, Mensagem, Texto } from '../componentes';
import { t, textos } from '../textos';
import { useRepetirNoInicio } from './ganchos';

export function SecaoRepetir() {
  const router = useRouter();
  const { leitura, repetir, ocupado } = useRepetirNoInicio();
  const [mensagem, setMensagem] = useState<string | null>(null);
  if (leitura.estado !== 'pronto') return null;
  const { ultima } = leitura.dados;

  const aoRepetir = async () => {
    setMensagem(textos.novaViagem.criando);
    const r = await repetir();
    if (r === null) return; // um toque anterior ainda está criando
    if (r === 'erro') return setMensagem(textos.novaViagem.erroAoCriar);
    if (!r.ok) return setMensagem(r.motivo === 'sem_anterior' ? textos.novaViagem.semAnterior : textos.novaViagem.erroAoCriar);
    setMensagem(null);
    router.push(`/viagem/repetir?id=${r.viagem.tripId}`);
  };

  return (
    <View style={estilos.bloco} testID="inicio-repetir">
      {ultima ? (
        <>
          <Botao
            texto={textos.novaViagem.repetirAUltima}
            tipo="secundario"
            falado={t('novaViagem.repetirAria', { nome: ultima.name ?? textos.viagem.nomeSemData })}
            desativado={ocupado}
            aoTocar={() => void aoRepetir()}
            testID="repetir-a-ultima"
          />
          <Texto uso="secundario" cor="textoSuave" style={estilos.ultima} testID="repetir-ultima-nome">
            {t('novaViagem.ultima', { nome: ultima.name ?? textos.viagem.nomeSemData })}
          </Texto>
        </>
      ) : null}
      <View style={estilos.modelos}>
        <Discreto texto={textos.novaViagem.modelosSalvos} aoTocar={() => router.push('/modelos')} testID="abrir-modelos" />
      </View>
      <Mensagem texto={mensagem} testID="repetir-mensagem" />
    </View>
  );
}

const estilos = StyleSheet.create({
  bloco: { marginTop: 16 },
  ultima: { marginTop: 6 },
  modelos: { alignItems: 'flex-start', marginTop: 4 },
});
