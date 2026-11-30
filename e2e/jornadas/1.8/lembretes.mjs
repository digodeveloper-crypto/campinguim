// 1.8: os dois lembretes da volta chegam sem internet, com o relógio adiantado (SPEC §10 e §13 J3; PRD E1-10).
// O Maestro não mexe no relógio nem lê os alarmes do sistema, por isso este executor alterna os roteiros de
// `lembretes/` com o adb (sempre por scripts/android.mjs e scripts/relogio-e-aviao.mjs, o mesmo da 1.6):
//   1. app limpo, alarme exato dado pelo appops; cria a viagem de referência com ida daqui a 4 dias e 2 noites
//      (a volta é daqui a 6 dias), confirma a saída; com o app em primeiro plano, o alarme "Antes de sair" já
//      está no sistema, no último dia às 8h (hora local do aparelho), (o de 3 dias e a véspera já saíram com a saída confirmada, 1.5);
//   2. app fechado, modo avião, relógio adiantado para o último dia, 7:59:30: chega "Antes de sair: confira o
//      que veio com você"; tocar abre a tela da viagem, com o botão do checklist da volta;
//   3. com o relógio no último dia, abre o checklist e marca a barraca para "secar ou lavar em casa": "Lembrete
//      em 2 dias" na tela e, com o app em primeiro plano, o alarme "A barraca já secou?" no sistema, 2 dias
//      depois da volta, às 18h; desmarcar o único item cancela o alarme e marcar de novo o devolve;
//   4. app fechado, modo avião, relógio 2 dias depois da volta, 17:59:30: chega "A barraca já secou? Pode
//      guardar"; tocar abre a tela da viagem.
// No fim, sempre: relógio automático, modo avião desligado, barra fechada.
//
// Uso (na raiz do repositório, com o emulador ligado e o app instalado):
//   node e2e/jornadas/1.8/lembretes.mjs [--serial emulator-5554]
// Saída: test-results/jornadas/<data-hora>/1.8-lembretes/ (fora do git): capturas, resultados.json e os registros
// do sistema.

import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

import { adb, capturarTela, conferirSerial, EMULADORES, ligado, PACOTE, permissoesDeAparelhoNovo } from '../../../scripts/android.mjs';
import { RAIZ, rodarRoteiro } from '../../../scripts/maestro.mjs';
import {
  abrirBarraDeAvisos,
  alarmesDoApp,
  dataDoAparelho,
  definirRelogio,
  esperarAviso,
  fecharBarraDeAvisos,
  garantirRoot,
  instanteLocal,
  modoAviao,
  modoAviaoLigado,
  restaurar,
} from '../../../scripts/relogio-e-aviao.mjs';

const AQUI = path.join(path.dirname(fileURLToPath(import.meta.url)), 'lembretes');
const TEXTOS = JSON.parse(fs.readFileSync(path.join(RAIZ, 'apps', 'mobile', 'src', 'textos', 'pt-BR.json'), 'utf8'));
const ANTES_DE_SAIR = TEXTOS.notificacoes.checklistDaVolta; // "Antes de sair: confira o que veio com você"
const SECAR = TEXTOS.notificacoes.secarABarraca; // "A barraca já secou? Pode guardar"
// Horários da configuração do app (`apps/mobile/src/lembretes/configuracao.ts`): último dia às 8h; 2 dias depois, 18h.
const HORA_DA_VOLTA = 8;
const HORA_DE_SECAR = 18;
const DIAS_PARA_SECAR = 2;
const NOITES = 2;

function dormir(ms) {
  return new Promise((resolve) => setTimeout(resolve, ms));
}
const dd = (n) => String(n).padStart(2, '0');
const digitada = (d) => `${dd(d.dia)}/${dd(d.mes)}/${String(d.ano)}`;
const maisDias = (d, n) => {
  const x = new Date(Date.UTC(d.ano, d.mes - 1, d.dia + n));
  return { ano: x.getUTCFullYear(), mes: x.getUTCMonth() + 1, dia: x.getUTCDate() };
};
const escaparRegex = (s) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');

/** Roda a jornada e devolve a pasta de saída. */
export async function rodarLembretes(serialDado = EMULADORES.a.serial) {
  const serial = conferirSerial(serialDado);
  if (!ligado(serial)) throw new Error(`o emulador ${serial} não está ligado`);

  const carimbo = new Date().toISOString().replace(/[:.]/g, '-');
  const saida = path.join(RAIZ, 'test-results', 'jornadas', carimbo, '1.8-lembretes');
  fs.mkdirSync(saida, { recursive: true });
  /** @type {{ serial: string, passos: Record<string, unknown>[] }} */
  const resultado = { serial, passos: [] };
  const passo = (nome, dados = {}) => {
    resultado.passos.push({ nome, ...dados });
    console.log(`  ok  ${nome}${Object.keys(dados).length ? ` ${JSON.stringify(dados)}` : ''}`);
  };
  const guardar = (arquivo, texto) => fs.writeFileSync(path.join(saida, arquivo), texto, 'utf8');
  // O bloco do aviso sem os bytes do pedido do expo (um por linha): fica o que importa para ler.
  const semBytes = (bloco) => bloco.split('\n').filter((l) => !/^\s+\[\d+\] -?\d+\s*$/.test(l)).join('\n');
  const foto = (nome) => fs.writeFileSync(path.join(saida, `${nome}.png`), capturarTela(serial));
  async function roteiro(nome, variaveis = {}) {
    const r = await rodarRoteiro(serial, path.join(AQUI, `${nome}.yaml`), { saida: path.join(saida, nome), variaveis });
    if (!r.ok) {
      console.log(r.texto.split(/\r?\n/).slice(-25).join('\n'));
      throw new Error(`${nome} falhou`);
    }
    passo(`roteiro ${nome}`, { s: Math.round(r.ms / 1000) });
  }
  const emPrimeiroPlano = () => /topResumedActivity=.*\s(\S+)\/\S+/.exec(String(adb(serial, ['shell', 'dumpsys', 'activity', 'activities']).stdout))?.[1] === PACOTE;
  const fmt = (ms) => new Date(ms).toISOString();
  // Os alarmes com o app aberto na tela: a passada leva um instante (espera até 15 s), e o app precisa
  // seguir em primeiro plano o tempo todo (a passada do segundo plano não conta).
  const lerAlarmes = async (confere, rotulo) => {
    let lidos = alarmesDoApp(serial);
    for (let i = 0; i < 15 && !confere(lidos.instantes); i++) {
      await dormir(1000);
      lidos = alarmesDoApp(serial);
    }
    guardar(`alarmes-${rotulo}.txt`, lidos.dump);
    if (!emPrimeiroPlano()) throw new Error(`alarmes ${rotulo}: o app saiu do primeiro plano`);
    return lidos.instantes;
  };
  /** O alarme esperado está entre os do sistema (os de antes da viagem não são desta feature). */
  const conferirContem = async (esperado, rotulo) => {
    const lidos = await lerAlarmes((i) => i.includes(esperado), rotulo);
    if (!lidos.includes(esperado)) throw new Error(`alarmes ${rotulo}: faltou ${fmt(esperado)}; no sistema ${lidos.map(fmt).join(', ') || 'nenhum'}`);
    passo(`alarme ${rotulo} no sistema, app em primeiro plano`, { instante: fmt(esperado), todos: lidos.map(fmt) });
  };
  const conferirSem = async (naoEsperado, rotulo) => {
    await dormir(4000);
    const lidos = await lerAlarmes((i) => !i.includes(naoEsperado), rotulo);
    if (lidos.includes(naoEsperado)) throw new Error(`alarmes ${rotulo}: ${fmt(naoEsperado)} não devia estar no sistema`);
    passo(`alarme ${rotulo} fora do sistema`, { instante: fmt(naoEsperado), todos: lidos.map(fmt) });
  };

  console.log(`[lembretes] em ${serial}; saída em ${path.relative(RAIZ, saida)}`);
  garantirRoot(serial);
  restaurar(serial);
  try {
    // 1. App limpo; alarme exato concedido; a viagem sai (1.5) e o "Antes de sair" já está no sistema.
    adb(serial, ['shell', 'pm', 'clear', PACOTE]);
    permissoesDeAparelhoNovo(serial);
    adb(serial, ['shell', 'cmd', 'appops', 'set', '--uid', PACOTE, 'SCHEDULE_EXACT_ALARM', 'allow']);
    const ida = dataDoAparelho(serial, 4);
    const fimDaViagem = maisDias(ida, NOITES);
    await roteiro('1-criar-e-sair', { DATA_DE_IDA: digitada(ida) });
    const antesDeSair = instanteLocal(serial, fimDaViagem, HORA_DA_VOLTA);
    await conferirContem(antesDeSair, 'antes-de-sair');

    // 2. App fechado (sem "forçar parada", que cancela os alarmes), modo avião, o último dia, 7:59:30.
    adb(serial, ['shell', 'am', 'kill', PACOTE]);
    modoAviao(serial, true);
    await dormir(2000);
    if (!modoAviaoLigado(serial)) throw new Error('o modo avião não ligou');
    definirRelogio(serial, antesDeSair - 30_000);
    const blocoVolta = await esperarAviso(serial, ANTES_DE_SAIR.slice(0, 20));
    guardar('aviso-antes-de-sair.txt', semBytes(blocoVolta));
    passo('chegou "Antes de sair" em modo avião', { modoAviao: modoAviaoLigado(serial) });
    abrirBarraDeAvisos(serial);
    await dormir(2500);
    foto('1.8-22-barra-antes-de-sair-modo-aviao');
    await roteiro('3-tocar-no-aviso', { AVISO: escaparRegex(ANTES_DE_SAIR.slice(0, 20)), CAPTURA: '1.8-23-toque-abre-a-viagem-app-fechado' });

    // 3. O relógio no último dia: abre o checklist e marca a barraca para secar; o alarme de 2 dias depois entra.
    await roteiro('2-abrir-volta-e-secar');
    const diaDeSecar = maisDias(fimDaViagem, DIAS_PARA_SECAR);
    const jaSecou = instanteLocal(serial, diaDeSecar, HORA_DE_SECAR);
    await conferirContem(jaSecou, 'ja-secou');
    // Desmarcar o único item cancela o alarme; marcar de novo o devolve.
    await roteiro('2b-desmarcar-secar');
    await conferirSem(jaSecou, 'ja-secou-desmarcado');
    await roteiro('2c-marcar-secar');
    await conferirContem(jaSecou, 'ja-secou-de-novo');

    // 4. App fechado, modo avião, 2 dias depois da volta, 17:59:30.
    adb(serial, ['shell', 'am', 'kill', PACOTE]);
    definirRelogio(serial, jaSecou - 30_000);
    const blocoSecar = await esperarAviso(serial, SECAR.slice(0, 20));
    guardar('aviso-ja-secou.txt', semBytes(blocoSecar));
    passo('chegou "A barraca já secou?" em modo avião', { modoAviao: modoAviaoLigado(serial) });
    abrirBarraDeAvisos(serial);
    await dormir(2500);
    foto('1.8-25-barra-ja-secou-modo-aviao');
    await roteiro('3-tocar-no-aviso', { AVISO: escaparRegex(SECAR.slice(0, 20)), CAPTURA: '1.8-26-toque-abre-a-viagem-app-aberto-depois' });
    fecharBarraDeAvisos(serial);
    console.log(`[lembretes] ${String(resultado.passos.length)} passos ok`);
  } finally {
    fs.writeFileSync(path.join(saida, 'resultados.json'), JSON.stringify(resultado, null, 2), 'utf8');
    restaurar(serial);
  }
  return saida;
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const args = process.argv.slice(2);
  const i = args.indexOf('--serial');
  rodarLembretes(i >= 0 ? (args[i + 1] ?? '') : EMULADORES.a.serial).catch((e) => {
    console.error(`[lembretes] erro: ${e instanceof Error ? e.message : String(e)}`);
    process.exit(1);
  });
}
