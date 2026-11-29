// 1.6, tudo de uma vez no emulador (na vez que o piloto der): instala o APK gerado, roda os roteiros
// das pastas 1.1 e 1.6 (permissão aceita e recusada, viagem sem data sem pedido), a jornada dos
// lembretes com relógio adiantado e modo avião, e as capturas nos temas e letras. Copia as
// evidências para docs/evidencias/1.6/: capturas das telas do app e da barra de avisos, alarmes
// do sistema, as permissões do `dumpsys package` (só as seções de permissão) e o canal do aviso.
// Para no primeiro erro; o aparelho volta ao padrão em cada executor.
//
// Uso (raiz do repositório, emulador ligado, `npm run app:gerar` feito):
//   node e2e/jornadas/1.6/tudo.mjs [--serial emulator-5554]

import { spawnSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

import { conferirSerial, EMULADORES } from '../../../scripts/android.mjs';
import { RAIZ } from '../../../scripts/maestro.mjs';
import { rodarCapturas } from './capturas.mjs';
import { rodarLembretes } from './lembretes.mjs';

const EVIDENCIAS = path.join(RAIZ, 'docs', 'evidencias', '1.6');

function node(args) {
  const r = spawnSync(process.execPath, args, { cwd: RAIZ, encoding: 'utf8', windowsHide: true });
  process.stdout.write(r.stdout ?? '');
  process.stderr.write(r.stderr ?? '');
  if (r.status !== 0) throw new Error(`node ${args.join(' ')} saiu com ${String(r.status)}`);
  return r.stdout ?? '';
}

/** Copia os arquivos com as extensões dadas, de toda a árvore, para `destino` (nome sem pastas). */
function copiar(origem, destino, extensoes) {
  fs.mkdirSync(destino, { recursive: true });
  const copiados = [];
  for (const entrada of fs.readdirSync(origem, { withFileTypes: true, recursive: true })) {
    if (!entrada.isFile() || !extensoes.includes(path.extname(entrada.name))) continue;
    fs.copyFileSync(path.join(entrada.parentPath, entrada.name), path.join(destino, entrada.name));
    copiados.push(entrada.name);
  }
  return copiados;
}

/** Só as seções de permissão do `dumpsys package` (sem caminhos nem assinaturas). */
function permissoesDoDump(dump) {
  const saida = [];
  let dentro = false;
  for (const linha of dump.replace(/\r/g, '').split('\n')) {
    if (/^\s*(requested|install|runtime) permissions:/.test(linha)) {
      dentro = true;
      saida.push(linha.trim());
      continue;
    }
    if (dentro && /^\s+[a-zA-Z0-9_.]+(: granted=\w+.*)?$/.test(linha) && /\./.test(linha)) saida.push(`  ${linha.trim()}`);
    else dentro = false;
  }
  return saida.join('\n');
}

async function principal() {
  const args = process.argv.slice(2);
  const i = args.indexOf('--serial');
  const serial = conferirSerial(i >= 0 ? (args[i + 1] ?? '') : EMULADORES.a.serial);

  node(['scripts/app.mjs', 'instalar', '--serial', serial]);

  const saidaJornadas = node(['scripts/jornadas.mjs', '1.1', '1.6', '--serial', serial]);
  const pasta = /saída em (\S+)/.exec(saidaJornadas)?.[1];
  if (pasta) copiar(path.join(RAIZ, pasta, '1.6'), path.join(EVIDENCIAS, 'permissao'), ['.png']);

  const lembretes = await rodarLembretes(serial);
  copiar(lembretes, path.join(EVIDENCIAS, 'lembretes'), ['.png']);
  for (const arquivo of ['resultados.json', 'alarmes-data-inicial.txt', 'alarmes-data-mudada.txt', 'aviso-faltam.txt', 'aviso-vespera.txt', 'canal.txt', 'appops.txt']) {
    const de = path.join(lembretes, arquivo);
    if (fs.existsSync(de)) fs.copyFileSync(de, path.join(EVIDENCIAS, 'lembretes', arquivo));
  }
  const dump = path.join(lembretes, 'dumpsys-package.txt');
  if (fs.existsSync(dump)) fs.writeFileSync(path.join(EVIDENCIAS, 'lembretes', 'permissoes-dumpsys-package.txt'), permissoesDoDump(fs.readFileSync(dump, 'utf8')), 'utf8');

  const capturas = await rodarCapturas(serial);
  copiar(capturas, path.join(EVIDENCIAS, 'telas'), ['.png']);
  console.log(`[1.6] tudo passou; evidências em ${path.relative(RAIZ, EVIDENCIAS)}`);
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  principal().catch((e) => {
    console.error(`[1.6] erro: ${e instanceof Error ? e.message : String(e)}`);
    process.exit(1);
  });
}
