import * as Linking from 'expo-linking';
import { createContext, useContext, useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import { StyleSheet, Text, View } from 'react-native';

import { config } from '../config';
import { cores } from '../cores';
import { useBanco } from '../dados/ProvedorDoBanco';
import { registrarAberturaDoApp, type OrigemDaAbertura } from './abertura';
import { contarEventosPorNome } from './diagnostico';
import { criarMedicaoAdiada, criarMedicaoDoApp, MEDICAO_VAZIA } from './medicaoDoApp';
import type { Medicao } from './registrador';

// Liga a medição (B6) ao app: uma instância só, sobre o banco local cifrado, entregue às telas por
// `useMedicao()`. Fica dentro do `ProvedorDoBanco` e fora das telas:
//
//   const medicao = useMedicao();
//   void medicao.registrar('trip_created', { ... });   // nunca lança erro, não precisa de await
//
// O registro de cada evento é da feature que o causa; esta peça só entrega o gancho, registra a
// abertura do app e a origem da instalação (`abertura.ts`). Como cada feature registra: docs/medicao-no-app.md.
//
// Só no ambiente local (`config.ambiente`): o link `campinguim://?verificar-medicao=1` mostra, para
// as jornadas e o QA, quantos eventos de cada nome estão guardados (só nomes e números).

const ContextoDaMedicao = createContext<Medicao>(MEDICAO_VAZIA);

/** A medição do app. Fora do provedor (teste de tela), devolve uma medição que não guarda nada. */
export const useMedicao = (): Medicao => useContext(ContextoDaMedicao);

const AMBIENTE_LOCAL = config.ambiente === 'local';
const ETIQUETA = '[campinguim:medicao]';

type Props = {
  children: ReactNode;
  /**
   * De onde veio a abertura. Padrão: `icon`. A feature 1.6 passa aqui a leitura do toque no lembrete
   * (`notification`); a 2.4, a do link de convite (`invite_link`).
   */
  origemDaAbertura?: () => OrigemDaAbertura | Promise<OrigemDaAbertura>;
};

export function ProvedorDaMedicao({ children, origemDaAbertura }: Props) {
  const banco = useBanco();
  const adiada = useMemo(() => criarMedicaoAdiada(), []);
  const [real, setReal] = useState<Medicao | null>(null);
  const aberturaRegistrada = useRef(false);
  // Sempre a leitura mais nova, sem refazer o efeito abaixo quando a função é recriada a cada passada.
  const lerOrigem = useRef(origemDaAbertura);
  useEffect(() => {
    lerOrigem.current = origemDaAbertura;
  }, [origemDaAbertura]);

  useEffect(() => {
    if (banco.estado === 'abrindo') return;
    if (banco.estado === 'erro') {
      adiada.ligar(null);
      return;
    }
    let vivo = true;
    criarMedicaoDoApp(banco.banco.ctx, {
      aoRecusar: (nome, erros) => {
        if (AMBIENTE_LOCAL) console.warn(`${ETIQUETA} evento recusado ${nome}: ${erros.join('; ')}`);
      },
    })
      .then(async (medicao) => {
        adiada.ligar(medicao);
        if (!vivo) return;
        setReal(medicao);
        // A abertura conta uma vez por vez que o app começa (não a cada volta do segundo plano).
        if (aberturaRegistrada.current) return;
        aberturaRegistrada.current = true;
        let origem: OrigemDaAbertura = 'icon';
        try {
          origem = (await lerOrigem.current?.()) ?? 'icon';
        } catch {
          // sem a origem, a abertura vale como pelo ícone
        }
        await registrarAberturaDoApp({ medicao, ctx: banco.banco.ctx, origem });
      })
      .catch((erro: unknown) => {
        adiada.ligar(null);
        console.error(`${ETIQUETA} erro ao ligar: ${erro instanceof Error ? erro.message : String(erro)}`);
      });
    return () => {
      vivo = false;
    };
  }, [banco, adiada]);

  return (
    <ContextoDaMedicao.Provider value={adiada.medicao}>
      {children}
      {AMBIENTE_LOCAL && real && banco.estado === 'pronto' ? <VerificacaoPorLink ctx={banco.banco.ctx} /> : null}
    </ContextoDaMedicao.Provider>
  );
}

// ---- Só no ambiente local: contagem dos eventos guardados, pedida por link ---------------------

function pediuVerificacao(url: string | null): boolean {
  if (!url) return false;
  return Linking.parse(url).queryParams?.['verificar-medicao'] === '1';
}

function VerificacaoPorLink({ ctx }: { ctx: Parameters<typeof contarEventosPorNome>[0] }) {
  const url = Linking.useLinkingURL();
  const pedida = pediuVerificacao(url);
  const [contagem, setContagem] = useState<Record<string, number> | null>(null);

  useEffect(() => {
    if (!pedida) return;
    let vivo = true;
    contarEventosPorNome(ctx)
      .then((c) => {
        console.info(`${ETIQUETA} contagem ${JSON.stringify(c)}`);
        if (vivo) setContagem(c);
      })
      .catch((erro: unknown) => {
        console.error(`${ETIQUETA} contagem falhou: ${erro instanceof Error ? erro.message : String(erro)}`);
      });
    return () => {
      vivo = false;
    };
  }, [pedida, url, ctx]);

  if (!pedida || !contagem) return null;
  // Só nomes técnicos de evento e números: nenhuma frase da interface, nenhuma propriedade.
  const linhas = Object.entries(contagem).sort(([a], [b]) => a.localeCompare(b));
  return (
    <View style={estilos.painel} testID="verificacao-medicao">
      {linhas.map(([nome, n]) => {
        const resumo = `${nome}=${n}`;
        return (
          <Text key={nome} style={estilos.linha} testID={`medicao-${nome}`}>
            {resumo}
          </Text>
        );
      })}
    </View>
  );
}

const estilos = StyleSheet.create({
  painel: { position: 'absolute', left: 16, right: 16, bottom: 48, padding: 16, gap: 4, borderRadius: 12, backgroundColor: cores.acento },
  linha: { color: cores.fundo, fontSize: 13, lineHeight: 18 },
});
