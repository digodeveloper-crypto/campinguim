import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

import { describe, expect, it } from 'vitest';

import { acoesDaBarra } from './acoesDaBarra';

// Decisão P37: a barra do alto da lista tem sempre DUAS ações (nunca três), e a segunda muda com a saída.
describe('ações da barra da lista (P37)', () => {
  it('enquanto a lista se monta: "Adicionar item" e "Editar respostas"', () => {
    expect(acoesDaBarra('planning')).toEqual(['adicionar', 'editar']);
    expect(acoesDaBarra('packing')).toEqual(['adicionar', 'editar']);
  });

  it('depois da saída: "Adicionar item" e "Faltou algo"; "Editar respostas" some', () => {
    for (const status of ['traveling', 'returning']) {
      expect(acoesDaBarra(status)).toEqual(['adicionar', 'faltou']);
      expect(acoesDaBarra(status)).not.toContain('editar');
    }
  });

  it('viagem fechada: só "Adicionar item" (P43)', () => {
    expect(acoesDaBarra('closed')).toEqual(['adicionar']);
  });

  it('volta concluída (returning): "Adicionar item" e "Checklist da volta"; "Faltou algo" sai (P45)', () => {
    expect(acoesDaBarra('returning', true)).toEqual(['adicionar', 'volta']);
    expect(acoesDaBarra('returning', false)).toEqual(['adicionar', 'faltou']);
    // A volta concluída só muda a barra em returning.
    expect(acoesDaBarra('traveling', true)).toEqual(['adicionar', 'faltou']);
    expect(acoesDaBarra('packing', true)).toEqual(['adicionar', 'editar']);
    expect(acoesDaBarra('closed', true)).toEqual(['adicionar']);
  });

  it('nunca mais de duas ações, em nenhum estado da viagem', () => {
    for (const status of ['planning', 'packing', 'traveling', 'returning', 'closed', 'desconhecido']) {
      expect(acoesDaBarra(status).length).toBeLessThanOrEqual(2);
      expect(acoesDaBarra(status, true).length).toBeLessThanOrEqual(2);
    }
  });

  it('"Faltou algo" nunca aparece junto de "Editar respostas"', () => {
    for (const status of ['planning', 'packing', 'traveling', 'returning', 'closed']) {
      const acoes = acoesDaBarra(status);
      expect(acoes.includes('faltou') && acoes.includes('editar')).toBe(false);
    }
  });

  it('a tela da lista passa o estado da viagem à barra', () => {
    const aqui = path.dirname(fileURLToPath(import.meta.url));
    const tela = fs.readFileSync(path.join(aqui, '../../app/viagem/[id]/index.tsx'), 'utf8');
    expect(tela).toMatch(/<AcoesDaLista[\s\S]*?status=\{viagem\.status\}/);
  });

  it('a tela passa a volta concluída à barra e "Checklist da volta" abre o checklist (P45)', () => {
    const aqui = path.dirname(fileURLToPath(import.meta.url));
    const tela = fs.readFileSync(path.join(aqui, '../../app/viagem/[id]/index.tsx'), 'utf8');
    expect(tela).toMatch(/<AcoesDaLista[\s\S]*?voltaConcluida=\{emCasa\}[\s\S]*?aoAbrirVolta=\{\(\) => router\.push\(`\/viagem\/\$\{viagem\.id\}\/volta`\)\}/);
    const barra = fs.readFileSync(path.join(aqui, 'AcoesDaLista.tsx'), 'utf8');
    expect(barra).toContain('acoesDaBarra(status, voltaConcluida)');
    expect(barra).toMatch(/texto=\{textos\.volta\.titulo\}[\s\S]*?testID="checklist-volta-lista"/);
  });
});
