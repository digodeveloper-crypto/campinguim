import { useFocusEffect, useRouter } from 'expo-router';
import { useCallback, useState } from 'react';
import { StyleSheet, View } from 'react-native';

import { Botao, CabecalhoEtapa, CaixaMarcar, Folha, Mensagem, MensagemErro, Tela, Texto } from '../../src/componentes';
import { useBanco } from '../../src/dados/ProvedorDoBanco';
import { sistemaDoAparelho } from '../../src/lembretes/avisosDoSistema';
import { lembretesLigados, ligarLembretes, semFalhar } from '../../src/lembretes/motor';
import { lerPermissaoDoAviso, pedirPermissaoDoAviso } from '../../src/lembretes/permissao';
import type { PermissaoDeAviso } from '../../src/lembretes/sistema';
import { textos } from '../../src/textos';

const t = textos.ajustesDoApp;

type Estado = { ligados: boolean; permissao: PermissaoDeAviso; alarmeExato: boolean };

// Ajustes mínima (feature 1.6; SPEC §7 "Mapa do app" e §10; PRD E1-08 "pode ser desligada", NF-06,
// RET-08; decisões P1 e P3). Sem protótipo: composta com as peças da B2, sem mascote. Na 0.1.0, só a
// chave "lembretes de viagem" e o estado dos avisos no aparelho. Os avisos de grupo e de reativação
// (RET-08) entram com as features deles; conta, privacidade e sobre, nas etapas 2 e 3.
export default function Ajustes() {
  const roteador = useRouter();
  const banco = useBanco();
  const ctx = banco.estado === 'pronto' ? banco.banco.ctx : null;
  const [estado, setEstado] = useState<Estado | null>(null);
  const [anuncio, setAnuncio] = useState<string | null>(null);
  const [ocupado, setOcupado] = useState(false);

  const ler = useCallback(async () => {
    if (!ctx) return;
    const [ligados, permissao, alarmeExato] = await Promise.all([
      lembretesLigados(ctx),
      semFalhar(() => lerPermissaoDoAviso({ ctx, sistema: sistemaDoAparelho })),
      semFalhar(() => sistemaDoAparelho.lerAlarmeExato()),
    ]);
    setEstado({ ligados, permissao: permissao ?? 'concedida', alarmeExato: alarmeExato ?? true });
  }, [ctx]);

  // Lê de novo ao voltar das configurações do sistema.
  useFocusEffect(
    useCallback(() => {
      void ler();
    }, [ler]),
  );

  async function mudarLembretes(ligar: boolean) {
    if (!ctx) return;
    setOcupado(true);
    await semFalhar(() => ligarLembretes({ ctx, sistema: sistemaDoAparelho }, ligar));
    setOcupado(false);
    setAnuncio(ligar ? t.lembretesLigados : t.lembretesDesligados);
    await ler();
  }

  async function permitir() {
    if (!ctx) return;
    await semFalhar(() => pedirPermissaoDoAviso({ ctx, sistema: sistemaDoAparelho }));
    await ler();
  }

  async function alarmeExato() {
    await semFalhar(() => sistemaDoAparelho.pedirAlarmeExato());
    await ler();
  }

  const voltar = () => (roteador.canGoBack() ? roteador.back() : roteador.replace('/inicio'));

  return (
    <Tela testID="ajustes">
      <CabecalhoEtapa marca={textos.app.nome} titulo={t.titulo} subtitulo={t.intro} aoVoltar={voltar} />
      {estado ? (
        <View style={estilos.secao}>
          <Texto uso="rotulo" cor="textoSuave" titulo>
            {t.notificacoes}
          </Texto>
          <Folha style={estilos.folha}>
            <CaixaMarcar
              texto={t.lembretesDeViagem}
              marcada={estado.ligados}
              desativado={ocupado}
              aoMudar={(ligar) => void mudarLembretes(ligar)}
              testID="ajustes-lembretes"
            />
            <Texto cor="textoSuave">{t.lembretesDetalhe}</Texto>
          </Folha>
          <Mensagem texto={anuncio} testID="ajustes-anuncio" />
          {estado.ligados && estado.permissao === 'negada' ? (
            <MensagemErro
              mensagem={textos.notificacoes.permissao.negada}
              acao={textos.notificacoes.permissao.abrirConfiguracoes}
              aoAgir={() => void semFalhar(() => sistemaDoAparelho.abrirConfiguracoes())}
              testID="ajustes-negada"
            />
          ) : null}
          {estado.ligados && estado.permissao === 'nao-pedida' ? (
            <Folha style={estilos.folha} testID="ajustes-nao-pedida">
              <Texto>{t.avisosNaoPedidos}</Texto>
              <Botao tipo="secundario" texto={t.permitirAvisos} aoTocar={() => void permitir()} testID="ajustes-permitir" />
            </Folha>
          ) : null}
          {estado.ligados && estado.permissao === 'concedida' && !estado.alarmeExato ? (
            <Folha style={estilos.folha} testID="ajustes-sem-alarme-exato">
              <Texto>{t.semAlarmeExato}</Texto>
              <Botao tipo="secundario" texto={t.abrirAlarmeExato} aoTocar={() => void alarmeExato()} testID="ajustes-alarme-exato" />
            </Folha>
          ) : null}
        </View>
      ) : null}
    </Tela>
  );
}

const estilos = StyleSheet.create({
  secao: { marginTop: 16, gap: 8 },
  folha: { padding: 12, gap: 8 },
});
