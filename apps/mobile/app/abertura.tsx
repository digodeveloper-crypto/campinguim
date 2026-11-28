import { useRouter } from 'expo-router';
import { useState } from 'react';
import { StyleSheet, View } from 'react-native';
import Svg, { Line } from 'react-native-svg';

import { Botao, Mascote, Rodape, Tela, Texto } from '../src/componentes';
import { NOMES_PARADAS, PARADAS } from '../src/componentes/estados';
import { gravarEstado } from '../src/dados/acesso/local';
import { useBanco } from '../src/dados/ProvedorDoBanco';
import { textos } from '../src/textos';
import { useTema } from '../src/tema';
import { CHAVE_ABERTURA_VISTA } from '../src/viagens/navegacao';

// Abertura (protótipo Rumo, tela 1; SPEC §7, etapa 1, item 1): mascote e botão único de começar,
// só na primeira vez. Sem pedido de conta nem de permissão (E1-01, RET-03).
// Um mascote nesta tela: o principal, de 176, sobre as curvas de nível.
export default function Abertura() {
  const router = useRouter();
  const banco = useBanco();
  const [indo, setIndo] = useState(false);

  async function comecar() {
    setIndo(true);
    // A marca de "já vi a abertura" fica só neste aparelho. Se não gravar, a abertura volta na
    // próxima vez; a pessoa segue para a viagem do mesmo jeito.
    if (banco.estado === 'pronto') {
      await gravarEstado(banco.banco.ctx, CHAVE_ABERTURA_VISTA, '1').catch((erro: unknown) => {
        console.error(`[campinguim:viagens] abertura não marcada: ${erro instanceof Error ? erro.message : String(erro)}`);
      });
    }
    router.replace('/viagem/nova');
  }

  return (
    <Tela
      testID="abertura"
      curvas="forte"
      rodape={<Rodape acoes={<Botao texto={textos.acoes.comecar} aoTocar={() => void comecar()} desativado={indo} testID="comecar" />} />}
    >
      <View style={estilos.abertura}>
        {/* Envolto para ficar ao centro também no escuro, onde o papel de apoio se alinha ao início. */}
        <View>
          <Mascote arte="principal" largura={176} testID="abertura-mascote" />
        </View>
        <Texto uso="letreiro" titulo style={[estilos.centro, estilos.marca]}>
          {textos.app.nome}
        </Texto>
        <Texto uso="fraseAbertura" style={[estilos.centro, estilos.frase]}>
          {textos.abertura.frase}
        </Texto>
        <PreviaDaRota />
        <Texto uso="secundario" cor="textoSuave" style={[estilos.centro, estilos.nota]}>
          {textos.abertura.semCadastro}
        </Texto>
      </View>
    </Tela>
  );
}

/** As cinco paradas, só para ler (rota-previa do protótipo). Some com letra de 130 % ou mais (DESIGN.md 4.4). */
function PreviaDaRota() {
  const { cores, faixa } = useTema();
  if (faixa >= 130) return null;
  return (
    <View style={estilos.previa} accessible accessibilityLabel={textos.abertura.rota} testID="abertura-rota">
      <View style={estilos.tracado} pointerEvents="none">
        <Svg width="100%" height={2}>
          <Line x1="0" y1="1" x2="100%" y2="1" stroke={cores.texto} strokeWidth={1.5} strokeDasharray="2 6" />
        </Svg>
      </View>
      {PARADAS.map((p) => (
        <View key={p} style={estilos.parada}>
          <View style={[estilos.ponto, { borderColor: cores.texto, backgroundColor: cores.fundo }]} />
          <Texto uso="rotaNome" cor="textoSuave" semLeitura style={estilos.centro}>
            {NOMES_PARADAS[p]}
          </Texto>
        </View>
      ))}
    </View>
  );
}

const estilos = StyleSheet.create({
  abertura: { alignItems: 'center', paddingTop: 24 },
  centro: { textAlign: 'center' },
  marca: { marginTop: 8 },
  frase: { marginTop: 12, maxWidth: 352 },
  nota: { marginTop: 12 },
  previa: { flexDirection: 'row', justifyContent: 'space-between', alignSelf: 'stretch', marginTop: 28 },
  tracado: { position: 'absolute', left: 32, right: 32, top: 5, height: 2 },
  parada: { width: 64, alignItems: 'center', gap: 8 },
  ponto: { width: 12, height: 12, borderRadius: 6, borderWidth: 1.5 },
});
