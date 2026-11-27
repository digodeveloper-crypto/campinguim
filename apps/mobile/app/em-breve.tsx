import { useRouter } from 'expo-router';

import { CabecalhoEtapa, Tela } from '../src/componentes';
import { SecaoEmBreve } from '../src/emBreve/SecaoEmBreve';
import { textos } from '../src/textos';

// Rota própria da seção "em breve" (DAT-05): as funções futuras numa tela só, para o link
// `campinguim://em-breve` e para a jornada. No app, o Início inclui a mesma seção (SecaoEmBreve).
export default function TelaEmBreve() {
  const roteador = useRouter();
  return (
    <Tela testID="tela-em-breve">
      <CabecalhoEtapa
        marca={textos.emBreve.marca}
        titulo={textos.emBreve.titulo}
        subtitulo={textos.emBreve.explicacao}
        aoVoltar={roteador.canGoBack() ? () => roteador.back() : undefined}
      />
      <SecaoEmBreve comTitulo={false} />
    </Tela>
  );
}
