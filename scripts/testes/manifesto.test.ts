// Permissões do app no manifesto final mesclado (ponto J9 da prova técnica; PRV-02; decisão D2).
// Lê o APK gerado por `npm run app:gerar`. APK ausente, ou mais velho que app.config.ts,
// package.json ou plugins do app, conta como ausente: o teste é pulado com o motivo no nome, e o
// `npm run testar` marca a etapa como PULADO (a suíte fica INCOMPLETA, nunca "completa").
import { createRequire } from 'node:module';

import { describe, expect, it } from 'vitest';

import { estadoDoApk, mudancasDaTelaPrincipal, nomesDasMudancas, permissoesDoApk } from '../app.mjs';

const { juntarMudancas, releituraDaLetra } = createRequire(import.meta.url)('../../apps/mobile/plugins/mudancas-sem-recriar.cjs') as {
  juntarMudancas: (atual: string | undefined) => string;
  releituraDaLetra: (fonte: string) => string;
};

/** O começo da MainActivity do modelo do Expo (o que o plugin precisa achar). */
const MAIN_ACTIVITY = ['package com.campinguim.prova', '', 'import android.os.Bundle', '', 'import com.facebook.react.ReactActivity', '', 'class MainActivity : ReactActivity() {', '  override fun getMainComponentName(): String = "main"', '}', ''].join('\n');

// Lista fechada: qualquer permissão nova no app faz este teste falhar até ser conferida e
// acrescentada aqui de propósito, com o motivo.
const PERMITIDAS = {
  'android.permission.INTERNET': 'sincronização e funções do servidor',
  'android.permission.SCHEDULE_EXACT_ALARM': 'lembrete na hora certa (decisão D2, feature 1.6)',
  'android.permission.POST_NOTIFICATIONS': 'mostrar o lembrete local (Android 13 ou mais novo), pedida só com viagem com data (RET-03, feature 1.6)',
  'android.permission.RECEIVE_BOOT_COMPLETED': 'o expo-notifications agenda de novo os lembretes depois que o celular reinicia (prova F0-3, caso c; feature 1.6)',
  'android.permission.VIBRATE': 'o lembrete vibra no canal "Lembretes de viagem" (pendência T8 fechada na feature 1.6, docs/lembretes.md)',
  'com.campinguim.prova.DYNAMIC_RECEIVER_NOT_EXPORTED_PERMISSION': 'interna do Android (receptores do próprio app)',
};

const PROIBIDAS = [
  'android.permission.SYSTEM_ALERT_WINDOW',
  'android.permission.READ_EXTERNAL_STORAGE',
  'android.permission.WRITE_EXTERNAL_STORAGE',
  'android.permission.USE_EXACT_ALARM',
  'android.permission.ACCESS_FINE_LOCATION',
  'android.permission.ACCESS_COARSE_LOCATION',
  'android.permission.ACCESS_BACKGROUND_LOCATION',
  'com.google.android.c2dm.permission.RECEIVE',
  // Do firebase-messaging (avisos por servidor), bloqueadas na 1.6: o lembrete local não as usa.
  'android.permission.ACCESS_NETWORK_STATE',
  'android.permission.WAKE_LOCK',
  'com.google.android.finsky.permission.BIND_GET_INSTALL_REFERRER_SERVICE',
];

const apk = estadoDoApk();
const titulo = apk.ok ? 'manifesto final do app (ponto J9)' : `manifesto final do app (ponto J9), PULADO: ${apk.motivo}`;

describe.skipIf(!apk.ok)(titulo, () => {
  const permissoes = apk.ok ? permissoesDoApk() : [];

  it('não pede nenhuma permissão proibida', () => {
    expect(permissoes.filter((p) => PROIBIDAS.includes(p))).toEqual([]);
  });

  it('não pede selo de ícone de fabricante', () => {
    expect(permissoes.filter((p) => /badge|launcher|badger/i.test(p))).toEqual([]);
  });

  it('pede só as permissões da lista conferida', () => {
    expect(permissoes).toEqual(Object.keys(PERMITIDAS).sort());
  });
});

// 1.1-FIX (NF-07, NF-08): mudar a letra ou a densidade com o app aberto não recria a tela principal.
// Recriar derrubava a raiz em "Algo não deu certo" (QA da 1.2, rodada 1, observação 1).
describe('mudanças que não recriam a tela (1.1-FIX)', () => {
  it('o plugin junta fontScale e density à lista do modelo, sem repetir nem tirar nada', () => {
    const modelo = 'keyboard|keyboardHidden|orientation|screenSize|screenLayout|uiMode|smallestScreenSize|assetsPaths';
    expect(juntarMudancas(modelo)).toBe(`${modelo}|fontScale|density`);
    expect(juntarMudancas(`${modelo}|fontScale|density`)).toBe(`${modelo}|fontScale|density`);
    expect(juntarMudancas(undefined)).toBe('fontScale|density');
  });

  it('a tela principal pede ao React Native que releia a letra quando a configuração muda', () => {
    const nova = releituraDaLetra(MAIN_ACTIVITY);
    expect(nova).toMatch(/override fun onConfigurationChanged\(newConfig: Configuration\)/);
    // O DeviceInfoModule é interno no React Native: o módulo vai pelo nome.
    expect(nova).toMatch(/getNativeModule\("DeviceInfo"\)\s*\.let \{ it as\? LifecycleEventListener \}\s*\?\.onHostResume\(\)/);
    expect(nova).not.toMatch(/DeviceInfoModule/);
    expect(nova).toMatch(/^import android\.content\.res\.Configuration$/m);
    expect(nova).toMatch(/^import com\.facebook\.react\.bridge\.LifecycleEventListener$/m);
    expect(releituraDaLetra(nova)).toBe(nova);
    expect(() => releituraDaLetra(MAIN_ACTIVITY.replace('class MainActivity', 'class Outra'))).toThrow();
  });

  it('lê os nomes do número do manifesto (o do APK antes da correção: sem fontScale nem density)', () => {
    expect(nomesDasMudancas(0x80000fb0)).toEqual([
      'keyboard',
      'keyboardHidden',
      'orientation',
      'screenLayout',
      'uiMode',
      'screenSize',
      'smallestScreenSize',
      'assetsPaths',
    ]);
    expect(nomesDasMudancas(0xc0001fb0)).toEqual(expect.arrayContaining(['fontScale', 'density', 'uiMode']));
  });
});

describe.skipIf(!apk.ok)(apk.ok ? 'tela principal no manifesto final (1.1-FIX)' : `tela principal no manifesto final (1.1-FIX), PULADO: ${apk.motivo}`, () => {
  it('letra, densidade e tema mudam sem recriar a tela', () => {
    expect(mudancasDaTelaPrincipal()).toEqual(expect.arrayContaining(['fontScale', 'density', 'uiMode']));
  });
});
