import { useCanGoBack, useRouter } from 'expo-router';

import { useBanco } from '../../src/dados/ProvedorDoBanco';
import { sistemaDoAparelho } from '../../src/lembretes/avisosDoSistema';
import { semFalhar } from '../../src/lembretes/motor';
import { precisaExplicarPermissao } from '../../src/lembretes/permissao';
import { useMedicao } from '../../src/medicao/ProvedorDaMedicao';
import { textos } from '../../src/textos';
import { FormularioDaViagem } from '../../src/viagens/FormularioDaViagem';
import { RESPOSTAS_PADRAO, type RespostasDaViagem } from '../../src/viagens/formulario';
import { aoCriarViagemComData } from '../../src/viagens/aoCriarViagemComData';
import { gravarNovaViagem } from '../../src/viagens/gravar';

// Nova viagem (protótipo Rumo, tela 2; E1-01, E1-13, RET-02). Sem conta e sem pedido de permissão:
// a viagem fica no aparelho e, se tiver data, a 1.6 assume pelo `aoCriarViagemComData` (lembretes e,
// na primeira viagem com data, a tela que explica a permissão antes do pedido do sistema).
export default function NovaViagem() {
  const router = useRouter();
  const banco = useBanco();
  const medicao = useMedicao();
  // Do Início há para onde voltar; da primeira nova viagem (depois da abertura), não.
  const podeVoltar = useCanGoBack();

  async function aoEnviar(respostas: RespostasDaViagem) {
    // O banco abre em uma fração de segundo; se ainda não abriu ou falhou, a tela mostra o erro
    // com "Tentar de novo".
    if (banco.estado !== 'pronto') throw new Error(`banco ${banco.estado}`);
    const ctx = banco.banco.ctx;
    // Com data, a 1.6 agenda os lembretes e, na primeira viagem com data, a explicação da permissão
    // vem antes da lista (RET-03). Sem data, nada disso acontece (RET-02).
    const lembretes = { ctx, sistema: sistemaDoAparelho };
    let comData = false;
    const r = await gravarNovaViagem(ctx, respostas, {
      medicao,
      aoCriarViagemComData: (tripId) => {
        comData = true;
        return aoCriarViagemComData(tripId, lembretes);
      },
    });
    if (!r.ok) return r.erros;
    const explicar = comData && (await semFalhar(() => precisaExplicarPermissao(lembretes))) === true;
    router.replace(explicar ? `/viagem/${r.viagem.tripId}/permissao` : `/viagem/${r.viagem.tripId}`);
    return null;
  }

  return (
    <FormularioDaViagem
      valoresIniciais={RESPOSTAS_PADRAO}
      titulo={textos.criarViagem.titulo}
      subtitulo={textos.criarViagem.intro}
      acao={textos.acoes.gerarLista}
      aoEnviar={aoEnviar}
      aoVoltar={podeVoltar ? () => router.back() : undefined}
      testID="nova-viagem"
    />
  );
}
