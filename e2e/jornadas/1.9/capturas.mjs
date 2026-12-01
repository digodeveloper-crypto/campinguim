// 1.9: roteiros e capturas de "Sobrou e faltou" e do aprendizado, em tema claro e escuro e com a letra do
// sistema em 100, 130 e 200 % (regras comuns dos cartões: "letra 100, 130 e 200 % sem corte"). O Maestro não
// muda tema nem letra: este executor muda pelo adb (sempre por scripts/android.mjs) e roda a jornada principal
// em cada condição; o modo avião e as duas viagens seguidas com sobra rodam uma vez, em claro-100. No fim,
// sempre, o aparelho volta ao padrão (tema claro, letra 1.0, tela e densidade originais, rede ligada).
//
// Uso (raiz do repositório, emulador ligado, `npm run app:gerar` feito):
//   node e2e/jornadas/1.9/capturas.mjs [--serial emulator-5554] [--so claro-200,escuro-130] [--roteiros duas-sobras]
// Saída: test-results/jornadas/<data-hora>/1.9-capturas/<condição>/<roteiro>/ (fora do git); as capturas
// que entram como evidência são copiadas para docs/evidencias/1.9/<condição>/.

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

const PRINCIPAL = 'sobrou-e-faltou';
/** Só no padrão (claro-100): o modo avião e as duas viagens seguidas com sobra. */
const ROTEIROS_EXTRAS = ['sobrou-e-faltou-sem-internet', 'duas-sobras'];

function dormir(ms) {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

function padrao(serial) {
  adb(serial, ['shell', 'cmd', 'uimode', 'night', 'no'], { permitirFalha: true });
  adb(serial, ['shell', 'settings', 'put', 'system', 'font_scale', '1.0'], { permitirFalha: true });
  adb(serial, ['shell', 'wm', 'size', 'reset'], { permitirFalha: true });
  adb(serial, ['shell', 'wm', 'density', 'reset'], { permitirFalha: true });
  adb(serial, ['shell', 'cmd', 'connectivity', 'airplane-mode', 'disable'], { permitirFalha: true });
}

/** As capturas `1.9-*.png` de uma pasta de saída do Maestro (ele as guarda em subpastas). */
function acharCapturas(pasta) {
  return fs.readdirSync(pasta, { withFileTypes: true }).flatMap((d) => {
    const caminho = path.join(pasta, d.name);
    if (d.isDirectory()) return acharCapturas(caminho);
    return /^1\.9-.*\.png$/.test(d.name) ? [caminho] : [];
  });
}

function copiarCapturas(de, para) {
  fs.mkdirSync(para, { recursive: true });
  for (const arquivo of acharCapturas(de)) fs.copyFileSync(arquivo, path.join(para, path.basename(arquivo)));
}

/**
 * Roda os roteiros nas condições e devolve a pasta de saída. Para no primeiro erro.
 * @param {string} [serialDado]
 * @param {{ copiar?: boolean, so?: string[], roteiros?: string[] }} [opcoes] `so`: só estas condições; `roteiros`: só estes
 */
export async function rodarCapturas(serialDado = EMULADORES.a.serial, { copiar = true, so = [], roteiros: escolhidos = [] } = {}) {
  const serial = conferirSerial(serialDado);
  if (!ligado(serial)) throw new Error(`o emulador ${serial} não está ligado`);
  const carimbo = new Date().toISOString().replace(/[:.]/g, '-');
  const saida = path.join(RAIZ, 'test-results', 'jornadas', carimbo, '1.9-capturas');
  const evidencias = path.join(RAIZ, 'docs', 'evidencias', '1.9');
  console.log(`[capturas] em ${serial}; saída em ${path.relative(RAIZ, saida)}`);
  try {
    for (const c of CONDICOES.filter((x) => so.length === 0 || so.includes(x.nome))) {
      adb(serial, ['shell', 'cmd', 'uimode', 'night', c.noite]);
      adb(serial, ['shell', 'settings', 'put', 'system', 'font_scale', c.letra]);
      await dormir(3000);
      const daCondicao = c.nome === 'claro-100' ? [PRINCIPAL, ...ROTEIROS_EXTRAS] : [PRINCIPAL];
      for (const roteiro of daCondicao.filter((r) => escolhidos.length === 0 || escolhidos.includes(r))) {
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
  const valor = (nome) => {
    const i = args.indexOf(nome);
    return i >= 0 ? (args[i + 1] ?? '') : null;
  };
  const lista = (nome) => (valor(nome) ?? '').split(',').filter(Boolean);
  rodarCapturas(valor('--serial') ?? EMULADORES.a.serial, { so: lista('--so'), roteiros: lista('--roteiros') }).catch((e) => {
    console.error(`[capturas] erro: ${e instanceof Error ? e.message : String(e)}`);
    process.exit(1);
  });
}
