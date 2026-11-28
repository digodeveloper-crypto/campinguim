import { router, useLocalSearchParams } from 'expo-router';
import { StyleSheet, View } from 'react-native';

import { CabecalhoEtapa, Divisoria, Folha, marcaDaEtapa, MensagemErro, Rota, Tela, Texto } from '../../../src/componentes';
import type { Clima, TipoDeViagem } from '../../../src/dados/valores';
import { t, textos } from '../../../src/textos';
import { NOME_DO_CLIMA, NOME_DO_TIPO, subtituloDaViagem, textoDasDatas } from '../../../src/viagens/descricao';
import { useViagem, type ViagemCompleta } from '../../../src/viagens/ganchos';

// A viagem (parada 1, Preparar). Na 1.1 mostra a viagem gravada e as respostas; a lista entra aqui
// com a 1.2 (gerar a lista), que também edita as respostas pelo mesmo formulário da nova viagem.
// "Voltar" leva ao Início (também quando o app abriu direto nesta viagem; decisão P1).
// Um mascote nesta tela: o da parada atual na rota.
export default function TelaDaViagem() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const leitura = useViagem(id);
  const voltar = () => (router.canGoBack() ? router.back() : router.replace('/inicio'));

  if (leitura.estado === 'carregando') return <Tela testID="viagem-carregando">{null}</Tela>;
  if (leitura.estado === 'erro' || !leitura.dados) {
    const naoExiste = leitura.estado === 'pronto';
    return (
      <Tela testID="viagem-erro">
        <CabecalhoEtapa marca={marcaDaEtapa({ parada: 'preparar' })} titulo={textos.app.nome} aoVoltar={voltar} />
        <View style={estilos.bloco}>
          {naoExiste ? (
            <MensagemErro mensagem={textos.viagem.naoEncontrada} acao={textos.acoes.verViagens} aoAgir={() => router.replace('/inicio')} />
          ) : (
            <MensagemErro mensagem={textos.estadosGerais.erro} acao={textos.acoes.tentarDeNovo} aoAgir={leitura.recarregar} testID="viagem-erro-mensagem" />
          )}
        </View>
      </Tela>
    );
  }

  const { viagem } = leitura.dados;
  return (
    <Tela testID="viagem">
      <Rota atual="preparar" />
      <CabecalhoEtapa marca={marcaDaEtapa({ parada: 'preparar' })} titulo={viagem.name ?? textos.viagem.nomeSemData} subtitulo={subtituloDaViagem(viagem)} aoVoltar={voltar} />
      <Respostas dados={leitura.dados} />
    </Tela>
  );
}

/** As respostas gravadas, uma por linha (o que a 1.2 usa para gerar a lista). */
function Respostas({ dados }: { dados: ViagemCompleta }) {
  const { viagem, familia, pessoas } = dados;
  const c = textos.campos;
  const conta = (faixa: string) => pessoas.filter((p) => p.age_band === faixa).length;
  const linhas: [string, string, string][] = [
    ['tipo', c.tipo, viagem.kind ? NOME_DO_TIPO[viagem.kind as TipoDeViagem] : ''],
    ['datas', textos.viagem.datas, textoDasDatas(viagem)],
    ['adultos', c.adultos, String(conta('adult'))],
    ['adolescentes', c.adolescentes, String(conta('teen'))],
    ['criancas', c.criancas, String(conta('child'))],
    ['menores-de-5', c.menoresDe5, String(conta('toddler'))],
    ['pets', c.pets, String(familia?.pets ?? 0)],
    ['clima', c.clima, viagem.climate ? NOME_DO_CLIMA[viagem.climate as Clima] : ''],
    ['chuva', c.chuva, viagem.rain === 1 ? textos.opcoes.sim : textos.opcoes.nao],
  ];
  return (
    <View style={estilos.bloco}>
      <Texto uso="rotulo" cor="textoSuave" titulo style={estilos.rotulo}>
        {textos.viagem.respostas}
      </Texto>
      <Folha testID="viagem-respostas">
        {linhas.map(([chave, rotulo, valor], i) => (
          <View key={chave}>
            {i > 0 ? <Divisoria /> : null}
            <View style={estilos.linha} accessible accessibilityLabel={t('viagem.respostaAria', { campo: rotulo, valor })} testID={`resposta-${chave}`}>
              <Texto uso="linhaNome" semLeitura style={estilos.nome}>
                {rotulo}
              </Texto>
              <Texto semLeitura style={estilos.valor}>
                {valor}
              </Texto>
            </View>
          </View>
        ))}
      </Folha>
    </View>
  );
}

const estilos = StyleSheet.create({
  bloco: { marginTop: 16 },
  rotulo: { marginBottom: 8 },
  linha: { flexDirection: 'row', flexWrap: 'wrap', alignItems: 'center', alignContent: 'center', justifyContent: 'space-between', columnGap: 12, minHeight: 56, paddingVertical: 8, paddingHorizontal: 12 },
  nome: { flexShrink: 1 },
  valor: { flexShrink: 1, textAlign: 'right', marginLeft: 'auto' },
});
