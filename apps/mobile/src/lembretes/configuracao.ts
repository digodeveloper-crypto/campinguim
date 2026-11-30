// Premissas dos lembretes locais (SPEC §10: "Os horários são premissas e ficam em `config`").
// Na 0.1.0, só os dois avisos antes da viagem (decisão P19, corrigida em 28/11/2026): 3 dias antes da
// ida, às 19h, só se houver itens a separar (RET-04), e a véspera, às 18h, com as tarefas (E1-08).
// Hora local do aparelho. A 1.8 acrescenta, neste motor, o da volta (último dia, 8h) e o de "secar a barraca"
// (2 dias depois da volta).
// A pessoa não escolhe a hora na 0.1.0: os Ajustes só ligam e desligam (pendência para o responsável).

export const HORARIOS = {
  /** RET-04: dias antes da data de ida e hora (local) do aviso "Faltam 3 dias". */
  faltamItens: { diasAntesDaIda: 3, hora: 19, minuto: 0 },
  /** E1-08: véspera da ida. */
  vespera: { diasAntesDaIda: 1, hora: 18, minuto: 0 },
  /** E1-10: no último dia da viagem, às 8h (SPEC §10: "Último dia, às 8h"). */
  checklistDaVolta: { diasDepoisDoFim: 0, hora: 8, minuto: 0 },
  /**
   * E1-10: "2 dias depois da volta" (SPEC §10), se houver item "secar ou lavar em casa". A SPEC não diz a
   * hora: 18h é a premissa (a pessoa já está em casa), para o responsável confirmar na validação da 0.1.0.
   */
  secarABarraca: { diasDepoisDaVolta: 2, hora: 18, minuto: 0 },
} as const;

/** Canal do Android dos lembretes de viagem (o nome aparece nos ajustes de avisos do sistema). */
export const CANAL_DOS_LEMBRETES = 'lembretes-de-viagem';

/**
 * Quanto esperar pela lista de agendados do sistema depois de agendar, antes de tentar de novo
 * (achado da prova F0-3, observação 10: um primeiro agendamento logo depois de instalar se perdeu
 * sem sinal). Uma nova tentativa só; se ainda faltar, o motor devolve o que faltou.
 */
export const TENTATIVAS_DE_AGENDAR = 2;
