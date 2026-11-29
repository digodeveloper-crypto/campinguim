import { useLocalSearchParams, useRouter } from 'expo-router';
import { useState } from 'react';
import { View } from 'react-native';

import { CampoTexto, MensagemErro, Tela, Texto } from '../../../src/componentes';
import { config } from '../../../src/config';
import { useBanco } from '../../../src/dados/ProvedorDoBanco';
import { sistemaDoAparelho } from '../../../src/lembretes/avisosDoSistema';
import { reagendarLembretesDaViagem, semFalhar } from '../../../src/lembretes/motor';
import { precisaExplicarPermissao } from '../../../src/lembretes/permissao';
import { guardarMudanca } from '../../../src/lista/modelo';
import { useMedicao } from '../../../src/medicao/ProvedorDaMedicao';
import { salvarRespostas } from '../../../src/lista/respostas';
import { textos } from '../../../src/textos';
import { FormularioDaViagem } from '../../../src/viagens/FormularioDaViagem';
import { respostasDaViagem, type RespostasDaViagem } from '../../../src/viagens/formulario';
import { useViagem, type ViagemCompleta } from '../../../src/viagens/ganchos';

// Editar as respostas da viagem (feature 1.2; PRD E1-02; sem protótipo, decisão P3: o formulário da
// tela 2 com as respostas gravadas). Inclui o nome da viagem (R2). Salvar grava as respostas,
// recalcula a lista e volta a ela, que anuncia "N entraram, M saíram". Mudar a data reagenda os
// lembretes (1.6, SPEC §10); a primeira data da viagem abre antes a explicação da permissão (RET-03).
// Um mascote nesta tela: o da parada atual na rota do formulário.
export default function EditarRespostas() {
  const router = useRouter();
  const { id } = useLocalSearchParams<{ id: string }>();
  const leitura = useViagem(id);
  const voltar = () => (router.canGoBack() ? router.back() : router.replace(`/viagem/${id ?? ''}`));

  if (leitura.estado === 'carregando') return <Tela testID="editar-carregando">{null}</Tela>;
  if (leitura.estado === 'erro' || !leitura.dados) {
    return (
      <Tela testID="editar-erro">
        <MensagemErro
          mensagem={leitura.estado === 'pronto' ? textos.viagem.naoEncontrada : textos.estadosGerais.erro}
          acao={textos.acoes.verViagens}
          aoAgir={() => router.replace('/inicio')}
        />
      </Tela>
    );
  }
  return <Formulario dados={leitura.dados} aoVoltar={voltar} />;
}

function Formulario({ dados, aoVoltar }: { dados: ViagemCompleta; aoVoltar: () => void }) {
  const router = useRouter();
  const banco = useBanco();
  const medicao = useMedicao();
  const { viagem, familia, pessoas } = dados;
  const [nome, setNome] = useState(viagem.name ?? '');

  async function aoEnviar(respostas: RespostasDaViagem) {
    if (banco.estado !== 'pronto') throw new Error(`banco ${banco.estado}`);
    const ctx = banco.banco.ctx;
    const inicio = Date.now();
    const r = await salvarRespostas(ctx, viagem.id, respostas, nome, { medicao });
    if (!r.ok) return r.erros;
    // Tempo de gravar e recalcular (NF-04, até 1 s), lido no registro do emulador.
    if (config.ambiente === 'local') console.info(`[campinguim:lista] respostas salvas e lista recalculada em ${String(Date.now() - inicio)} ms`);
    guardarMudanca(viagem.id, r.mudanca);
    const lembretes = { ctx, sistema: sistemaDoAparelho };
    await semFalhar(() => reagendarLembretesDaViagem(lembretes, viagem.id));
    if (respostas.dataDeIda.trim() !== '' && (await semFalhar(() => precisaExplicarPermissao(lembretes)))) {
      router.replace(`/viagem/${viagem.id}/permissao?depois=voltar`);
      return null;
    }
    aoVoltar();
    return null;
  }

  return (
    <FormularioDaViagem
      valoresIniciais={respostasDaViagem(viagem, familia, pessoas)}
      titulo={textos.editarRespostas.titulo}
      subtitulo={textos.editarRespostas.intro}
      acao={textos.editarRespostas.salvar}
      aoEnviar={aoEnviar}
      aoVoltar={aoVoltar}
      testID="editar-respostas-tela"
      topo={
        <View>
          <CampoTexto rotulo={textos.editarRespostas.nome} valor={nome} aoMudar={setNome} opcional testID="nome-da-viagem" />
          <Texto uso="secundario" cor="textoSuave" style={{ marginTop: 6 }}>
            {textos.editarRespostas.nomeDica}
          </Texto>
        </View>
      }
    />
  );
}
