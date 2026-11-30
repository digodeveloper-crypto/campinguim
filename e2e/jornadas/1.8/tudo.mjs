// 1.8, tudo de uma vez no emulador (na vez que o piloto der): instala o APK gerado, roda os três roteiros do
// checklist da volta (com rede, em modo avião e concluindo sem itens pendentes) em tema claro e letra 100 %,
// o roteiro principal nas outras cinco condições (tema escuro; letra 130 e 200 %), a jornada dos lembretes
// com relógio adiantado e modo avião, e copia as evidências para docs/evidencias/1.8/: capturas das telas do
// app (uma pasta por condição) e os registros dos alarmes e dos avisos. Para no primeiro erro; o aparelho volta
// ao padrão no fim (tema claro, letra 1.0, tela e densidade originais, relógio automático, rede ligada).
//
// Uso (raiz do repositório, emulador ligado, `npm run app:gerar` feito):
//   node e2e/jornadas/1.8/tudo.mjs [--serial emulator-5554]
//   node e2e/jornadas/1.8/tudo.mjs --so-lembretes        só os lembretes com relógio adiantado
//   node e2e/jornadas/1.8/tudo.mjs --sem-lembretes       só os roteiros e as capturas
//   node e2e/jornadas/1.8/tudo.mjs --roteiros volta-completa   só esse roteiro (nas condições escolhidas)
//   node e2e/jornadas/1.8/tudo.mjs --condicoes claro-100,escuro-100   só essas condições (em levas, para poupar memória)

import { spawnSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

import { adb, conferirSerial, EMULADORES, ligado, permissoesDeAparelhoNovo } from '../../../scripts/android.mjs';
import { RAIZ, rodarRoteiro } from '../../../scripts/maestro.mjs';
import { rodarLembretes } from './lembretes.mjs';

const AQUI = path.dirname(fileURLToPath(import.meta.url));
const EVIDENCIAS = path.join(RAIZ, 'docs', 'evidencias', '1.8');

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

/** O aparelho no padrão: tema claro, letra 1.0, tela e densidade originais, rede ligada. */
function padrao(serial) {
  adb(serial, ['shell', 'cmd', 'uimode', 'night', 'no'], { permitirFalha: true });
  adb(serial, ['shell', 'settings', 'put', 'system', 'font_scale', '1.0'], { permitirFalha: true });
  adb(serial, ['shell', 'wm', 'size', 'reset'], { permitirFalha: true });
  adb(serial, ['shell', 'wm', 'density', 'reset'], { permitirFalha: true });
  adb(serial, ['shell', 'cmd', 'connectivity', 'airplane-mode', 'disable'], { permitirFalha: true });
}

/** Copia os `.png` da árvore para `destino` (nome sem pastas). */
function copiarPng(origem, destino) {
  fs.mkdirSync(destino, { recursive: true });
  const copiados = [];
  for (const entrada of fs.readdirSync(origem, { withFileTypes: true, recursive: true })) {
    if (!entrada.isFile() || path.extname(entrada.name) !== '.png') continue;
    fs.copyFileSync(path.join(entrada.parentPath, entrada.name), path.join(destino, entrada.name));
    copiados.push(entrada.name);
  }
  return copiados;
}

function node(args) {
  const r = spawnSync(process.execPath, args, { cwd: RAIZ, encoding: 'utf8', windowsHide: true });
  process.stdout.write(r.stdout ?? '');
  process.stderr.write(r.stderr ?? '');
  if (r.status !== 0) throw new Error(`node ${args.join(' ')} saiu com ${String(r.status)}`);
  return r.stdout ?? '';
}

/** Roda os roteiros do checklist da volta em cada condição e copia as capturas. */
async function rodarRoteiros(serial, escolhidas, soRoteiros) {
  const carimbo = new Date().toISOString().replace(/[:.]/g, '-');
  const saida = path.join(RAIZ, 'test-results', 'jornadas', carimbo, '1.8');
  console.log(`[1.8] roteiros em ${serial}; saída em ${path.relative(RAIZ, saida)}`);
  try {
    for (const c of CONDICOES.filter((x) => !escolhidas || escolhidas.includes(x.nome))) {
      adb(serial, ['shell', 'cmd', 'uimode', 'night', c.noite]);
      adb(serial, ['shell', 'settings', 'put', 'system', 'font_scale', c.letra]);
      await dormir(3000);
      // Em claro e letra 100 % rodam os três roteiros; nas outras cinco condições, o principal.
      const todos = c.nome === 'claro-100' ? ['volta', 'volta-sem-internet', 'volta-completa'] : ['volta'];
      const roteiros = soRoteiros ? todos.filter((x) => soRoteiros.includes(x)) : todos;
      for (const nome of roteiros) {
        permissoesDeAparelhoNovo(serial);
        const r = await rodarRoteiro(serial, path.join(AQUI, `${nome}.yaml`), { saida: path.join(saida, c.nome, nome) });
        console.log(`  ${r.ok ? 'passou' : 'FALHOU'}  ${c.nome}/${nome}  (${(r.ms / 1000).toFixed(1)} s)`);
        if (!r.ok) {
          console.log(r.texto.split(/\r?\n/).slice(-25).join('\n'));
          throw new Error(`${c.nome}/${nome} falhou`);
        }
      }
      copiarPng(path.join(saida, c.nome), path.join(EVIDENCIAS, c.nome));
    }
  } finally {
    padrao(serial);
  }
}

async function principal() {
  const args = process.argv.slice(2);
  const i = args.indexOf('--serial');
  const serial = conferirSerial(i >= 0 ? (args[i + 1] ?? '') : EMULADORES.a.serial);
  if (!ligado(serial)) throw new Error(`o emulador ${serial} não está ligado`);

  node(['scripts/app.mjs', 'instalar', '--serial', serial]);
  const j = args.indexOf('--condicoes');
  const k = args.indexOf('--roteiros');
  const escolhidas = j >= 0 ? (args[j + 1] ?? '').split(',') : null;
  if (!args.includes('--so-lembretes')) await rodarRoteiros(serial, escolhidas, k >= 0 ? (args[k + 1] ?? '').split(',') : null);
  if (!args.includes('--sem-lembretes')) {
    const lembretes = await rodarLembretes(serial);
    copiarPng(lembretes, path.join(EVIDENCIAS, 'lembretes'));
    for (const arquivo of ['resultados.json', 'alarmes-antes-de-sair.txt', 'alarmes-ja-secou.txt', 'alarmes-ja-secou-desmarcado.txt', 'alarmes-ja-secou-de-novo.txt', 'aviso-antes-de-sair.txt', 'aviso-ja-secou.txt']) {
      const de = path.join(lembretes, arquivo);
      if (fs.existsSync(de)) fs.copyFileSync(de, path.join(EVIDENCIAS, 'lembretes', arquivo));
    }
  }
  console.log(`[1.8] tudo passou; evidências em ${path.relative(RAIZ, EVIDENCIAS)}`);
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  principal().catch((e) => {
    console.error(`[1.8] erro: ${e instanceof Error ? e.message : String(e)}`);
    process.exit(1);
  });
}
