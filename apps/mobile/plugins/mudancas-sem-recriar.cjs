// Plugin local (1.1-FIX; NF-07, NF-08; docs/viagens.md §9): a tela principal do app não é recriada quando a pessoa muda
// o tamanho da letra (`fontScale`) ou do conteúdo (`density`) com o app aberto. Recriar a tela
// derrubava a raiz em "Algo não deu certo" (QA da 1.2, rodada 1, observação 1). O modelo do Expo já
// traz `uiMode` (tema escuro) e os outros; este plugin só acrescenta o que falta, sem tirar nada.
// A densidade nova chega às telas sozinha. A letra não: o React Native só relê a letra do sistema
// quando o app volta do segundo plano (`DeviceInfoModule.onHostResume`; a classe é interna, então
// o módulo é pedido pelo nome, "DeviceInfo"). Por isso a tela principal
// pede essa releitura assim que a configuração muda; a letra nova chega pelo `useWindowDimensions`.
const { withAndroidManifest, withMainActivity } = require('expo/config-plugins');

const SEM_RECRIAR = ['fontScale', 'density'];
const MARCA = '1.1-FIX';

/** Junta as mudanças à lista do `android:configChanges`, sem repetir e sem tirar nenhuma. */
function juntarMudancas(atual, novas = SEM_RECRIAR) {
  const lista = String(atual ?? '')
    .split('|')
    .map((m) => m.trim())
    .filter(Boolean);
  for (const m of novas) if (!lista.includes(m)) lista.push(m);
  return lista.join('|');
}

const IMPORTS = ['android.content.res.Configuration', 'com.facebook.react.ReactApplication', 'com.facebook.react.bridge.LifecycleEventListener'];

const METODO = `
  // ${MARCA}: a letra do sistema mudou com o app aberto (fontScale no configChanges, sem recriar a
  // tela). O React Native só relê a letra ao voltar do segundo plano; aqui ele relê na hora.
  override fun onConfigurationChanged(newConfig: Configuration) {
    super.onConfigurationChanged(newConfig)
    (application as? ReactApplication)?.reactHost?.currentReactContext
      ?.getNativeModule("DeviceInfo")
      .let { it as? LifecycleEventListener }
      ?.onHostResume()
  }
`;

/** Acrescenta à MainActivity (Kotlin) a releitura da letra quando a configuração muda. Idempotente. */
function releituraDaLetra(fonte) {
  if (fonte.includes(`// ${MARCA}:`)) return fonte;
  if (/override fun onConfigurationChanged/.test(fonte)) {
    throw new Error('mudancas-sem-recriar: a MainActivity já tem onConfigurationChanged; junte a releitura da letra à mão');
  }
  let saida = fonte;
  for (const imp of IMPORTS) {
    if (!new RegExp(`^import ${imp.replace(/\./g, '\\.')}$`, 'm').test(saida)) {
      saida = saida.replace(/^(package [^\n]+\n)/, `$1\nimport ${imp}`);
    }
  }
  const classe = /class MainActivity\s*:\s*ReactActivity\(\)\s*\{\n/.exec(saida);
  if (!classe) throw new Error('mudancas-sem-recriar: não achei a classe MainActivity');
  const fim = classe.index + classe[0].length;
  return saida.slice(0, fim) + METODO.replace(/^\n/, '') + '\n' + saida.slice(fim);
}

function withMudancasSemRecriar(config) {
  config = withAndroidManifest(config, (cfg) => {
    const app = cfg.modResults.manifest.application?.[0];
    const principal = app?.activity?.find((a) => a.$['android:name'] === '.MainActivity');
    if (!principal) throw new Error('mudancas-sem-recriar: não achei a .MainActivity no manifesto');
    principal.$['android:configChanges'] = juntarMudancas(principal.$['android:configChanges']);
    return cfg;
  });
  return withMainActivity(config, (cfg) => {
    if (cfg.modResults.language !== 'kt') throw new Error('mudancas-sem-recriar: a MainActivity não é Kotlin');
    cfg.modResults.contents = releituraDaLetra(cfg.modResults.contents);
    return cfg;
  });
}

module.exports = withMudancasSemRecriar;
module.exports.juntarMudancas = juntarMudancas;
module.exports.releituraDaLetra = releituraDaLetra;
module.exports.SEM_RECRIAR = SEM_RECRIAR;
