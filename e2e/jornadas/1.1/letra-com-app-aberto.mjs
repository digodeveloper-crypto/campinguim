// 1.1-FIX: a lista continua na tela quando a pessoa muda a letra do sistema com o app aberto
// (NF-07, NF-08; QA da 1.2, rodada 1, observação 1). O Maestro não muda configuração do sistema, por
// isso este executor alterna os roteiros de `letra-com-app-aberto/` com comandos do adb:
//   1. cria a viagem de referência e para na lista (letra 100 %);
//   2. letra 130 % e depois 200 %, com o app aberto: a lista continua (sem `raiz-erro`) e o texto
//      do app fica do mesmo tamanho de quando o app abre já com essa letra (medido na árvore de
//      acessibilidade; o React Native só relia a letra ao voltar do segundo plano);
//   3. densidade de tela pequena (`wm density 320`), com o app aberto: a lista continua;
//   4. o Android recria a tela (opção "não manter atividades" e volta ao app): a raiz abre de novo
//      direto na viagem, sem cair no erro.
// No fim, sempre, a letra, a densidade e a opção voltam ao padrão.
//
// Uso (na raiz do repositório, com o emulador ligado e o app instalado):
//   node e2e/jornadas/1.1/letra-com-app-aberto.mjs [--serial emulator-5554]
// Capturas: test-results/jornadas/<data-hora>/1.1-letra-com-app-aberto/ (fora do git).

import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

import { adb, conferirSerial, EMULADORES, ligado, PACOTE } from '../../../scripts/android.mjs';
import { RAIZ, rodarRoteiro } from '../../../scripts/maestro.mjs';

const AQUI = path.join(path.dirname(fileURLToPath(import.meta.url)), 'letra-com-app-aberto');
const PARTE_1 = path.join(AQUI, '1-lista-aberta.yaml');
const PARTE_2 = path.join(AQUI, '2-lista-continua.yaml');

function dormir(ms) {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

/** O "Sem data" das respostas da viagem, lido do arquivo de textos (nenhum texto copiado para cá). */
const SEM_DATA = JSON.parse(fs.readFileSync(path.join(RAIZ, 'apps', 'mobile', 'src', 'textos', 'pt-BR.json'), 'utf8')).viagem.semData;

/** Altura, em pixels, do texto na tela agora (árvore de acessibilidade do Android). Mede a letra que o app usa. */
function alturaDoTexto(serial, texto) {
  adb(serial, ['shell', 'uiautomator', 'dump', '/sdcard/letra-1.1-fix.xml']);
  const xml = String(adb(serial, ['shell', 'cat', '/sdcard/letra-1.1-fix.xml']).stdout);
  adb(serial, ['shell', 'rm', '-f', '/sdcard/letra-1.1-fix.xml'], { permitirFalha: true });
  const no = [...xml.matchAll(/<node [^>]*>/g)].map((m) => m[0]).find((n) => n.includes(` text="${texto}"`));
  const b = no ? /bounds="\[\d+,(\d+)\]\[\d+,(\d+)\]"/.exec(no) : null;
  if (!b) throw new Error(`não achei "${texto}" na tela`);
  return Number(b[2]) - Number(b[1]);
}

/** Volta o aparelho ao padrão do projeto (letra 1.0, densidade e opção de atividades). */
function padrao(serial) {
  adb(serial, ['shell', 'settings', 'put', 'system', 'font_scale', '1.0'], { permitirFalha: true });
  adb(serial, ['shell', 'wm', 'density', 'reset'], { permitirFalha: true });
  adb(serial, ['shell', 'settings', 'put', 'global', 'always_finish_activities', '0'], { permitirFalha: true });
}

async function principal() {
  const args = process.argv.slice(2);
  const i = args.indexOf('--serial');
  const serial = conferirSerial(i >= 0 ? (args[i + 1] ?? '') : EMULADORES.a.serial);
  if (!ligado(serial)) throw new Error(`o emulador ${serial} não está ligado`);

  const carimbo = new Date().toISOString().replace(/[:.]/g, '-');
  const saidaBase = path.join(RAIZ, 'test-results', 'jornadas', carimbo, '1.1-letra-com-app-aberto');
  const passos = [];
  async function roteiro(nome, arquivo, variaveis = {}) {
    const r = await rodarRoteiro(serial, arquivo, { saida: path.join(saidaBase, nome), variaveis });
    passos.push({ nome, ok: r.ok });
    console.log(`  ${r.ok ? 'passou' : 'FALHOU'}  ${nome}  (${(r.ms / 1000).toFixed(1)} s)`);
    if (!r.ok) {
      console.log(r.texto.split(/\r?\n/).slice(-25).join('\n'));
      throw new Error(`${nome} falhou`);
    }
  }

  console.log(`[letra] em ${serial}; saída em ${path.relative(RAIZ, saidaBase)}`);
  padrao(serial);
  try {
    await roteiro('1-lista-letra-100', PARTE_1);
    const altura100 = alturaDoTexto(serial, SEM_DATA);
    for (const { escala, condicao } of [
      { escala: '1.3', condicao: 'letra-130' },
      { escala: '2.0', condicao: 'letra-200' },
    ]) {
      adb(serial, ['shell', 'settings', 'put', 'system', 'font_scale', escala]);
      await dormir(3000);
      await roteiro(condicao, PARTE_2, { CONDICAO: `02-lista-${condicao}` });
      // A letra nova chega ao app sem sair dele: o texto fica do tamanho de quando o app já abre com
      // essa letra (fechar e abrir de novo; a raiz volta direto na viagem, P1).
      const aberto = alturaDoTexto(serial, SEM_DATA);
      adb(serial, ['shell', 'am', 'force-stop', PACOTE]);
      adb(serial, ['shell', 'monkey', '-p', PACOTE, '-c', 'android.intent.category.LAUNCHER', '1']);
      await roteiro(`${condicao}-reaberto`, PARTE_2, { CONDICAO: `02-lista-${condicao}-reaberto` });
      const reaberto = alturaDoTexto(serial, SEM_DATA);
      console.log(`  ${condicao}: "${SEM_DATA}" com ${String(aberto)} px com o app aberto e ${String(reaberto)} px ao reabrir (100 %: ${String(altura100)} px)`);
      if (aberto <= altura100 || Math.abs(aberto - reaberto) > 2) throw new Error(`a letra do app não acompanhou o sistema em ${condicao}`);
    }
    adb(serial, ['shell', 'settings', 'put', 'system', 'font_scale', '1.0']);
    adb(serial, ['shell', 'wm', 'density', '320']);
    await dormir(3000);
    await roteiro('densidade-320', PARTE_2, { CONDICAO: '03-lista-densidade-320' });
    adb(serial, ['shell', 'wm', 'density', 'reset']);
    await dormir(2000);
    // A tela é destruída ao sair e recriada ao voltar, com o JavaScript ainda vivo: a raiz monta de novo.
    adb(serial, ['shell', 'settings', 'put', 'global', 'always_finish_activities', '1']);
    adb(serial, ['shell', 'input', 'keyevent', 'KEYCODE_HOME']);
    await dormir(2000);
    adb(serial, ['shell', 'monkey', '-p', PACOTE, '-c', 'android.intent.category.LAUNCHER', '1']);
    await dormir(3000);
    await roteiro('tela-recriada', PARTE_2, { CONDICAO: '04-lista-tela-recriada' });
  } finally {
    padrao(serial);
  }
  console.log(`[letra] ${passos.filter((p) => p.ok).length} de ${passos.length} passaram`);
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  principal().catch((e) => {
    console.error(`[letra] erro: ${e instanceof Error ? e.message : String(e)}`);
    process.exit(1);
  });
}
