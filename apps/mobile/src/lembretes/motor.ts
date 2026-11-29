// Motor dos lembretes locais (SPEC §10; PRD E1-08, RET-02, RET-04, NF-06): deixa o sistema de avisos
// do aparelho igual ao que as regras pedem para cada viagem. Agenda o que falta, troca o que mudou
// (data, número de itens a separar, nome) e cancela o que sobrou (data apagada, viagem apagada,
// lembretes desligados, nada mais a separar). Funciona sem internet: tudo é do aparelho.
//
// Quem chama:
//   - a nova viagem com data (1.1, `aoCriarViagemComData`) e "editar respostas" (1.2, mudança de data);
//   - a mudança de estado de item e a edição da lista (1.4 e 1.3), por `reavaliarLembretes`;
//   - os Ajustes (ligar e desligar);
//   - a raiz do app, ao abrir, ao voltar ao primeiro plano e ao ir para o segundo plano
//     (`useLembretesEmDia`), o que acerta o número de itens depois que a lista é gerada e mudada.
// Apagar a viagem: `cancelarLembretesDaViagem` (na 0.1.0 não há tela que apague viagem).
// Os ids são determinísticos (`<trip_id>:<kind>`), conferidos contra a lista de agendados do sistema;
// nada a mais é guardado no banco.
import type { ContextoDeAcesso } from '../dados/acesso/contexto';
import { gravarEstado, lerEstado } from '../dados/acesso/local';
import { listarViagens, obterViagem, type Viagem } from '../dados/acesso/viagens';
import { contarItensASeparar } from '../lista/gravar';
import { situacaoDaVolta } from '../volta/estado';
import { TENTATIVAS_DE_AGENDAR } from './configuracao';
import { lerDadosDoAviso, planejarLembretes, viagemDoId, type LembretePlanejado } from './regras';
import type { AvisoAgendado, SistemaDeAvisos } from './sistema';

export type DependenciasDoMotor = {
  ctx: ContextoDeAcesso;
  sistema: SistemaDeAvisos;
  /** Relógio do aparelho, em milissegundos. Os testes injetam. */
  agora?: () => number;
};

/** O que o motor fez numa passada. `faltando`: agendado, mas não apareceu na lista do sistema. */
export type ResultadoDosLembretes = { agendados: string[]; mantidos: string[]; cancelados: string[]; faltando: string[] };

/** Chave de `estado_local` da chave "lembretes de viagem" dos Ajustes ('1' ligado, '0' desligado). */
export const CHAVE_LEMBRETES_LIGADOS = 'lembretes_de_viagem';

/** Ligados por padrão: quem não mexeu nos Ajustes recebe os lembretes (E1-08 "pode ser desligada"). */
export async function lembretesLigados(ctx: ContextoDeAcesso): Promise<boolean> {
  return (await lerEstado(ctx, CHAVE_LEMBRETES_LIGADOS)) !== '0';
}

// Uma passada por vez: a raiz, a tela e os Ajustes podem pedir ao mesmo tempo.
let fila: Promise<unknown> = Promise.resolve();
function emFila<T>(fn: () => Promise<T>): Promise<T> {
  const vez = fila.then(fn, fn);
  fila = vez.catch(() => undefined);
  return vez;
}

async function planejarViagem(ctx: ContextoDeAcesso, viagem: Viagem, ligados: boolean, agora: number): Promise<LembretePlanejado[]> {
  if (!ligados || viagem.deleted_at !== null) return [];
  const itensASeparar = await contarItensASeparar(ctx, viagem.id);
  // A volta (1.8): "Antes de sair" precisa de data; "A barraca já secou?" vale também sem data.
  const volta = await situacaoDaVolta(ctx, viagem);
  return planejarLembretes({ viagem, itensASeparar, ligados, volta }, agora);
}

const igual = (agendado: AvisoAgendado, planejado: LembretePlanejado): boolean => {
  const dados = lerDadosDoAviso(agendado.dados);
  return dados !== null && dados.quando === planejado.quando && agendado.corpo === planejado.corpo && agendado.titulo === planejado.titulo;
};

/**
 * Deixa o sistema igual ao plano, só para os avisos do `escopo` (as viagens dadas, ou todos os do
 * motor). Depois de agendar, confere a lista de agendados e tenta de novo o que não apareceu.
 */
async function aplicar(
  sistema: SistemaDeAvisos,
  planejados: LembretePlanejado[],
  noEscopo: (tripId: string) => boolean,
  refazer = false,
): Promise<ResultadoDosLembretes> {
  const r: ResultadoDosLembretes = { agendados: [], mantidos: [], cancelados: [], faltando: [] };
  const plano = new Map(planejados.map((l) => [l.id, l]));
  const existentes = (await sistema.listarAgendados()).filter((a) => {
    const trip = viagemDoId(a.id);
    return trip !== null && noEscopo(trip);
  });

  const manter = new Set<string>();
  for (const a of existentes) {
    const p = plano.get(a.id);
    if (p && !refazer && igual(a, p)) {
      manter.add(a.id);
      r.mantidos.push(a.id);
    } else {
      await sistema.cancelar(a.id);
      if (!p) r.cancelados.push(a.id);
    }
  }

  let pendentes = planejados.filter((l) => !manter.has(l.id));
  for (let tentativa = 0; tentativa < TENTATIVAS_DE_AGENDAR && pendentes.length > 0; tentativa++) {
    for (const l of pendentes) await sistema.agendar(l);
    const noSistema = new Set((await sistema.listarAgendados()).map((a) => a.id));
    for (const l of pendentes) if (noSistema.has(l.id) && !r.agendados.includes(l.id)) r.agendados.push(l.id);
    pendentes = pendentes.filter((l) => !noSistema.has(l.id));
  }
  r.faltando = pendentes.map((l) => l.id);
  return r;
}

/** Agenda, troca e cancela os avisos de uma viagem. Viagem que não existe mais: cancela todos. */
export function reagendarLembretesDaViagem(deps: DependenciasDoMotor, tripId: string): Promise<ResultadoDosLembretes> {
  return emFila(async () => {
    const agora = (deps.agora ?? Date.now)();
    const viagem = await obterViagem(deps.ctx, tripId);
    const planejados = viagem ? await planejarViagem(deps.ctx, viagem, await lembretesLigados(deps.ctx), agora) : [];
    return aplicar(deps.sistema, planejados, (id) => id === tripId);
  });
}

/**
 * Para a 1.4 (estado do item) e a 1.3 (adicionar, remover ou restaurar item): o aviso de 3 dias passa
 * a mostrar o número atual de itens a separar, e some quando chega a zero (RET-04).
 */
export const reavaliarLembretes = reagendarLembretesDaViagem;

/** Apagar a viagem cancela todos os avisos dela (SPEC §10). */
export function cancelarLembretesDaViagem(deps: Pick<DependenciasDoMotor, 'sistema'>, tripId: string): Promise<ResultadoDosLembretes> {
  return emFila(() => aplicar(deps.sistema, [], (id) => id === tripId));
}

/**
 * Todas as viagens do aparelho de uma vez; avisos de viagem que não existe mais são cancelados.
 * `refazer`: agenda de novo mesmo o que parece igual. A raiz usa na primeira passada de cada abertura:
 * depois de "forçar parada", o Android apaga os alarmes, mas a lista de agendados do expo-notifications
 * ainda os mostra (prova F0-3, caso f); sem refazer, eles nunca voltariam.
 */
export function reagendarTodosOsLembretes(deps: DependenciasDoMotor, { refazer = false }: { refazer?: boolean } = {}): Promise<ResultadoDosLembretes> {
  return emFila(async () => {
    const agora = (deps.agora ?? Date.now)();
    const ligados = await lembretesLigados(deps.ctx);
    const planejados: LembretePlanejado[] = [];
    for (const v of await listarViagens(deps.ctx)) planejados.push(...(await planejarViagem(deps.ctx, v, ligados, agora)));
    return aplicar(deps.sistema, planejados, () => true, refazer);
  });
}

/** A chave "lembretes de viagem": desligar cancela todos; ligar agenda de novo (NF-06, RET-08). */
export async function ligarLembretes(deps: DependenciasDoMotor, ligados: boolean): Promise<ResultadoDosLembretes> {
  await gravarEstado(deps.ctx, CHAVE_LEMBRETES_LIGADOS, ligados ? '1' : '0');
  return reagendarTodosOsLembretes(deps);
}

/** Para quem chama de tela: o lembrete nunca derruba a gravação nem a tela. Registra e segue. */
export async function semFalhar<T>(acao: () => Promise<T>): Promise<T | null> {
  try {
    return await acao();
  } catch (erro: unknown) {
    console.warn(`[campinguim:lembretes] ${erro instanceof Error ? erro.message : String(erro)}`);
    return null;
  }
}
