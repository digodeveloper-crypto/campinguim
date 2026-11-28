// A instância única da medição do app (SPEC, seção 12): o registrador da B6 sobre o banco local da B4.
// Regras puras, sem React: o provedor (ProvedorDaMedicao.tsx) só liga isto ao app.
//   - `criarMedicaoDoApp(ctx)` monta a medição real: hora do aparelho, id aleatório, `install_id`;
//   - `criarMedicaoAdiada()` é a medição que as telas pegam em `useMedicao()` desde o primeiro
//     instante: o banco abre em uma fração de segundo, e o evento registrado nesse meio-tempo
//     espera o banco e é guardado em seguida; se o banco não abre, o registro devolve
//     `{ ok: false, motivo: 'armazenamento' }`. Nada aqui lança erro: medir nunca derruba o app.
import { faixaDeValor } from '@campinguim/core/eventos';

import type { ContextoDeAcesso } from '../dados/acesso/contexto';
import { abrirArmazenamentoDoApp } from './armazenamentoDoApp';
import { criarMedicao, type Medicao, type ResultadoDoRegistro } from './registrador';

const SEM_ARMAZENAMENTO: ResultadoDoRegistro = { ok: false, motivo: 'armazenamento' };

export interface OpcoesDaMedicaoDoApp {
  /** Só para registro de desenvolvimento: recebe o nome do evento e os erros, nunca o valor recusado. */
  readonly aoRecusar?: (nome: string, erros: readonly string[]) => void;
  /** O relógio do aparelho; o teste injeta um. */
  readonly agora?: () => Date;
}

/** A medição do app sobre o banco local já aberto. Nada sai do aparelho: o envio é da feature 2.2. */
export async function criarMedicaoDoApp(ctx: ContextoDeAcesso, opcoes: OpcoesDaMedicaoDoApp = {}): Promise<Medicao> {
  const armazenamento = await abrirArmazenamentoDoApp(ctx);
  return criarMedicao({
    armazenamento,
    agora: opcoes.agora ?? (() => new Date()),
    gerarId: ctx.gerarId,
    ...(opcoes.aoRecusar ? { aoRecusar: opcoes.aoRecusar } : {}),
  });
}

/** Medição que ainda não tem banco: guarda o que for registrado até `ligar` chegar. */
export function criarMedicaoAdiada(): { medicao: Medicao; ligar: (real: Medicao | null) => void } {
  let ligar!: (real: Medicao | null) => void;
  const pronta = new Promise<Medicao | null>((resolver) => {
    ligar = resolver;
  });
  const medicao: Medicao = {
    async registrar(nome, propriedades) {
      try {
        const real = await pronta;
        return real ? await real.registrar(nome, propriedades) : SEM_ARMAZENAMENTO;
      } catch {
        return SEM_ARMAZENAMENTO;
      }
    },
    faixaDe: (centavos) => faixaDeValor(centavos),
    async contarPendentes() {
      try {
        const real = await pronta;
        return real ? await real.contarPendentes() : 0;
      } catch {
        return 0;
      }
    },
  };
  return { medicao, ligar };
}

/** A medição de quem chama `useMedicao()` fora do provedor (teste de tela, galeria): não guarda nada. */
export const MEDICAO_VAZIA: Medicao = {
  registrar: () => Promise.resolve(SEM_ARMAZENAMENTO),
  faixaDe: (centavos) => faixaDeValor(centavos),
  contarPendentes: () => Promise.resolve(0),
};
