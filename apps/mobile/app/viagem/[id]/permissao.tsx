import { useLocalSearchParams, useRouter } from 'expo-router';
import { useCallback, useEffect, useRef, useState, type ReactNode } from 'react';
import { AppState, StyleSheet, View } from 'react-native';

import { Botao, CabecalhoEtapa, Folha, MensagemErro, Rodape, Tela, Texto } from '../../../src/componentes';
import type { ContextoDeAcesso } from '../../../src/dados/acesso/contexto';
import { useBanco } from '../../../src/dados/ProvedorDoBanco';
import { sistemaDoAparelho } from '../../../src/lembretes/avisosDoSistema';
import { reagendarLembretesDaViagem, semFalhar } from '../../../src/lembretes/motor';
import {
  concluirExplicacao,
  etapaPeloEstado,
  lerEstadoDaPermissao,
  permitirAvisos,
  responderAlarmeExato,
  type EtapaDaPermissao,
} from '../../../src/lembretes/permissao';
import { textos } from '../../../src/textos';

const t = textos.notificacoes.permissao;

async function lerEtapa(ctx: ContextoDeAcesso): Promise<EtapaDaPermissao> {
  const e = await semFalhar(() => lerEstadoDaPermissao({ ctx, sistema: sistemaDoAparelho }));
  return e ? etapaPeloEstado(e) : 'pronto';
}

// Explicação antes do pedido de permissão (feature 1.6; SPEC §10; PRD RET-03; decisões D2 e P19).
// Sem protótipo (P3): composta com as peças da B2, um mascote (o do cabeçalho). Aparece uma vez, logo
// depois de a primeira viagem com data ser criada (ou ganhar data na edição), antes do pedido do
// sistema. Etapas: explicar → (pedido do Android) → alarme exato, se faltar → segue para a viagem.
// Negada: mensagem com o atalho às configurações; voltar delas com a permissão dada segue o fluxo.
// `?depois=voltar`: veio de "editar respostas" e volta para a lista que já está por baixo.
export default function PermissaoDeAvisos() {
  const { id, depois } = useLocalSearchParams<{ id: string; depois?: string }>();
  const roteador = useRouter();
  const banco = useBanco();
  const ctx = banco.estado === 'pronto' ? banco.banco.ctx : null;
  const [etapa, setEtapa] = useState<EtapaDaPermissao | null>(null);
  const [ocupado, setOcupado] = useState(false);
  const saiu = useRef(false);
  const etapaAtual = useRef(etapa);
  useEffect(() => {
    etapaAtual.current = etapa;
  }, [etapa]);

  const seguir = useCallback(async () => {
    if (saiu.current) return;
    saiu.current = true;
    if (ctx) {
      await semFalhar(() => concluirExplicacao(ctx));
      await semFalhar(() => reagendarLembretesDaViagem({ ctx, sistema: sistemaDoAparelho }, id));
    }
    if (depois === 'voltar' && roteador.canGoBack()) roteador.back();
    else roteador.replace(`/viagem/${id}`);
  }, [ctx, depois, id, roteador]);

  useEffect(() => {
    if (!ctx) return undefined;
    let vivo = true;
    const ler = () => {
      void lerEtapa(ctx).then((e) => {
        if (vivo) setEtapa(e);
      });
    };
    ler();
    // Voltando das configurações do sistema (só na etapa "negada"; nas outras, quem pediu lê a
    // resposta): a etapa segue o que a pessoa fez lá.
    const assinatura = AppState.addEventListener('change', (estado) => {
      if (estado === 'active' && etapaAtual.current === 'negada') ler();
    });
    return () => {
      vivo = false;
      assinatura.remove();
    };
  }, [ctx]);

  useEffect(() => {
    if (etapa === 'pronto') void seguir();
  }, [etapa, seguir]);

  async function agir(acao: () => Promise<EtapaDaPermissao>) {
    setOcupado(true);
    const proxima = await semFalhar(acao);
    setOcupado(false);
    setEtapa(proxima ?? 'pronto');
  }

  if (!ctx || etapa === null || etapa === 'pronto') return <Tela testID="permissao-carregando">{null}</Tela>;
  const deps = { ctx, sistema: sistemaDoAparelho };

  // Uma tela, um cabeçalho (um mascote); o que muda por etapa é o texto, o corpo e o rodapé.
  let titulo: string = t.titulo;
  let subtitulo: string | undefined = t.motivo;
  let corpo: ReactNode;
  let acoes: ReactNode;
  if (etapa === 'alarme') {
    titulo = t.alarmeTitulo;
    subtitulo = t.alarmeMotivo;
    corpo = null;
    acoes = (
      <>
        <Botao texto={t.alarmePermitir} desativado={ocupado} aoTocar={() => void agir(() => responderAlarmeExato(deps, true))} testID="permissao-alarme-abrir" />
        <Botao texto={t.alarmeSemIsso} tipo="secundario" desativado={ocupado} aoTocar={() => void agir(() => responderAlarmeExato(deps, false))} testID="permissao-alarme-sem" />
      </>
    );
  } else if (etapa === 'negada') {
    subtitulo = undefined;
    corpo = (
      <>
        <MensagemErro
          mensagem={t.negada}
          acao={t.abrirConfiguracoes}
          aoAgir={() => void semFalhar(() => sistemaDoAparelho.abrirConfiguracoes())}
          testID="permissao-negada-mensagem"
        />
        <Texto cor="textoSuave" style={estilos.dica}>
          {t.depoisNosAjustes}
        </Texto>
      </>
    );
    acoes = <Botao texto={t.seguir} tipo="secundario" aoTocar={() => void seguir()} testID="permissao-seguir" />;
  } else {
    corpo = (
      <>
        <Texto uso="rotulo" cor="textoSuave" titulo>
          {t.quando}
        </Texto>
        <Folha style={estilos.folha}>
          <Texto>{t.quandoFaltam}</Texto>
          <Texto>{t.quandoVespera}</Texto>
        </Folha>
        <Texto cor="textoSuave" style={estilos.dica}>
          {t.pedido}
        </Texto>
        <Texto cor="textoSuave" style={estilos.dica}>
          {t.depoisNosAjustes}
        </Texto>
      </>
    );
    acoes = (
      <>
        <Botao texto={t.permitir} desativado={ocupado} aoTocar={() => void agir(() => permitirAvisos(deps))} testID="permissao-permitir" />
        <Botao texto={t.agoraNao} tipo="secundario" desativado={ocupado} aoTocar={() => void seguir()} testID="permissao-agora-nao" />
      </>
    );
  }

  return (
    <Tela testID={`permissao-${etapa}`} rodape={<Rodape acoes={acoes} />}>
      <CabecalhoEtapa marca={t.marca} titulo={titulo} subtitulo={subtitulo} mascote="pose-alerta" />
      {corpo ? <View style={estilos.bloco}>{corpo}</View> : null}
    </Tela>
  );
}

const estilos = StyleSheet.create({
  bloco: { marginTop: 16, gap: 8 },
  folha: { padding: 12, gap: 12 },
  dica: { marginTop: 4 },
});
