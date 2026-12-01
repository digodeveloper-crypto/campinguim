import { useLocalSearchParams, useRouter } from 'expo-router';
import { useState } from 'react';
import { StyleSheet, View } from 'react-native';

import { Botao, CabecalhoEtapa, CampoTexto, Discreto, Divisoria, Folha, Mensagem, MensagemErro, Rodape, Tela, Texto, Vazio } from '../src/componentes';
import { useModelos } from '../src/repetir/ganchos';
import { LinhaDoModelo, type ModoDaLinha } from '../src/repetir/LinhaDoModelo';
import { conferirNomeDoModelo } from '../src/repetir/modelo';
import { t, textos } from '../src/textos';
import { useViagem } from '../src/viagens/ganchos';

// Modelos salvos (feature 1.10; PRD E1-12; decisões P18 e P44 D1/D3): a lista dos modelos do aparelho; um
// toque no modelo cria a viagem nova (com o aprendizado, P44 D6) e abre a lista dela; "Renomear" e "Apagar"
// em cada linha. Vinda de uma viagem ("Salvar como modelo", `?salvar=<id>`), a tela abre com o nome do
// modelo para salvar. Sem limite e só no aparelho na 0.1.0. Tela sem protótipo (P3), sem mascote.
export default function Modelos() {
  const router = useRouter();
  const { salvar: tripId } = useLocalSearchParams<{ salvar?: string }>();
  const { leitura, reler, ocupado, salvar, renomear, apagar, usar } = useModelos();
  const [modos, setModos] = useState<Record<string, ModoDaLinha>>({});
  const [mensagem, setMensagem] = useState<string | null>(null);
  const voltar = () => (router.canGoBack() ? router.back() : router.replace('/inicio'));
  const n = textos.novaViagem;

  const mudarModo = (id: string, modo: ModoDaLinha) => {
    setMensagem(null);
    setModos({ [id]: modo });
  };

  const aoUsar = async (id: string) => {
    setMensagem(n.criando);
    const r = await usar(id);
    if (r === null) return;
    if (r === 'erro' || !r.ok) return setMensagem(r !== 'erro' && r.motivo === 'invalida' ? n.modeloInvalido : n.erroAoCriar);
    setMensagem(null);
    router.push(`/viagem/${r.viagem.tripId}`);
  };

  const aoRenomear = async (id: string, nome: string): Promise<string | null> => {
    const r = await renomear(id, nome);
    if (r === 'erro') return n.erroAoSalvar;
    setModos({});
    setMensagem(t('novaViagem.modeloRenomeado', { nome }));
    return null;
  };

  const aoApagar = async (id: string, nome: string) => {
    const r = await apagar(id);
    if (r === 'erro') return setMensagem(n.erroAoSalvar);
    setModos({});
    setMensagem(t('novaViagem.modeloApagado', { nome }));
  };

  let conteudo = null;
  if (leitura.estado === 'erro') {
    conteudo = <MensagemErro mensagem={textos.estadosGerais.erro} acao={textos.acoes.tentarDeNovo} aoAgir={reler} testID="modelos-erro" />;
  } else if (leitura.estado === 'carregando') {
    conteudo = <Texto cor="textoSuave">{n.carregandoModelos}</Texto>;
  } else if (leitura.dados.length === 0) {
    conteudo = (
      <>
        <Vazio texto={n.semModelos} testID="modelos-vazio" />
        <View style={estilos.inicio}>
          <Discreto texto={textos.acoes.verViagens} aoTocar={() => router.replace('/inicio')} testID="modelos-ver-viagens" />
        </View>
      </>
    );
  } else {
    conteudo = (
      <Folha testID="modelos-lista">
        {leitura.dados.map((modelo, i) => (
          <View key={modelo.id}>
            {i > 0 ? <Divisoria /> : null}
            <LinhaDoModelo
              modelo={modelo}
              modo={modos[modelo.id] ?? 'normal'}
              ocupado={ocupado}
              aoUsar={() => void aoUsar(modelo.id)}
              aoMudarModo={(modo) => mudarModo(modelo.id, modo)}
              aoRenomear={(nome) => aoRenomear(modelo.id, nome)}
              aoApagar={() => void aoApagar(modelo.id, modelo.nome)}
              testID={`modelo-${String(i)}`}
            />
          </View>
        ))}
      </Folha>
    );
  }

  return (
    <Tela testID="modelos" rodape={<Rodape discreto={<Mensagem texto={mensagem} testID="modelos-mensagem" />} />}>
      <CabecalhoEtapa marca={textos.app.nome} titulo={n.modelosSalvos} subtitulo={n.modelosIntro} aoVoltar={voltar} />
      {tripId ? <SalvarComoModelo tripId={tripId} ocupado={ocupado} salvar={salvar} aoSalvar={setMensagem} /> : null}
      <View style={estilos.bloco}>{conteudo}</View>
    </Tela>
  );
}

type PropsSalvar = {
  tripId: string;
  ocupado: boolean;
  salvar: ReturnType<typeof useModelos>['salvar'];
  aoSalvar: (mensagem: string) => void;
};

/** O bloco "Salvar <viagem> como modelo": o nome (começa com o da viagem) e "Salvar modelo". Some depois de salvar. */
function SalvarComoModelo({ tripId, ocupado, salvar, aoSalvar }: PropsSalvar) {
  const leitura = useViagem(tripId);
  const [nome, setNome] = useState<string | null>(null);
  const [erro, setErro] = useState<string | null>(null);
  const [salvo, setSalvo] = useState(false);
  if (salvo || leitura.estado !== 'pronto' || !leitura.dados) return null;
  const nomeDaViagem = leitura.dados.viagem.name ?? textos.viagem.nomeSemData;
  const valor = nome ?? nomeDaViagem;
  const n = textos.novaViagem;

  const aoTocar = async () => {
    const conferido = conferirNomeDoModelo(valor);
    if (!conferido.ok) return setErro(conferido.erro);
    const r = await salvar(tripId, conferido.valor);
    if (r === null) return; // um toque anterior ainda está gravando
    if (r === 'erro' || r === 'sem_viagem') return setErro(n.erroAoSalvar);
    setSalvo(true);
    aoSalvar(t('novaViagem.modeloSalvo', { nome: conferido.valor }));
  };

  return (
    <View style={estilos.bloco} testID="modelo-salvar">
      <Texto uso="rotulo" cor="textoSuave" titulo>
        {t('novaViagem.salvarDe', { nome: nomeDaViagem })}
      </Texto>
      <CampoTexto rotulo={n.nomeDoModelo} valor={valor} aoMudar={(v) => (setNome(v), setErro(null))} erro={erro} testID="modelo-nome" />
      <View style={estilos.botao}>
        <Botao texto={n.salvarModelo} desativado={ocupado} aoTocar={() => void aoTocar()} testID="modelo-salvar-botao" />
      </View>
    </View>
  );
}

const estilos = StyleSheet.create({
  bloco: { marginTop: 16 },
  botao: { marginTop: 12 },
  inicio: { alignItems: 'flex-start' },
});
