# Marcação: dois passos, filtros e progresso

Feature **1.4**, 28/11/2026. Cobre **E1-05** ("marcar cada item em dois passos, 'separei' e 'está no carro', e sinalizar 'preciso comprar'"; "os três estados são visíveis na lista e filtráveis; o progresso aparece por categoria e no total"). Respeita o princípio "o app nunca espera a rede para responder a um toque" (SPEC §4) e funciona em modo avião.

Referências: PRD E1-05 e §10 ("Estados do item"); `docs/SPEC.md` §3 (`trip_item`), §4 (conflito de `pack_state`), §7 (Lista), §12 (eventos), §13 (J1); `docs/DESIGN.md` 3.3, 7.4, 10; `docs/componentes.md` (item de lista com dois estados, régua, filtro); protótipo Rumo, telas 4 e 5; decisões do piloto P10, P13, P20, P22 (28/11/2026). Código em `apps/mobile/src/lista/marcacao/`.

## 1. O que cada toque faz (P13)

| Estado atual | Toque no quadrado "separei" | Toque no carro "está no carro" |
| --- | --- | --- |
| a separar (`todo`) | separei, fora do carro (`set_aside`) | está no carro (`in_car`) |
| separei (`set_aside`) | a separar | está no carro |
| está no carro (`in_car`) | a separar | separei, fora do carro |

- Novo toque no estado atual volta ao anterior: o quadrado ligado desliga a separação inteira; o carro ligado volta a "separei".
- "**Preciso comprar**" (`need_buy`) é uma marca à parte e independente: liga e desliga sem mudar o estado de separação. Só se marca em item **a separar** e **sai quando o item é separado**, por qualquer dos dois toques (PRD §10). Em item já separado, a marca não existe e o botão fica desativado, com o aviso "A marca de comprar sai quando o item é separado.".
- Separar o item e tirar "preciso comprar" é uma gravação só (`pack_state` e `need_buy` na mesma transação).
- Item removido pela pessoa não se marca.

Onde a regra mora: `estados.ts` (`aplicarToque`, `alternarPrecisoComprar`, `podeMarcarComprar`, `toqueQueLeva`), pura e testada. A 1.5 (aviso de saída), a 1.6, a 1.7 e a 1.8 só **leem** esta regra e as contagens (`filtros.ts`, `progresso.ts`); não a reescrevem.

## 2. Filtros (P13)

Cinco filtros, de escolha única; tocar no filtro ligado volta a "todos" (protótipo, tela 4). O rótulo é "{filtro} · {n}" e o nome falado é "Mostrar {filtro}, {n} itens".

| Filtro | Mostra | Contagem |
| --- | --- | --- |
| todos | todos os itens | itens da lista, sem os removidos |
| a separar | `todo` | `aSeparar` |
| separados | `set_aside` **e** `in_car` (separei, dentro ou fora do carro) | `separados` |
| no carro | `in_car` | `noCarro` |
| comprar | `need_buy` | `comprar` |

Com um filtro ligado, as categorias sem item no filtro somem, as que ficam abrem e o "x de y no carro" do cabeçalho continua sendo o da categoria inteira. Filtro sem itens mostra "Nenhum item neste filtro.". As tarefas de véspera ficam sempre à vista (como no protótipo).

## 3. Progresso (P10, P13)

"**x de y no carro**" no alto da lista (número grande, "Faltam n para o carro." e a régua: cheia em `carro`, vazia com borda `separei`) e por categoria (régua curta).

- **Total da lista**: itens no carro **mais** tarefas de véspera feitas, sobre itens da lista (sem os removidos) **mais** tarefas. Na viagem de referência: 69 itens + 6 tarefas = 75.
- **Categoria**: itens no carro sobre os itens dela (a tarefa não é de categoria).
- "Tudo no carro. Parada 2 concluída." quando nada falta (e a lista não está vazia).
- O bloco é anunciado a cada mudança (região `polite`), com o nome falado "Progresso da lista: {x} de {y} no carro. {o que falta}".

## 4. Telas

| Rota | Arquivo | O que a 1.4 acrescenta |
| --- | --- | --- |
| `/viagem/[id]` | `app/viagem/[id]/index.tsx` | `PainelDaMarcacao` (progresso e filtros) como filho de `BarraDaLista`; a linha do item liga `aoMudar`; categorias filtradas |
| `/viagem/[id]/item/[itemId]` | `app/viagem/[id]/item/[itemId].tsx` | **Só o bloco de estado** (protótipo, tela 5): a linha de estado, os dois passos e o botão "Preciso comprar" com a mensagem "Marcado para comprar." |

A tela do item **não existia** (é da 1.3, que entra depois da 1.4 por decisão do piloto), mas o protótipo marca "preciso comprar" nela, então a 1.4 cria a rota **só com o bloco de estado**; a 1.3 estende o mesmo arquivo (nome, quantidade, nota, motivo, "remover da lista"). A linha da lista liga `aoAbrir` a esta rota.

A marca "preciso comprar" aparece também na linha do item, abaixo do nome (ícone da sacola e texto, nunca só cor).

## 5. O toque responde na hora

`ganchos.ts` (`criarMarcacao`): o toque troca o estado na memória da tela e só então grava no aparelho, uma gravação por vez e na ordem dos toques (fila). Nada espera rede nem releitura. Se uma gravação falha, a tela relê o que está no aparelho. A escrita que não muda nada não gera linha nem entra na fila (B4), e a B4 grava o valor anterior de `pack_state` junto da alteração para o servidor decidir o conflito na 2.2 (SPEC §4: "vence o estado mais avançado").

## 6. Medição (B6)

- `item_state_changed`: a cada mudança de `pack_state` feita pela pessoa, com `to_state` (`todo`, `set_aside`, `in_car`). Com `to_state = in_car` é o funil "marcou 'está no carro'" (RET-10).
- `need_buy_marked`: quando liga "preciso comprar" (desligar não registra).
- Item do catálogo leva `catalog_key`; item escrito à mão leva `is_custom: true` (decisão P20), nunca o nome.
- A mudança que não grava (item removido, "preciso comprar" em item separado) não registra evento.

## 7. Textos

Novas chaves no arquivo de textos do app: `filtros.todos`; `lista.filtroAria` (e `_um`), `lista.progressoFalado`; `item.comprarAria`, `item.comprarSaiAoSeparar`, `item.naoEncontrado`. As de marcação (`lista.progressoNoCarro`, `faltam`, `completo`, `filtro`, `filtroVazio`, `alternarSeparei`, `alternarNoCarro`, `estados.*`, `item.marcadoParaComprar`, `filtros.*`) já existiam. Nenhuma chave `[PENDENTE]` era desta feature.

## 8. Para as próximas features

- **1.3**: estende `app/viagem/[id]/item/[itemId].tsx` (hoje só o bloco de estado) e liga "adicionar item" e "Removidos" na tela da lista. `useItemDaViagem` (em `marcacao/useItem.ts`) lê o item e entrega a marcação; a 1.3 pode manter ou trocar por um gancho próprio, desde que o bloco de estado siga usando `criarMarcacao`.
- **1.5**: "separados fora do carro" = `contarPorFiltro(...)` com `separados` menos `noCarro` (os `set_aside`); "não separados" = `aSeparar`. Só ler `estados.ts`, `filtros.ts` e `progresso.ts`.
- **1.6**: a reavaliação dos lembretes (que a 1.6 fornece) pode ser chamada em `criarMarcacao` depois de cada gravação que muda `pack_state`; o lembrete de 3 dias só vale "se houver itens a separar" (`contarItensASeparar`, da 1.2). A 1.6 ligou no rebase sobre a 1.4: `criarMarcacao` aceita `depoisDeMudarEstado`, chamado depois de gravar cada toque nos dois passos (`docs/lembretes.md` §2).
- **1.7, 1.8**: usam a mesma regra e as mesmas contagens.

## 9. Testes e jornadas

| Onde | O que |
| --- | --- |
| `src/lista/marcacao/marcacao.test.ts` | Tabela completa de transições (seis toques) e "volta ao anterior"; "preciso comprar" sai ao separar por qualquer toque, só liga em item a separar e é independente do estado; ponte tela × banco; filtros e contagens (inclusive "separados" com os do carro e "comprar" independente); progresso (69 itens + 6 tarefas; removido fora da conta; lista toda no carro dá "75 de 75" e todas as categorias completas; lista vazia nunca completa); frases do que falta; nome falado diz o estado por extenso; gravação no aparelho (estado, transação única, escrita sem mudança não grava, item removido não se marca); eventos com `catalog_key` ou `is_custom`, sem nome; 69 toques em sequência; fila da tela (resposta na hora, ordem, pedido sem toque ignorado, falha relê) |
| `e2e/jornadas/1.4/marcar-itens.yaml` | Viagem de referência; todos os toques da tabela num item; mais dois itens; contagens e cada filtro; filtro vazio; "preciso comprar" na tela do item, na linha e no filtro; separar tira a marca; tarefa feita conta; fechar e abrir; eventos contados (10 mudanças de estado, 1 "preciso comprar") |
| `e2e/jornadas/1.4/marcar-itens-sem-internet.yaml` | Os dois passos, um filtro e "preciso comprar" com o modo avião ligado do começo ao fim, e reabrir o app |

Capturas das jornadas, nos temas claro e escuro, letra 100, 130 e 200 % e tela pequena: `docs/evidencias/1.4/`.

## 10. Pendências e decisões para o responsável revisar na 0.1.0

- "Preciso comprar" só em item a separar (leitura literal do PRD §10, "sai quando o item é separado"). Se o responsável quiser marcar "preciso comprar" em item já separado, a marca passaria a coexistir com o estado e a regra de saída mudaria.
- Filtro "todos" como primeiro botão (P13 o lista; o protótipo só tinha os quatro e voltava a todos tocando no ligado, o que continua valendo).
- A tela do item nasce só com o bloco de estado (item 4).
