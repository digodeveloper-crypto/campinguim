// Gera o app Android e instala num emulador do projeto, sem conta Expo e sem EAS (como na prova
// técnica, F0-1). A variante release leva o JavaScript dentro do app (não depende do Metro) e é
// assinada com a chave de depuração do modelo do Expo: serve para os emuladores e para os testes
// com modo avião; nunca vai para a loja.
//
// Uso (na raiz do repositório):
//   npm run app:gerar                           expo prebuild + gradlew assembleRelease (x86_64)
//   npm run app:instalar [-- --serial emulator-5554]   instala o APK gerado (padrão: campinguim-a)
//   node scripts/app.mjs permissoes             lista as permissões do APK gerado (manifesto final)

import { spawnSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

import { adb, conferirSerial, EMULADORES, ligado, PACOTE } from './android.mjs';

export const RAIZ = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const APP = path.join(RAIZ, 'apps', 'mobile');
export const APK = path.join(APP, 'android', 'app', 'build', 'outputs', 'apk', 'release', 'app-release.apk');
const SDK =
  process.env.ANDROID_HOME || process.env.ANDROID_SDK_ROOT || path.join(process.env.LOCALAPPDATA ?? '', 'Android', 'Sdk');

function rodar(cmd, args, cwd) {
  console.log(`[app] ${path.basename(cmd)} ${args.join(' ')}`);
  const r = spawnSync(cmd, args, { cwd, stdio: 'inherit', shell: process.platform === 'win32' && /\.(bat|cmd)$/.test(cmd) });
  if (r.error) throw r.error;
  if (r.status !== 0) throw new Error(`${path.basename(cmd)} falhou (${r.status})`);
}

function gerar() {
  const npx = process.platform === 'win32' ? 'npx.cmd' : 'npx';
  rodar(npx, ['expo', 'prebuild', '--platform', 'android', '--clean', '--no-install'], APP);
  const gradlew = path.join(APP, 'android', process.platform === 'win32' ? 'gradlew.bat' : 'gradlew');
  rodar(gradlew, ['assembleRelease', '-PreactNativeArchitectures=x86_64'], path.join(APP, 'android'));
  console.log(`[app] gerado: ${path.relative(RAIZ, APK)}`);
}

function instalar(serial) {
  conferirSerial(serial);
  if (!fs.existsSync(APK)) throw new Error('falta o APK: rode antes "npm run app:gerar"');
  if (!ligado(serial)) throw new Error(`o emulador ${serial} não está ligado (emulator -avd campinguim-a -port 5554)`);
  const r = adb(serial, ['install', '-r', APK]);
  console.log(`[app] ${String(r.stdout).trim().split(/\r?\n/).pop()} em ${serial} (${PACOTE})`);
}

/** Arquivos do app que mudam o manifesto: um APK mais velho que qualquer um deles está desatualizado. */
export function fontesDoManifesto() {
  const plugins = path.join(APP, 'plugins');
  return [
    path.join(APP, 'app.config.ts'),
    path.join(APP, 'package.json'),
    ...(fs.existsSync(plugins) ? fs.readdirSync(plugins).map((f) => path.join(plugins, f)) : []),
  ].filter((f) => fs.existsSync(f));
}

/**
 * O APK gerado serve para conferir o manifesto? Ausente ou mais velho que as fontes do manifesto
 * não serve: o teste é pulado com o motivo (e a suíte fica INCOMPLETA).
 * @returns {{ ok: boolean, motivo: string }}
 */
export function estadoDoApk(apk = APK) {
  if (!fs.existsSync(apk)) return { ok: false, motivo: 'APK ausente: rode npm run app:gerar' };
  const geradoEm = fs.statSync(apk).mtimeMs;
  const maisNovos = fontesDoManifesto().filter((f) => fs.statSync(f).mtimeMs > geradoEm);
  if (maisNovos.length) {
    const nomes = maisNovos.map((f) => path.relative(RAIZ, f).replaceAll('\\', '/')).join(', ');
    return { ok: false, motivo: `APK desatualizado: rode npm run app:gerar (mudou depois dele: ${nomes})` };
  }
  return { ok: true, motivo: '' };
}

/** Roda o aapt2 do build-tools mais novo do SDK e devolve a saída. */
function aapt2(args) {
  const buildTools = path.join(SDK, 'build-tools');
  const versoes = fs.existsSync(buildTools) ? fs.readdirSync(buildTools).sort() : [];
  const ultima = versoes.at(-1);
  if (!ultima) throw new Error('não achei o build-tools do Android SDK');
  const exe = path.join(buildTools, ultima, process.platform === 'win32' ? 'aapt2.exe' : 'aapt2');
  const r = spawnSync(exe, args, { encoding: 'utf8', maxBuffer: 64 * 1024 * 1024 });
  if (r.status !== 0) throw new Error(`aapt2 falhou: ${r.stderr}`);
  return r.stdout;
}

/** Permissões do APK gerado, lidas do manifesto final mesclado (aapt2 do SDK). */
export function permissoesDoApk(apk = APK) {
  return [...aapt2(['dump', 'permissions', apk]).matchAll(/uses-permission(?:-sdk-23)?: name='([^']+)'/g)].map((m) => m[1] ?? '').sort();
}

/** Bits do `android:configChanges` (R.attr.configChanges do Android), com o nome usado no manifesto. */
export const BITS_DAS_MUDANCAS = {
  mcc: 0x1,
  mnc: 0x2,
  locale: 0x4,
  touchscreen: 0x8,
  keyboard: 0x10,
  keyboardHidden: 0x20,
  navigation: 0x40,
  orientation: 0x80,
  screenLayout: 0x100,
  uiMode: 0x200,
  screenSize: 0x400,
  smallestScreenSize: 0x800,
  density: 0x1000,
  layoutDirection: 0x2000,
  colorMode: 0x4000,
  grammaticalGender: 0x8000,
  fontWeightAdjustment: 0x10000000,
  fontScale: 0x40000000,
  assetsPaths: 0x80000000,
};

/** Nomes das mudanças ligadas num valor numérico de `android:configChanges`. */
export function nomesDasMudancas(valor) {
  return Object.entries(BITS_DAS_MUDANCAS)
    .filter(([, bit]) => (valor & bit) >>> 0 === bit)
    .map(([nome]) => nome);
}

/**
 * Mudanças de configuração que a tela principal (`MainActivity`) trata sem ser recriada, lidas do
 * manifesto final do APK (o aapt2 mostra o `android:configChanges` como número).
 */
export function mudancasDaTelaPrincipal(apk = APK) {
  const arvore = aapt2(['dump', 'xmltree', '--file', 'AndroidManifest.xml', apk]);
  const blocos = arvore.split(/\n\s*E: activity /).slice(1);
  const principal = blocos.find((b) => /android:name\([^)]*\)="[^"]*\.MainActivity"/.test(b.split(/\n\s*E: /)[0] ?? ''));
  if (!principal) throw new Error('não achei a MainActivity no manifesto do APK');
  const m = /android:configChanges\([^)]*\)=0x([0-9a-f]+)/i.exec(principal.split(/\n\s*E: /)[0] ?? '');
  return m?.[1] ? nomesDasMudancas(parseInt(m[1], 16)) : [];
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const [comando, ...resto] = process.argv.slice(2);
  const i = resto.indexOf('--serial');
  const serial = i >= 0 ? (resto[i + 1] ?? '') : EMULADORES.a.serial;
  try {
    if (comando === 'gerar') gerar();
    else if (comando === 'instalar') instalar(serial);
    else if (comando === 'permissoes') console.log(permissoesDoApk().join('\n'));
    else {
      console.error('uso: node scripts/app.mjs gerar | instalar [--serial emulator-5554] | permissoes');
      process.exit(2);
    }
  } catch (e) {
    console.error(`[app] erro: ${e instanceof Error ? e.message : String(e)}`);
    process.exit(1);
  }
}
