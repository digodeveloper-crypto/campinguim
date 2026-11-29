// Travas das telas (pendência T9 da Base, `docs/decisoes-da-base.md`), feitas na primeira tela de
// produto (1.1) e válidas para todas as telas seguintes:
//   1. no máximo um mascote por tela (DESIGN.md 8), e nunca em linha de lista ou campo;
//   2. a barra de status segue o tema claro ou escuro (não fica fixa em "dark").
// As telas não rodam no Node; a trava lê o código-fonte. Cada tela de `app/` soma os mascotes que ela
// desenha e os dos componentes de tela que ela usa (`src/viagens/*.tsx`, e os de outras features
// quando entrarem em `PASTAS_DE_COMPONENTES`). Mascote em ramos que se excluem conta duas vezes: a
// trava é mais rígida que a tela, nunca mais frouxa.
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

import { describe, expect, it } from 'vitest';

const MOBILE = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', '..');
const APP = path.join(MOBILE, 'app');
/** Componentes de tela (montam pedaços de tela com Rota, cabeçalho ou mascote). */
const PASTAS_DE_COMPONENTES = [path.join(MOBILE, 'src', 'viagens'), path.join(MOBILE, 'src', 'emBreve'), path.join(MOBILE, 'src', 'lista'), path.join(MOBILE, 'src', 'volta')];
/** A galeria é ferramenta de desenvolvimento (só no ambiente local) e mostra os componentes um a um. */
const FORA = [path.join(APP, 'galeria')];

function arquivosTsx(pasta: string): string[] {
  return fs.readdirSync(pasta, { withFileTypes: true }).flatMap((d) => {
    const caminho = path.join(pasta, d.name);
    if (FORA.includes(caminho)) return [];
    if (d.isDirectory()) return arquivosTsx(caminho);
    return d.name.endsWith('.tsx') ? [caminho] : [];
  });
}

/** Sem comentários, para um mascote citado em comentário não contar. */
function semComentarios(fonte: string): string {
  return fonte.replace(/\/\*[\s\S]*?\*\//g, '').replace(/(^|[^:])\/\/.*$/gm, '$1');
}

/** As tags JSX de um componente, com as propriedades (até o fim da tag de abertura). */
function tags(fonte: string, nome: string): string[] {
  return [...fonte.matchAll(new RegExp(`<${nome}\\b([^>]|=>)*>`, 'g'))].map((m) => m[0]);
}

/**
 * Quantos mascotes o código desenha: `<Mascote>`, a `<Rota>` com parada atual e mascote (o padrão
 * dela; `comMascote={false}` desenha o ponto) e o `<CabecalhoEtapa mascote=...>`.
 */
export function mascotesNoFonte(fonte: string, componentes: Record<string, number> = {}): number {
  const limpo = semComentarios(fonte);
  const diretos = tags(limpo, 'Mascote').length;
  const naRota = tags(limpo, 'Rota').filter((t) => /\batual=/.test(t) && !/comMascote=\{false\}/.test(t)).length;
  const noCabecalho = tags(limpo, 'CabecalhoEtapa').filter((t) => /\bmascote=/.test(t)).length;
  const deComponentes = Object.entries(componentes).reduce((soma, [nome, n]) => soma + tags(limpo, nome).length * n, 0);
  return diretos + naRota + noCabecalho + deComponentes;
}

function mascotesDosComponentes(): Record<string, number> {
  const contagem: Record<string, number> = {};
  for (const arquivo of PASTAS_DE_COMPONENTES.flatMap(arquivosTsx)) {
    const fonte = fs.readFileSync(arquivo, 'utf8');
    for (const m of fonte.matchAll(/export function ([A-Z]\w*)/g)) {
      if (m[1]) contagem[m[1]] = mascotesNoFonte(fonte);
    }
  }
  return contagem;
}

describe('trava: no máximo um mascote por tela (T9, DESIGN.md 8)', () => {
  const componentes = mascotesDosComponentes();
  const telas = arquivosTsx(APP).filter((a) => !path.basename(a).startsWith('_'));

  it('acha as telas da 1.1', () => {
    const nomes = telas.map((a) => path.relative(APP, a).replace(/\\/g, '/'));
    expect(nomes).toEqual(expect.arrayContaining(['index.tsx', 'abertura.tsx', 'inicio.tsx', 'viagem/nova.tsx', 'viagem/[id]/index.tsx']));
  });

  it.each(telas.map((a) => [path.relative(MOBILE, a).replace(/\\/g, '/'), a]))('%s desenha no máximo um mascote', (_nome, arquivo) => {
    expect(mascotesNoFonte(fs.readFileSync(arquivo, 'utf8'), componentes)).toBeLessThanOrEqual(1);
  });

  it('cada componente de tela desenha no máximo um mascote, e a linha da viagem (lista) nenhum', () => {
    for (const [nome, n] of Object.entries(componentes)) expect(n, nome).toBeLessThanOrEqual(1);
    expect(componentes.LinhaDaViagem).toBe(0);
  });

  it('a trava pega a tela com dois mascotes (prova de que falha quando deve)', () => {
    expect(mascotesNoFonte('<Rota atual="preparar" />\n<Mascote arte="principal" largura={176} />')).toBe(2);
    expect(mascotesNoFonte('<CabecalhoEtapa marca={m} titulo={t} mascote="pose-alerta" />\n<Rota atual="carregar" />')).toBe(2);
    expect(mascotesNoFonte('<Formulario />\n<Mascote arte="icone" largura={24} />', { Formulario: 1 })).toBe(2);
    // A rota sem mascote (ponto cheio) e o mascote em comentário não contam.
    expect(mascotesNoFonte('<CabecalhoEtapa mascote="pose-alerta" />\n<Rota atual="volta" comMascote={false} />\n// <Mascote />')).toBe(1);
  });
});

describe('trava: a barra de status segue o tema (T9)', () => {
  const arquivos = [...arquivosTsx(APP), ...arquivosTsx(path.join(MOBILE, 'src'))];
  const comBarra = arquivos.filter((a) => /<StatusBar\b/.test(fs.readFileSync(a, 'utf8')));

  it('a raiz e a Tela desenham a barra de status', () => {
    const nomes = comBarra.map((a) => path.relative(MOBILE, a).replace(/\\/g, '/'));
    expect(nomes).toEqual(expect.arrayContaining(['app/_layout.tsx', 'src/componentes/Tela.tsx']));
  });

  it.each(comBarra.map((a) => [path.relative(MOBILE, a).replace(/\\/g, '/'), a]))('%s: ícones claros no escuro e escuros no claro', (_nome, arquivo) => {
    for (const tag of tags(fs.readFileSync(arquivo, 'utf8'), 'StatusBar')) {
      expect(tag).toMatch(/style=\{escuro \? 'light' : 'dark'\}/);
    }
  });
});

// 1.1-FIX: quando o Android recria a tela, o `router` global do expo-router fica desligado até a
// árvore nova terminar de montar ("The imperative router is unavailable before the first render has
// finished"), e a raiz caía em "Algo não deu certo". As telas navegam pelo roteador da própria árvore.
describe('trava: as telas navegam pelo roteador da árvore (1.1-FIX)', () => {
  const arquivos = [...arquivosTsx(APP), ...arquivosTsx(path.join(MOBILE, 'src'))];

  /** O código importa o `router` global do expo-router? */
  function usaRouterGlobal(fonte: string): boolean {
    return [...semComentarios(fonte).matchAll(/import\s*\{([^}]*)\}\s*from\s*'expo-router'/g)].some((m) => /(^|,)\s*router\s*(,|$)/.test(m[1] ?? ''));
  }

  it.each(arquivos.map((a) => [path.relative(MOBILE, a).replace(/\\/g, '/'), a]))('%s não usa o router global', (_nome, arquivo) => {
    expect(usaRouterGlobal(fs.readFileSync(arquivo, 'utf8'))).toBe(false);
  });

  it('a trava pega o router global (prova de que falha quando deve)', () => {
    expect(usaRouterGlobal("import { router } from 'expo-router';")).toBe(true);
    expect(usaRouterGlobal("import { router, useLocalSearchParams } from 'expo-router';")).toBe(true);
    expect(usaRouterGlobal("import { useLocalSearchParams, useRouter } from 'expo-router';")).toBe(false);
  });

  it('a raiz espera o navegador montar antes de navegar', () => {
    const raiz = semComentarios(fs.readFileSync(path.join(APP, 'index.tsx'), 'utf8'));
    expect(raiz).toMatch(/useRootNavigationState\(\)/);
    expect(raiz).toMatch(/useRouter\(\)/);
  });
});
