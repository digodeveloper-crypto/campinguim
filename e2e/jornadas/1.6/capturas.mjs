// 1.6: capturas das telas da feature (explicação, alarme exato, negada, Início com "Ajustes" e
// Ajustes, também sem viagem com data) em tema claro e escuro e com a letra do sistema em 100, 130 e
// 200 % (regras comuns dos cartões: "letra 100, 130 e 200 % sem corte"). O Maestro não muda tema nem
// letra: este executor muda pelo adb (sempre por scripts/android.mjs) e roda os roteiros de
// `capturas/`. No fim, sempre, tema claro e letra 1.0.
//
// Uso: node e2e/jornadas/1.6/capturas.mjs [--serial emulator-5554]
// Saída: test-results/jornadas/<data-hora>/1.6-capturas/<condição>/ (fora do git).

import path from 'node:path';
import { fileURLToPath } from 'node:url';

import { adb, conferirSerial, EMULADORES, ligado, permissoesDeAparelhoNovo } from '../../../scripts/android.mjs';
import { RAIZ, rodarRoteiro } from '../../../scripts/maestro.mjs';

const AQUI = path.join(path.dirname(fileURLToPath(import.meta.url)), 'capturas');

export const CONDICOES = [
  { nome: 'claro-100', noite: 'no', letra: '1.0' },
  { nome: 'escuro-100', noite: 'yes', letra: '1.0' },
  { nome: 'claro-130', noite: 'no', letra: '1.3' },
  { nome: 'claro-200', noite: 'no', letra: '2.0' },
  { nome: 'escuro-130', noite: 'yes', letra: '1.3' },
  { nome: 'escuro-200', noite: 'yes', letra: '2.0' },
];

function dormir(ms) {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

function padrao(serial) {
  adb(serial, ['shell', 'cmd', 'uimode', 'night', 'no'], { permitirFalha: true });
  adb(serial, ['shell', 'settings', 'put', 'system', 'font_scale', '1.0'], { permitirFalha: true });
}

/** Roda as capturas e devolve a pasta de saída. */
export async function rodarCapturas(serialDado = EMULADORES.a.serial) {
  const serial = conferirSerial(serialDado);
  if (!ligado(serial)) throw new Error(`o emulador ${serial} não está ligado`);
  const carimbo = new Date().toISOString().replace(/[:.]/g, '-');
  const saida = path.join(RAIZ, 'test-results', 'jornadas', carimbo, '1.6-capturas');
  console.log(`[capturas] em ${serial}; saída em ${path.relative(RAIZ, saida)}`);
  try {
    for (const c of CONDICOES) {
      adb(serial, ['shell', 'cmd', 'uimode', 'night', c.noite]);
      adb(serial, ['shell', 'settings', 'put', 'system', 'font_scale', c.letra]);
      await dormir(3000);
      for (const roteiro of ['telas-concedida', 'telas-negada', 'telas-sem-data']) {
        permissoesDeAparelhoNovo(serial);
        const r = await rodarRoteiro(serial, path.join(AQUI, `${roteiro}.yaml`), { saida: path.join(saida, c.nome, roteiro), variaveis: { CONDICAO: `1.6-${c.nome}` } });
        console.log(`  ${r.ok ? 'passou' : 'FALHOU'}  ${c.nome}/${roteiro}  (${(r.ms / 1000).toFixed(1)} s)`);
        if (!r.ok) {
          console.log(r.texto.split(/\r?\n/).slice(-25).join('\n'));
          throw new Error(`${c.nome}/${roteiro} falhou`);
        }
      }
    }
  } finally {
    padrao(serial);
  }
  return saida;
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const args = process.argv.slice(2);
  const i = args.indexOf('--serial');
  rodarCapturas(i >= 0 ? (args[i + 1] ?? '') : EMULADORES.a.serial).catch((e) => {
    console.error(`[capturas] erro: ${e instanceof Error ? e.message : String(e)}`);
    process.exit(1);
  });
}
