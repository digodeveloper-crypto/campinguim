// 1.1-FIX (NF-07, NF-08; QA da 1.2, rodada 1, observação 1): a raiz do app não pode cair em "Algo
// não deu certo" quando o Android recria a tela (por exemplo, ao mudar a letra do sistema com o app
// aberto). Na tela recriada o roteador global do expo-router ainda não está ligado ("The imperative
// router is unavailable before the first render has finished"): a raiz navega só pelo roteador da
// própria árvore (`useRouter`) e só depois que o navegador montou (`useRootNavigationState`).
// A raiz roda aqui no Node, sem celular: React, a camada nativa e o banco são trocados por versões
// de teste, e um pequeno laço faz o papel do React (estado, efeitos e nova renderização).
import type { ReactElement } from 'react';
import { beforeEach, describe, expect, it, vi } from 'vitest';

import type { DestinoDaRaiz } from './navegacao';

type Efeito = () => unknown;

const react = vi.hoisted(() => {
  const s = {
    estados: [] as unknown[],
    refs: [] as { current: unknown }[],
    deps: [] as (readonly unknown[] | undefined)[],
    pendentes: [] as Efeito[],
    indice: 0,
    sujo: false,
  };
  return s;
});

vi.mock('react', async (original) => ({
  ...(await original<typeof import('react')>()),
  useState: (inicial: unknown) => {
    const i = react.indice++;
    if (!(i in react.estados)) react.estados[i] = inicial;
    const mudar = (valor: unknown) => {
      react.estados[i] = typeof valor === 'function' ? (valor as (v: unknown) => unknown)(react.estados[i]) : valor;
      react.sujo = true;
    };
    return [react.estados[i], mudar];
  },
  useRef: (inicial: unknown) => {
    const i = react.indice++;
    react.refs[i] ??= { current: inicial };
    return react.refs[i];
  },
  useEffect: (efeito: Efeito, deps?: readonly unknown[]) => {
    const i = react.indice++;
    const antes = react.deps[i];
    const mudou = !deps || !antes || deps.length !== antes.length || deps.some((d, j) => !Object.is(d, antes[j]));
    if (mudou) {
      react.deps[i] = deps;
      react.pendentes.push(efeito);
    }
  },
}));

const navegacao = vi.hoisted(() => ({
  chamadas: [] as string[],
  estadoRaiz: undefined as { key?: string } | undefined,
  /** Uma identidade nova a cada renderização, como acontece quando o modo de transição muda. */
  roteadorNovoACadaVez: false,
}));

function roteadorDaArvore() {
  return {
    replace: (href: string) => navegacao.chamadas.push(`replace ${href}`),
    push: (href: string) => navegacao.chamadas.push(`push ${href}`),
  };
}
let roteador = roteadorDaArvore();

vi.mock('expo-router', () => {
  // O roteador global de uma tela recriada: ainda não ligado à árvore nova.
  const desligado = () => {
    throw new Error('The imperative router is unavailable before the first render has finished.');
  };
  return {
    router: { replace: desligado, push: desligado, navigate: desligado, back: desligado, canGoBack: desligado },
    useRouter: () => {
      if (navegacao.roteadorNovoACadaVez) roteador = roteadorDaArvore();
      return roteador;
    },
    useRootNavigationState: () => navegacao.estadoRaiz,
  };
});

vi.mock('react-native', () => ({ StyleSheet: { create: <T>(estilos: T) => estilos }, View: 'View' }));
vi.mock('../componentes', () => ({ MensagemErro: function MensagemErro() { return null; } }));
vi.mock('../tema', () => ({ useTema: () => ({ cores: { fundo: '#ffffff' } }), tokens: { espaco: { margemTela: 16 } } }));
vi.mock('../textos', () => ({ textos: { estadosGerais: { erro: 'erro' } } }));
vi.mock('../dados/ProvedorDoBanco', () => ({ useBanco: () => ({ estado: 'pronto', banco: { ctx: {} } }) }));

const dados = vi.hoisted(() => ({ viagens: [] as { id: string; status: string }[], vista: null as string | null, falhar: false }));
vi.mock('../dados/acesso/viagens', () => ({
  listarViagens: () => (dados.falhar ? Promise.reject(new Error('banco fechado')) : Promise.resolve(dados.viagens)),
}));
vi.mock('../dados/acesso/local', () => ({ lerEstado: () => Promise.resolve(dados.vista) }));

const { default: Raiz } = await import('../../app/index');
const { passosDaRaiz } = await import('./navegacao');

/** Renderiza a raiz e roda efeitos e promessas até ela parar de mudar. Devolve o `testID` da tela. */
async function renderizar(): Promise<string> {
  let tela: ReactElement<{ testID?: string }> | null = null;
  for (let volta = 0; volta < 20; volta++) {
    react.indice = 0;
    react.sujo = false;
    tela = Raiz() as ReactElement<{ testID?: string }>;
    const efeitos = react.pendentes.splice(0);
    for (const e of efeitos) e();
    await new Promise((resolve) => setTimeout(resolve, 0));
    if (!react.sujo && react.pendentes.length === 0) break;
  }
  return tela?.props.testID ?? '';
}

beforeEach(() => {
  Object.assign(react, { estados: [], refs: [], deps: [], pendentes: [], indice: 0, sujo: false });
  Object.assign(navegacao, { chamadas: [], estadoRaiz: { key: 'raiz' }, roteadorNovoACadaVez: false });
  roteador = roteadorDaArvore();
  dados.viagens = [{ id: 'v1', status: 'packing' }];
  dados.vista = '1';
  dados.falhar = false;
  vi.spyOn(console, 'error').mockImplementation(() => undefined);
});

describe('raiz numa tela recriada (1.1-FIX)', () => {
  it('abre direto na viagem em andamento, com o Início por baixo, sem cair no erro', async () => {
    expect(await renderizar()).toBe('raiz');
    expect(navegacao.chamadas).toEqual(['replace /inicio', 'push /viagem/v1']);
  });

  it('espera o navegador montar antes de navegar', async () => {
    navegacao.estadoRaiz = undefined;
    expect(await renderizar()).toBe('raiz');
    expect(navegacao.chamadas).toEqual([]);
    navegacao.estadoRaiz = { key: 'raiz' };
    expect(await renderizar()).toBe('raiz');
    expect(navegacao.chamadas).toEqual(['replace /inicio', 'push /viagem/v1']);
  });

  it('navega uma vez só, mesmo que o roteador mude a cada renderização', async () => {
    navegacao.roteadorNovoACadaVez = true;
    await renderizar();
    await renderizar();
    expect(navegacao.chamadas).toEqual(['replace /inicio', 'push /viagem/v1']);
  });

  it.each([
    ['primeira vez', [], null, ['replace /abertura']],
    ['abertura já vista, sem viagem', [], '1', ['replace /viagem/nova']],
    ['duas em andamento', [{ id: 'a', status: 'planning' }, { id: 'b', status: 'packing' }], '1', ['replace /inicio']],
  ] as const)('%s', async (_caso, viagens, vista, esperado) => {
    dados.viagens = [...viagens];
    dados.vista = vista;
    expect(await renderizar()).toBe('raiz');
    expect(navegacao.chamadas).toEqual(esperado);
  });

  it('o banco que falha ao ler ainda mostra o erro da raiz', async () => {
    dados.falhar = true;
    expect(await renderizar()).toBe('raiz-erro');
    expect(navegacao.chamadas).toEqual([]);
  });
});

describe('passosDaRaiz (P1)', () => {
  it.each<[DestinoDaRaiz, string[]]>([
    [{ tela: 'abertura' }, ['replace /abertura']],
    [{ tela: 'nova' }, ['replace /viagem/nova']],
    [{ tela: 'inicio' }, ['replace /inicio']],
    [{ tela: 'viagem', id: 'x' }, ['replace /inicio', 'push /viagem/x']],
  ])('%j', (destino, esperado) => {
    expect(passosDaRaiz(destino).map((p) => `${p.acao} ${p.href}`)).toEqual(esperado);
  });
});
