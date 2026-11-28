// Relógio adiantado, modo avião e leitura dos lembretes do app no emulador (feature 1.6; SPEC §13,
// J3 e GIT-16: "modo avião ... e relógio adiantado"). Tudo pelo `scripts/android.mjs` (ponto J23:
// todo adb com `-s emulator-<porta>`; nunca derruba o servidor do adb). Mudar o relógio exige
// `adb root` (a imagem do emulador é "Google APIs", userdebug). `restaurar` volta o relógio
// automático, o modo avião desligado e a barra de avisos fechada; chame sempre no fim.

import { adb, conferirSerial, PACOTE } from './android.mjs';

function dormir(ms) {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

const sh = (serial, comando, opcoes) => String(adb(serial, ['shell', comando], opcoes).stdout ?? '').replace(/\r/g, '');

/** O adb do aparelho como root (some quando o adbd reinicia). */
export function garantirRoot(serial) {
  conferirSerial(serial);
  if (sh(serial, 'id -u').trim() === '0') return;
  adb(serial, ['root']);
  adb(serial, ['wait-for-device']);
  if (sh(serial, 'id -u').trim() !== '0') throw new Error(`${serial}: adb root não pegou (a imagem precisa ser userdebug)`);
}

/** Relógio do aparelho, em milissegundos. */
export const relogioDoAparelho = (serial) => Number(sh(serial, 'date +%s').trim()) * 1000;

/** Fuso do aparelho em minutos (de `date +%z`, ex.: -0300 → -180). */
export function fusoDoAparelho(serial) {
  const m = /^([+-])(\d{2})(\d{2})$/.exec(sh(serial, 'date +%z').trim());
  if (!m) throw new Error(`${serial}: fuso ilegível`);
  return (m[1] === '-' ? -1 : 1) * (Number(m[2]) * 60 + Number(m[3]));
}

/** Data local do aparelho hoje, mais `dias` ({ ano, mes, dia }). */
export function dataDoAparelho(serial, dias = 0) {
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(sh(serial, 'date +%Y-%m-%d').trim());
  if (!m) throw new Error(`${serial}: data ilegível`);
  const [ano, mes, dia] = [Number(m[1]), Number(m[2]), Number(m[3])];
  const d = new Date(Date.UTC(ano, mes - 1, dia + dias));
  return { ano: d.getUTCFullYear(), mes: d.getUTCMonth() + 1, dia: d.getUTCDate() };
}

/** Instante (ms) de uma hora local do aparelho, no fuso atual dele. */
export function instanteLocal(serial, { ano, mes, dia }, hora, minuto = 0) {
  return Date.UTC(ano, mes - 1, dia, hora, minuto) - fusoDoAparelho(serial) * 60_000;
}

/** Põe o relógio do aparelho no instante dado (ms), com o relógio automático desligado. */
export function definirRelogio(serial, instanteMs) {
  garantirRoot(serial);
  sh(serial, 'settings put global auto_time 0');
  sh(serial, `date -u @${String(Math.floor(instanteMs / 1000))} >/dev/null 2>&1; true`);
  const agora = relogioDoAparelho(serial);
  if (Math.abs(agora - instanteMs) > 5000) throw new Error(`${serial}: o relógio não mudou (pedido ${String(instanteMs)}, aparelho ${String(agora)})`);
  // O sistema reavalia os alarmes de relógio de parede com a mudança de hora.
  sh(serial, 'am broadcast -a android.intent.action.TIME_SET >/dev/null 2>&1; true');
}

export function modoAviao(serial, ligado) {
  sh(serial, `cmd connectivity airplane-mode ${ligado ? 'enable' : 'disable'}`);
}
export const modoAviaoLigado = (serial) => sh(serial, 'settings get global airplane_mode_on').trim() === '1';

/** Os alarmes do expo-notifications agendados para o app: instantes (ms), em ordem. */
export function alarmesDoApp(serial) {
  const dump = sh(serial, 'dumpsys alarm');
  const linhas = dump.split('\n');
  const instantes = [];
  linhas.forEach((linha, i) => {
    const m = /Alarm\{\S+ type \d+ origWhen (\d+) .*\b(\S+)\}/.exec(linha);
    if (!m || m[2] !== PACOTE) return;
    if (!(linhas[i + 1] ?? '').includes('expo.modules.notifications')) return;
    instantes.push(Number(m[1]));
  });
  return { instantes: [...new Set(instantes)].sort((a, b) => a - b), dump: linhas.filter((l, i) => l.includes(PACOTE) || (linhas[i - 1] ?? '').includes(PACOTE)).join('\n') };
}

/** Avisos do app na barra agora (blocos do `dumpsys notification`). */
export function avisosNaBarra(serial) {
  const dump = sh(serial, 'dumpsys notification --noredact');
  return dump.split(/\n(?=\s*NotificationRecord\()/).filter((b) => b.includes(`pkg=${PACOTE}`));
}

/** Espera um aviso do app com o texto dado aparecer na barra. Devolve o bloco do aviso. */
export async function esperarAviso(serial, texto, { limiteMs = 180_000 } = {}) {
  const fim = Date.now() + limiteMs;
  while (Date.now() < fim) {
    const bloco = avisosNaBarra(serial).find((b) => b.includes(texto));
    if (bloco) return bloco;
    await dormir(2000);
  }
  throw new Error(`${serial}: o aviso "${texto}" não chegou em ${String(limiteMs / 1000)} s`);
}

export const abrirBarraDeAvisos = (serial) => sh(serial, 'cmd statusbar expand-notifications');
export const fecharBarraDeAvisos = (serial) => sh(serial, 'cmd statusbar collapse', { permitirFalha: true });

/** Volta o aparelho ao padrão: relógio automático (hora do computador), sem modo avião, barra fechada. */
export function restaurar(serial) {
  fecharBarraDeAvisos(serial);
  modoAviao(serial, false);
  try {
    definirRelogio(serial, Date.now());
  } finally {
    sh(serial, 'settings put global auto_time 1', { permitirFalha: true });
  }
}
