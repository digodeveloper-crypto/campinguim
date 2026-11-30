// 1.6: os lembretes locais chegam sem internet, com o relógio adiantado (SPEC §10 e §13 J3; PRD
// E1-08, RET-03, RET-04, NF-06). O Maestro não mexe no relógio nem lê os alarmes do sistema, por isso
// este executor alterna os roteiros de `lembretes/` com o adb (sempre por scripts/android.mjs e
// scripts/relogio-e-aviao.mjs):
//   1. app limpo, alarme exato dado pelo appops; cria a viagem de referência com ida daqui a 4 dias:
//      a explicação vem antes do pedido do Android; "Permitir" leva à lista;
//   2. com a lista na tela e o app em primeiro plano (sem passar pelo segundo plano), já estão no
//      sistema os 2 alarmes: 3 dias antes às 19h e véspera às 18h (hora local do aparelho);
//   3. muda a data de ida para daqui a 6 dias: de volta à lista, ainda em primeiro plano, os alarmes
//      antigos sumiram e entraram os da data nova;
//   4. app fechado, modo avião, relógio adiantado para 3 dias antes, 18:59:30: chega "Faltam 3 dias:
//      N itens para separar"; tocar abre a lista da viagem (app fechado);
//   5. app aberto nos Ajustes, relógio na véspera, 17:59:30: chega a véspera; tocar troca para a lista;
//   6. registro do `dumpsys package` (permissões) e do canal do aviso (vibração, pendência T8).
// No fim, sempre: relógio automático, modo avião desligado, barra fechada.
//
// Uso (na raiz do repositório, com o emulador ligado e o app instalado):
//   node e2e/jornadas/1.6/lembretes.mjs [--serial emulator-5554]
// Saída: test-results/jornadas/<data-hora>/1.6-lembretes/ (fora do git): capturas, resultados.json e
// os registros do sistema.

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
const PREFIXO_FALTAM = TEXTOS.notificacoes.faltamItens.split('{n}')[0].trim(); // "Faltam 3 dias:"
const VESPERA = TEXTOS.notificacoes.vespera;

function dormir(ms) {
  return new Promise((resolve) => setTimeout(resolve, ms));
}
const dd = (n) => String(n).padStart(2, '0');
const digitada = (d) => `${dd(d.dia)}/${dd(d.mes)}/${String(d.ano)}`;
const menosDias = (d, n) => {
  const x = new Date(Date.UTC(d.ano, d.mes - 1, d.dia - n));
  return { ano: x.getUTCFullYear(), mes: x.getUTCMonth() + 1, dia: x.getUTCDate() };
};
// 1.8 (E1-10): a viagem com data tem um terceiro aviso, "Antes de sair", no último dia (a ida mais as noites da viagem de referência: 2), às 8h.
const NOITES = 2;
const escaparRegex = (s) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');

/** Roda a jornada e devolve a pasta de saída. */
export async function rodarLembretes(serialDado = EMULADORES.a.serial) {
  const serial = conferirSerial(serialDado);
  if (!ligado(serial)) throw new Error(`o emulador ${serial} não está ligado`);

  const carimbo = new Date().toISOString().replace(/[:.]/g, '-');
  const saida = path.join(RAIZ, 'test-results', 'jornadas', carimbo, '1.6-lembretes');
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
  // Os alarmes com o app aberto na lista: a passada da tela leva um instante (espera até 15 s), e o
  // app precisa seguir em primeiro plano o tempo todo (a passada do segundo plano não conta).
  const conferirAlarmes = async (esperados, rotulo) => {
    const fmt = (ms) => new Date(ms).toISOString();
    let lidos = alarmesDoApp(serial);
    for (let i = 0; i < 15 && JSON.stringify(lidos.instantes) !== JSON.stringify(esperados); i++) {
      await dormir(1000);
      lidos = alarmesDoApp(serial);
    }
    guardar(`alarmes-${rotulo}.txt`, lidos.dump);
    if (!emPrimeiroPlano()) throw new Error(`alarmes ${rotulo}: o app saiu do primeiro plano`);
    if (JSON.stringify(lidos.instantes) !== JSON.stringify(esperados)) {
      throw new Error(`alarmes ${rotulo}: esperados ${esperados.map(fmt).join(', ')}; no sistema ${lidos.instantes.map(fmt).join(', ') || 'nenhum'}`);
    }
    passo(`alarmes ${rotulo}, app em primeiro plano`, { quantos: lidos.instantes.length, instantes: lidos.instantes.map(fmt) });
  };

  console.log(`[lembretes] em ${serial}; saída em ${path.relative(RAIZ, saida)}`);
  garantirRoot(serial);
  restaurar(serial);
  try {
    // 1. App limpo; alarme exato concedido (na tela do sistema seria "Alarmes e lembretes").
    adb(serial, ['shell', 'pm', 'clear', PACOTE]);
    permissoesDeAparelhoNovo(serial);
    adb(serial, ['shell', 'cmd', 'appops', 'set', '--uid', PACOTE, 'SCHEDULE_EXACT_ALARM', 'allow']);
    const ida = dataDoAparelho(serial, 4);
    await roteiro('1-criar-com-data', { DATA_DE_IDA: digitada(ida) });

    // 2. A lista nasceu na tela: os avisos já estão no sistema, sem o app sair do primeiro plano.
    await conferirAlarmes([instanteLocal(serial, menosDias(ida, 3), 19), instanteLocal(serial, menosDias(ida, 1), 18), instanteLocal(serial, menosDias(ida, -NOITES), 8)], 'data-inicial');

    // 3. Mudar a data reagenda tudo; nada da data antiga fica.
    const novaIda = dataDoAparelho(serial, 6);
    await roteiro('2-mudar-data', { NOVA_DATA: digitada(novaIda) });
    const faltam = instanteLocal(serial, menosDias(novaIda, 3), 19);
    const vespera = instanteLocal(serial, menosDias(novaIda, 1), 18);
    await conferirAlarmes([faltam, vespera, instanteLocal(serial, menosDias(novaIda, -NOITES), 8)], 'data-mudada');

    guardar('dumpsys-package.txt', String(adb(serial, ['shell', 'dumpsys', 'package', PACOTE]).stdout));
    guardar('appops.txt', String(adb(serial, ['shell', 'cmd', 'appops', 'get', '--uid', PACOTE, 'SCHEDULE_EXACT_ALARM']).stdout));

    // 4. App fechado (sem "forçar parada", que cancela os alarmes), modo avião, 3 dias antes.
    adb(serial, ['shell', 'am', 'kill', PACOTE]);
    modoAviao(serial, true);
    await dormir(2000);
    if (!modoAviaoLigado(serial)) throw new Error('o modo avião não ligou');
    definirRelogio(serial, faltam - 30_000);
    const blocoFaltam = await esperarAviso(serial, PREFIXO_FALTAM);
    guardar('aviso-faltam.txt', semBytes(blocoFaltam));
    passo('chegou "Faltam 3 dias" em modo avião', { modoAviao: modoAviaoLigado(serial) });
    abrirBarraDeAvisos(serial);
    await dormir(2500);
    foto('1.6-24-barra-faltam-modo-aviao');
    await roteiro('3-tocar-no-aviso', { AVISO: escaparRegex(PREFIXO_FALTAM), CAPTURA: '1.6-25-toque-abre-a-lista-app-fechado' });

    // 5. App aberto em outra tela; véspera.
    await roteiro('4-abrir-ajustes');
    definirRelogio(serial, vespera - 30_000);
    const blocoVespera = await esperarAviso(serial, VESPERA.slice(0, 30));
    guardar('aviso-vespera.txt', semBytes(blocoVespera));
    passo('chegou a véspera em modo avião', { modoAviao: modoAviaoLigado(serial) });
    abrirBarraDeAvisos(serial);
    await dormir(2500);
    foto('1.6-27-barra-vespera-modo-aviao');
    await roteiro('3-tocar-no-aviso', { AVISO: escaparRegex(VESPERA.slice(0, 30)), CAPTURA: '1.6-28-toque-abre-a-lista-app-aberto' });

    // 6. Canal do aviso (vibração: pendência T8).
    const canal = String(adb(serial, ['shell', 'dumpsys', 'notification', '--noredact']).stdout)
      .split('\n')
      .filter((l) => l.includes('lembretes-de-viagem'))
      .join('\n');
    guardar('canal.txt', canal);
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
