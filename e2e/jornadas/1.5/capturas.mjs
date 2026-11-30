// 1.5: capturas do aviso de saída em tema claro e escuro e com a letra do sistema em 100, 130 e 200 %
// (regras comuns dos cartões: "letra 100, 130 e 200 % sem corte"). O Maestro não muda tema nem letra:
// este executor muda pelo adb (sempre por scripts/android.mjs) e roda a jornada principal em cada
// condição; "Sair assim mesmo" e o modo avião rodam uma vez, em claro-100. No fim, sempre, tema claro e
// letra 1.0.
//
// Uso: node e2e/jornadas/1.5/capturas.mjs [--serial emulator-5554] [--so claro-200,escuro-130]
// Saída: test-results/jornadas/<data-hora>/1.5-capturas/<condição>/<roteiro>/ (fora do git); as
// capturas que entram como evidência são copiadas para docs/evidencias/1.5/<condição>/.

import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

import { adb, conferirSerial, EMULADORES, ligado, permissoesDeAparelhoNovo } from '../../../scripts/android.mjs';
import { RAIZ, rodarRoteiro } from '../../../scripts/maestro.mjs';

const AQUI = path.dirname(fileURLToPath(import.meta.url));

export const CONDICOES = [
  { nome: 'claro-100', noite: 'no', letra: '1.0' },
  { nome: 'escuro-100', noite: 'yes', letra: '1.0' },
  { nome: 'claro-130', noite: 'no', letra: '1.3' },
  { nome: 'claro-200', noite: 'no', letra: '2.0' },
  { nome: 'escuro-130', noite: 'yes', letra: '1.3' },
  { nome: 'escuro-200', noite: 'yes', letra: '2.0' },
];

/** Os roteiros de cada condição: a jornada principal sempre; os outros dois só no padrão. */
const ROTEIROS_EXTRAS = ['aviso-de-saida-pendencias', 'aviso-de-saida-sem-internet'];

function dormir(ms) {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

function padrao(serial) {
  adb(serial, ['shell', 'cmd', 'uimode', 'night', 'no'], { permitirFalha: true });
  adb(serial, ['shell', 'settings', 'put', 'system', 'font_scale', '1.0'], { permitirFalha: true });
  adb(serial, ['shell', 'cmd', 'connectivity', 'airplane-mode', 'disable'], { permitirFalha: true });
}

/** As capturas `1.5-*.png` de uma pasta de saída do Maestro (ele as guarda em subpastas `takeScreenshot/`). */
function acharCapturas(pasta) {
  return fs.readdirSync(pasta, { withFileTypes: true }).flatMap((d) => {
    const caminho = path.join(pasta, d.name);
    if (d.isDirectory()) return acharCapturas(caminho);
    return /^1\.5-.*\.png$/.test(d.name) ? [caminho] : [];
  });
}

/** Copia as capturas de uma pasta de saída do Maestro para a pasta de evidências da condição. */
export function copiarCapturas(de, para) {
  fs.mkdirSync(para, { recursive: true });
  for (const arquivo of acharCapturas(de)) fs.copyFileSync(arquivo, path.join(para, path.basename(arquivo)));
}

/**
 * Roda as capturas e devolve a pasta de saída.
 * @param {string} [serialDado]
 * @param {{ copiar?: boolean, so?: string[] }} [opcoes] `so`: só estas condições (por nome)
 */
export async function rodarCapturas(serialDado = EMULADORES.a.serial, { copiar = true, so = [] } = {}) {
  const serial = conferirSerial(serialDado);
  if (!ligado(serial)) throw new Error(`o emulador ${serial} não está ligado`);
  const carimbo = new Date().toISOString().replace(/[:.]/g, '-');
  const saida = path.join(RAIZ, 'test-results', 'jornadas', carimbo, '1.5-capturas');
  const evidencias = path.join(RAIZ, 'docs', 'evidencias', '1.5');
  console.log(`[capturas] em ${serial}; saída em ${path.relative(RAIZ, saida)}`);
  try {
    for (const c of CONDICOES.filter((x) => so.length === 0 || so.includes(x.nome))) {
      adb(serial, ['shell', 'cmd', 'uimode', 'night', c.noite]);
      adb(serial, ['shell', 'settings', 'put', 'system', 'font_scale', c.letra]);
      await dormir(3000);
      const roteiros = c.nome === 'claro-100' ? ['aviso-de-saida', ...ROTEIROS_EXTRAS] : ['aviso-de-saida'];
      for (const roteiro of roteiros) {
        permissoesDeAparelhoNovo(serial);
        const pasta = path.join(saida, c.nome, roteiro);
        const r = await rodarRoteiro(serial, path.join(AQUI, `${roteiro}.yaml`), { saida: pasta });
        console.log(`  ${r.ok ? 'passou' : 'FALHOU'}  ${c.nome}/${roteiro}  (${(r.ms / 1000).toFixed(1)} s)`);
        if (!r.ok) {
          console.log(r.texto.split(/\r?\n/).slice(-25).join('\n'));
          throw new Error(`${c.nome}/${roteiro} falhou`);
        }
        if (copiar) copiarCapturas(pasta, path.join(evidencias, c.nome));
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
  const k = args.indexOf('--so');
  const so = k >= 0 ? (args[k + 1] ?? '').split(',').filter(Boolean) : [];
  rodarCapturas(i >= 0 ? (args[i + 1] ?? '') : EMULADORES.a.serial, { so }).catch((e) => {
    console.error(`[capturas] erro: ${e instanceof Error ? e.message : String(e)}`);
    process.exit(1);
  });
}
