// Formulário da viagem (protótipo Rumo, tela 2 "Criar viagem"; E1-01, E1-13, RET-02), reutilizável:
// a 1.1 cria a viagem com `RESPOSTAS_PADRAO`; a 1.2 edita as respostas de uma viagem gravada e a 1.10
// cria a partir de outra, passando os valores iniciais, o título e a ação do rodapé.
// Só tipo, noites e pessoas são obrigatórios; data e destino ficam em branco se a pessoa não souber.
// Um mascote nesta tela: o da parada atual na rota.
import { useState, type ReactNode } from 'react';
import { StyleSheet, View } from 'react-native';

import {
  Botao,
  CabecalhoEtapa,
  CampoTexto,
  Contador,
  Divisoria,
  Folha,
  marcaDaEtapa,
  Mensagem,
  MensagemErro,
  Opcao,
  Opcoes,
  Rodape,
  Rota,
  Tela,
  Texto,
} from '../componentes';
import { Icone } from '../icones/Icone';
import { CLIMAS, TIPOS_DE_VIAGEM } from '../dados/valores';
import { t, textos } from '../textos';
import { tokens } from '../tema';
import { NOME_DO_CLIMA, NOME_DO_TIPO, textoDaVolta } from './descricao';
import { LIMITES, lerData, somarDias, validar, type ErrosDoFormulario, type RespostasDaViagem } from './formulario';

type Props = {
  valoresIniciais: RespostasDaViagem;
  titulo: string;
  subtitulo: string;
  /** Texto da ação principal do rodapé ("Gerar lista"). */
  acao: string;
  /** Recebe respostas já conferidas por `validar`; devolve erros por campo se a gravação recusar. */
  aoEnviar: (respostas: RespostasDaViagem) => Promise<ErrosDoFormulario | null>;
  aoVoltar?: (() => void) | undefined;
  /** Campos a mais logo abaixo do cabeçalho (a 1.2 põe o nome da viagem em "editar respostas"). */
  topo?: ReactNode;
  testID?: string | undefined;
};

const c = textos.campos;
const v = textos.criarViagem;
const obrigatorio = (campo: string) => t('criarViagem.obrigatorio', { campo });

export function FormularioDaViagem({ valoresIniciais, titulo, subtitulo, acao, aoEnviar, aoVoltar, topo, testID = 'formulario-viagem' }: Props) {
  const [r, setR] = useState<RespostasDaViagem>(valoresIniciais);
  const [erros, setErros] = useState<ErrosDoFormulario>({});
  const [falhou, setFalhou] = useState(false);
  const [ocupado, setOcupado] = useState(false);

  // Mudar um campo tira o erro dele (o resto continua marcado até o próximo envio).
  function mudar<K extends keyof RespostasDaViagem>(campo: K, valor: RespostasDaViagem[K]) {
    setR((atual) => ({ ...atual, [campo]: valor }));
    const deCampo = campo === 'adultos' || campo === 'adolescentes' || campo === 'criancas' || campo === 'menoresDe5' ? 'pessoas' : campo;
    setErros((atual) => (deCampo in atual ? Object.fromEntries(Object.entries(atual).filter(([chave]) => chave !== deCampo)) : atual));
  }

  async function enviar() {
    if (ocupado) return;
    const conferida = validar(r);
    setFalhou(false);
    if (!conferida.ok) {
      setErros(conferida.erros);
      return;
    }
    setErros({});
    setOcupado(true);
    try {
      const recusa = await aoEnviar(r);
      if (recusa) setErros(recusa);
    } catch (erro) {
      console.error(`[campinguim:viagens] erro ao gravar: ${erro instanceof Error ? erro.message : String(erro)}`);
      setFalhou(true);
    } finally {
      setOcupado(false);
    }
  }

  const ida = lerData(r.dataDeIda);
  const volta = typeof ida === 'string' && ida !== 'invalida' && r.noites >= 1 ? somarDias(ida, r.noites) : null;
  const temErro = Object.keys(erros).length > 0;

  return (
    <Tela
      testID={testID}
      rodape={
        <Rodape
          acoes={<Botao texto={acao} aoTocar={() => void enviar()} desativado={ocupado} testID="gerar-lista" />}
          discreto={<Mensagem texto={temErro ? v.confira : null} testID="formulario-confira" />}
        />
      }
    >
      <Rota atual="preparar" />
      <CabecalhoEtapa marca={marcaDaEtapa({ parada: 'preparar' })} titulo={titulo} subtitulo={subtitulo} aoVoltar={aoVoltar} />

      {topo ? <View style={estilos.bloco}>{topo}</View> : null}

      {falhou ? (
        <View style={estilos.bloco}>
          <MensagemErro mensagem={textos.estadosGerais.erro} acao={textos.acoes.tentarDeNovo} aoAgir={() => void enviar()} testID="formulario-erro" />
        </View>
      ) : null}

      <View style={estilos.bloco}>
        <Opcoes rotulo={obrigatorio(c.tipo)}>
          {TIPOS_DE_VIAGEM.map((tipo) => (
            <Opcao key={tipo} texto={NOME_DO_TIPO[tipo]} escolhida={r.tipo === tipo} aoTocar={() => mudar('tipo', tipo)} testID={`tipo-${tipo}`} />
          ))}
        </Opcoes>
        <ErroDoGrupo mensagem={erros.tipo} testID="erro-tipo" />
      </View>

      <View style={estilos.bloco}>
        <Titulo>{obrigatorio(c.noites)}</Titulo>
        <Folha>
          <Contador campo={c.noites} valor={r.noites} maximo={LIMITES.noites} aoMudar={(n) => mudar('noites', n)} testID="noites" />
        </Folha>
        <ErroDoGrupo mensagem={erros.noites} testID="erro-noites" />
        <CampoTexto
          rotulo={c.dataDeIda}
          opcional
          valor={r.dataDeIda}
          aoMudar={(texto) => mudar('dataDeIda', texto)}
          erro={erros.dataDeIda}
          testID="data-de-ida"
        />
        <Texto uso="secundario" cor="textoSuave" style={estilos.dica}>
          {volta ? textoDaVolta(volta) : v.dataDica}
        </Texto>
      </View>

      <View style={estilos.bloco}>
        <Titulo>{obrigatorio(c.pessoas)}</Titulo>
        <Folha>
          <Contador campo={c.adultos} valor={r.adultos} maximo={LIMITES.porFaixa} aoMudar={(n) => mudar('adultos', n)} testID="adultos" />
          <Divisoria />
          <Contador campo={c.adolescentes} valor={r.adolescentes} maximo={LIMITES.porFaixa} aoMudar={(n) => mudar('adolescentes', n)} testID="adolescentes" />
          <Divisoria />
          <Contador campo={c.criancas} valor={r.criancas} maximo={LIMITES.porFaixa} aoMudar={(n) => mudar('criancas', n)} testID="criancas" />
          <Divisoria />
          <Contador campo={c.menoresDe5} valor={r.menoresDe5} maximo={LIMITES.porFaixa} aoMudar={(n) => mudar('menoresDe5', n)} testID="menores-de-5" />
          <Divisoria />
          <Contador campo={c.pets} valor={r.pets} maximo={LIMITES.pets} aoMudar={(n) => mudar('pets', n)} testID="pets" />
        </Folha>
        <ErroDoGrupo mensagem={erros.pessoas} testID="erro-pessoas" />
      </View>

      <View style={estilos.bloco}>
        <Opcoes rotulo={c.clima}>
          {CLIMAS.map((clima) => (
            <Opcao key={clima} texto={NOME_DO_CLIMA[clima]} escolhida={r.clima === clima} aoTocar={() => mudar('clima', clima)} testID={`clima-${clima}`} />
          ))}
        </Opcoes>
      </View>

      <View style={estilos.bloco}>
        <Opcoes rotulo={c.chuva}>
          <Opcao texto={textos.opcoes.sim} escolhida={r.chuva} aoTocar={() => mudar('chuva', true)} testID="chuva-sim" />
          <Opcao texto={textos.opcoes.nao} escolhida={!r.chuva} aoTocar={() => mudar('chuva', false)} testID="chuva-nao" />
        </Opcoes>
      </View>

      <View style={estilos.bloco}>
        <CampoTexto rotulo={c.destino} valor={r.destino} aoMudar={(texto) => mudar('destino', texto)} testID="destino" />
        <Texto uso="secundario" cor="textoSuave" style={estilos.dica}>
          {v.destinoDica}
        </Texto>
      </View>
    </Tela>
  );
}

/** Título de um grupo de campos, como o rótulo de `Opcoes` (campo-rotulo do protótipo). */
function Titulo({ children }: { children: ReactNode }) {
  return (
    <Texto uso="linhaNome" titulo style={estilos.titulo}>
      {children}
    </Texto>
  );
}

/** Erro de um grupo sem campo de texto (tipo, noites, pessoas): ícone e frase em `atencao`, nunca só cor (D-5). */
function ErroDoGrupo({ mensagem, testID }: { mensagem: string | undefined; testID: string }) {
  if (!mensagem) return null;
  return (
    <View style={estilos.erro} accessibilityLiveRegion="polite" testID={testID}>
      <Icone nome="atencao" ativo cor="atencao" recorte="fundo" tamanho={tokens.icone.bloco} />
      <Texto uso="estado" cor="atencao" falado={t('mensagens.erroAria', { mensagem })} style={estilos.encolhe}>
        {mensagem}
      </Texto>
    </View>
  );
}

const estilos = StyleSheet.create({
  bloco: { marginTop: 8 },
  titulo: { marginTop: 16, marginBottom: 6 },
  dica: { marginTop: 6 },
  erro: { flexDirection: 'row', alignItems: 'center', gap: 6, marginTop: 6 },
  encolhe: { flex: 1, minWidth: 0 },
});
