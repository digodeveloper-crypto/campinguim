// O ponto de ligação do "Vou sair" na tela Lista (feature 1.5; PRD E1-06; decisões P14 e P30).
// Com pendências (item fora do carro ou tarefa da véspera por fazer), abre o aviso de saída. Sem
// nenhuma, confirma direto, sem a tela (D4), e a lista só relê o estado novo da viagem.
// Só aparece com a lista pronta e a viagem em `packing`; depois de sair, a lista mostra "Saída
// confirmada." no lugar. Sem mascote: o da tela é o da rota.
import { useRouter } from 'expo-router';
import { useRef } from 'react';

import { Botao, Mensagem } from '../../componentes';
import { useBanco } from '../../dados/ProvedorDoBanco';
import { sistemaDoAparelho } from '../../lembretes/avisosDoSistema';
import { useMedicao } from '../../medicao/ProvedorDaMedicao';
import { textos } from '../../textos';
import type { DadosDaLista } from '../leitura';
import { confirmarSaida } from './confirmar';
import { montarAviso } from './regra';

type Props = {
  dados: Pick<DadosDaLista, 'viagem' | 'secoes' | 'tarefas'>;
  /** Depois de confirmar sem a tela: a lista relê a viagem (que agora saiu). */
  aoConfirmar: () => void;
};

export function BotaoVouSair({ dados, aoConfirmar }: Props) {
  const router = useRouter();
  const banco = useBanco();
  const medicao = useMedicao();
  const ctx = banco.estado === 'pronto' ? banco.banco.ctx : null;
  const confirmando = useRef(false);
  const { viagem } = dados;
  if (viagem.status !== 'packing') return null;

  const tocar = () => {
    const aviso = montarAviso(dados.secoes, dados.tarefas);
    if (!aviso.semPendencia) {
      router.push(`/viagem/${viagem.id}/saida`);
      return;
    }
    if (!ctx || confirmando.current) return;
    confirmando.current = true;
    confirmarSaida(ctx, viagem.id, medicao, aviso.contagem.foraDoCarro, { sistema: sistemaDoAparelho })
      .catch((erro: unknown) => {
        console.error(`[campinguim:saida] erro ao confirmar: ${erro instanceof Error ? erro.message : String(erro)}`);
      })
      .finally(() => {
        confirmando.current = false;
        aoConfirmar();
      });
  };

  return <Botao texto={textos.acoes.vouSair} icone="carro" aoTocar={tocar} testID="vou-sair" />;
}

/** "Saída confirmada." na lista de uma viagem que já saiu (região anunciada; sem texto, não ocupa espaço). */
export function SaidaConfirmada({ status }: { status: string | null }) {
  return <Mensagem texto={status === 'traveling' ? textos.avisoDeSaida.saidaConfirmada : null} testID="saida-confirmada" />;
}
