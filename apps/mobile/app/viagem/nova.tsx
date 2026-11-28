import { useCanGoBack, useRouter } from 'expo-router';

import { useBanco } from '../../src/dados/ProvedorDoBanco';
import { useMedicao } from '../../src/medicao/ProvedorDaMedicao';
import { textos } from '../../src/textos';
import { FormularioDaViagem } from '../../src/viagens/FormularioDaViagem';
import { RESPOSTAS_PADRAO, type RespostasDaViagem } from '../../src/viagens/formulario';
import { gravarNovaViagem } from '../../src/viagens/gravar';

// Nova viagem (protótipo Rumo, tela 2; E1-01, E1-13, RET-02). Sem conta e sem pedido de permissão:
// a viagem fica no aparelho e, se tiver data, a 1.6 assume pelo `aoCriarViagemComData`.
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
    const r = await gravarNovaViagem(ctx, respostas, { medicao });
    if (!r.ok) return r.erros;
    router.replace(`/viagem/${r.viagem.tripId}`);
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
