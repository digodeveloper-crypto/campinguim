import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

import { describe, expect, it } from 'vitest';

import { jaSaiu } from '../estadia/disponibilidade';
import { marcaDaEtapa } from '../componentes/estados';
import { progressoFalado, textoDoQueFalta } from './marcacao/falas';

// P41 (observação do QA): depois da saída a Lista não é mais a parada "Carregar".
const aberta = { feitos: 3, total: 6, faltam: 3, completo: false };
const fechada = { feitos: 6, total: 6, faltam: 0, completo: true };
const aqui = path.dirname(fileURLToPath(import.meta.url));

describe('a Lista depois da saída (P41)', () => {
  it('traveling e returning já saíram; planning, packing, closed e nulo não', () => {
    expect(jaSaiu('traveling')).toBe(true);
    expect(jaSaiu('returning')).toBe(true);
    for (const status of ['planning', 'packing', 'closed', null]) expect(jaSaiu(status)).toBe(false);
  });

  it('antes da saída a frase segue sendo a do carro', () => {
    expect(textoDoQueFalta(aberta, 'packing')).toBe('Faltam 3 para o carro.');
    expect(textoDoQueFalta(fechada, 'packing')).toBe('Tudo no carro. Parada 2 concluída.');
    expect(textoDoQueFalta(aberta)).toBe('Faltam 3 para o carro.');
  });

  it('depois da saída a frase é a da estadia, com ou sem carga fechada', () => {
    for (const status of ['traveling', 'returning']) {
      for (const p of [aberta, fechada]) {
        const frase = textoDoQueFalta(p, status);
        expect(frase).toBe('Viagem em andamento. Toque em “Faltou algo” se precisar.');
        expect(frase).not.toMatch(/para o carro|Parada 2/);
      }
    }
  });

  it('com a volta concluída (returning), a frase é a da volta e leva a "Em casa" (P45)', () => {
    for (const p of [aberta, fechada]) {
      const frase = textoDoQueFalta(p, 'returning', true);
      expect(frase).toBe('Volta concluída. Toque em “Em casa” para fechar a viagem.');
      expect(frase).not.toMatch(/Faltou algo|para o carro/);
    }
    // Sem a volta concluída, ou fora de returning, nada muda.
    expect(textoDoQueFalta(aberta, 'returning', false)).toBe('Viagem em andamento. Toque em “Faltou algo” se precisar.');
    expect(textoDoQueFalta(aberta, 'traveling', true)).toBe('Viagem em andamento. Toque em “Faltou algo” se precisar.');
    expect(progressoFalado(aberta, 'returning', true)).toBe('Progresso da lista: 3 de 6 no carro. Volta concluída. Toque em “Em casa” para fechar a viagem.');
  });

  it('a marca do cabeçalho da parada da Volta diz "Volta" (P45)', () => {
    expect(marcaDaEtapa({ parada: 'volta' })).toMatch(/Volta/);
    expect(marcaDaEtapa({ parada: 'volta' })).not.toMatch(/No camping|Carregar/);
  });

  it('o nome falado do progresso usa a mesma frase', () => {
    expect(progressoFalado(aberta, 'traveling')).toBe('Progresso da lista: 3 de 6 no carro. Viagem em andamento. Toque em “Faltou algo” se precisar.');
    expect(progressoFalado(aberta, 'packing')).toBe('Progresso da lista: 3 de 6 no carro. Faltam 3 para o carro.');
  });

  it('a marca do cabeçalho da parada do camping não diz "Carregar"', () => {
    expect(marcaDaEtapa({ parada: 'camping' })).not.toMatch(/Carregar/);
    expect(marcaDaEtapa({ parada: 'carregar' })).toMatch(/Carregar/);
  });

  it('a tela da Lista escolhe a parada pelo estado da viagem e passa o estado ao painel do progresso', () => {
    const tela = fs.readFileSync(path.join(aqui, '../../app/viagem/[id]/index.tsx'), 'utf8');
    // Com a volta concluída (`emCasa`), a parada é a da Volta (P45).
    expect(tela).toMatch(/const parada = emCasa \? 'volta' : jaSaiu\(viagem\.status\) \? 'camping' : 'carregar'/);
    expect(tela).toMatch(/const emCasa = useEmCasaDisponivel\(/);
    expect(tela).toContain('<Rota atual={parada} />');
    expect(tela).toContain('marcaDaEtapa({ parada })');
    expect(tela).toMatch(/<PainelDaMarcacao[^>]*status=\{viagem\.status\}/);
    expect(tela).toMatch(/<PainelDaMarcacao[^>]*voltaConcluida=\{emCasa\}/);
  });
});
