// Como a viagem aparece escrita na tela (cabeçalho, Início, resumo das respostas). Puro e testado.
import { formatarDataCurta, formatarPeriodo } from '@campinguim/core/formato';

import type { Viagem } from '../dados/acesso/viagens';
import type { Clima, TipoDeViagem } from '../dados/valores';
import { t, textos } from '../textos';

export const NOME_DO_TIPO: Record<TipoDeViagem, string> = {
  tent_car: textos.opcoes.tipo.barracaComCarro,
  backpack: textos.opcoes.tipo.trilhaComMochila,
  motorhome: textos.opcoes.tipo.motorhome,
};

export const NOME_DO_CLIMA: Record<Clima, string> = {
  cold: textos.opcoes.clima.frio,
  mild: textos.opcoes.clima.ameno,
  hot: textos.opcoes.clima.calor,
};

/** "2 noites" / "1 noite". */
export function textoDasNoites(noites: number | null): string {
  return t('viagem.noites', { n: noites ?? 0 });
}

/** "18/12/2026 a 20/12/2026" ou "Sem data" (RET-02). */
export function textoDasDatas(v: Pick<Viagem, 'start_date' | 'end_date'>): string {
  return v.start_date && v.end_date ? formatarPeriodo(v.start_date, v.end_date) : textos.viagem.semData;
}

/** Cabeçalho da viagem: "2 noites · Camping Recanto das Águas" (protótipo, telas 3 a 9), ou só "2 noites". */
export function subtituloDaViagem(v: Pick<Viagem, 'nights' | 'destination_name'>): string {
  const noites = textoDasNoites(v.nights);
  return v.destination_name ? t('viagem.subtitulo', { noites, destino: v.destination_name }) : noites;
}

/** Linha do Início: "2 noites · 18/12/2026 a 20/12/2026". */
export function detalheDaViagem(v: Pick<Viagem, 'nights' | 'start_date' | 'end_date'>): string {
  return t('inicio.detalhe', { noites: textoDasNoites(v.nights), datas: textoDasDatas(v) });
}

/** "Volta em dom., 20 de dez." (P5: a volta é calculada pela ida e pelas noites). */
export function textoDaVolta(volta: string): string {
  return t('criarViagem.volta', { data: formatarDataCurta(volta) });
}
