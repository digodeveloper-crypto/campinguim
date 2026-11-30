# "Faltou" durante a estadia

Feature **1.7**, 30/11/2026. Cobre **E1-09** ("anotar durante a estadia o que faltou"; "em dois toques, a partir da lista, o item entra em 'faltou'; funciona offline") e a regra do PRD §10: "**Estadia:** 'faltou' pode ser marcado em qualquer item, inclusive em item que não estava na lista". Respeita o princípio "o app nunca espera a rede para responder a um toque" (SPEC §4) e funciona em modo avião.

Referências: PRD E1-09 e §10; `docs/SPEC.md` §3 (`trip_item.missing`), §4, §5 ("Aprendizado"), §7 ("Durante a estadia"), §12 (`missing_marked`); `docs/DESIGN.md` 3.3 (faltou: cor `atencao`, ícone caixa com sinal de menos, texto "faltou") e 8 (mascote `pose-camping` de 96 px na estadia); protótipo Rumo, tela 7 (`design/prototipos/rumo/07-estadia.html`); decisões do piloto P6, P14, P15, P20, P24, P33 e P35 (30/11/2026). Código em `apps/mobile/src/estadia/` e `apps/mobile/app/viagem/[id]/estadia.tsx`.

## 1. O que a pessoa faz

| Onde | Toques | O que acontece |
| --- | --- | --- |
| Lista → linha do item → botão "faltou" na tela do item | **2** | O item entra em "faltou" (P15, D1). A lista mostra a marca "faltou" na linha do item, com ícone e texto. |
| Lista (depois da saída) → "Faltou algo" (barra do alto) → estadia | 1 para chegar | A tela "Durante a estadia" abre. |
| Estadia → "Faltou algo" → item da lista | 2 (a partir da estadia) | O painel de baixo abre; escolher um item da lista o anota. |
| Estadia → "Faltou algo" → nome escrito + categoria → "Anotar" | — | O que não estava na lista nasce como item manual, já em "faltou". |
| Estadia → "Faltou algo" → item do catálogo fora da lista | 2 | Nasce como item manual **com a chave do catálogo**, já em "faltou". |
| Estadia → "Tirar de faltou" (em cada linha) | 1 | A marca sai. |

Marcar e desmarcar "faltou" **não mexe** em `pack_state`, `need_buy`, `qty`, nome nem nota. O item novo nasce como qualquer item adicionado à mão (1.3): origem `manual` (o recálculo nunca o apaga, L6), quantidade 1 (a pessoa muda na tela do item), `pack_state` `todo`.

## 2. Quando fica disponível (P15; P35 D2)

`faltouDisponivel(viagem, agora)` em `src/estadia/disponibilidade.ts`, pura, com o relógio de fora:

| Estado da viagem | Disponível? |
| --- | --- |
| `traveling` (a saída foi confirmada, 1.5) | Sim, sempre |
| `packing` **sem** data de ida (RET-02) | Sim, desde já |
| `packing` **com** data de ida | A partir do dia da ida, na hora local do aparelho |
| `planning` (lista ainda não gerada), `returning`, `closed` | Não |

Fora disso o botão "Faltou algo" fica desativado com o texto "O “faltou” abre a partir da data de ida ou depois de sair.", o botão "faltou" da tela do item também (com a explicação), e as funções de gravação recusam a anotação com a mesma frase. **Desmarcar vale sempre**: o que a pessoa anotou sem querer sai a qualquer hora.

**A barra da lista tem sempre duas ações (P37, sobre a P33), nunca três.** Enquanto a lista se monta (`planning`, `packing`): "Adicionar item" e "Editar respostas". Depois da saída (`traveling`, `returning`): "Adicionar item" e "Faltou algo"; "Editar respostas" some, porque as respostas já não mudam depois da saída. Quem decide é `acoesDaBarra(status)` (`src/lista/acoesDaBarra.ts`, pura, com teste). Antes da saída, o "faltou" continua a dois toques pela linha do item e pela tela do item; a tela "Durante a estadia" abre pela barra depois de "Confirmar saída" (1.5, P14), no caminho `/viagem/<id>/estadia`.

## 3. O que cada pedaço faz

| Arquivo | O que faz |
| --- | --- |
| `disponibilidade.ts` | `faltouDisponivel`, `diaLocal` |
| `operacoes.ts` | `marcarFaltou`, `tirarDeFaltou`, `anotarQueFaltou` (item novo, pelo `adicionarNaLista` da 1.3, e depois o marca), `lerQueFaltou` (a lista de "faltou") |
| `ganchos.ts` | `useEstadia` (a tela: lê itens, o que faltou e a disponibilidade; as ações) e `useFaltouDoItem` (o botão da tela do item, com resposta na hora) |
| `PainelDoFaltou.tsx` | O painel de baixo (D5): `Modal` com os componentes da B2, no desenho do painel da legenda; sem componente novo na B2 |
| `app/viagem/[id]/estadia.tsx` | A tela. Um bloco só ("Faltou"); as regras do camping são da etapa 3 e **não aparecem, nem o título vazio** (D7) |

Mudanças mínimas fora da pasta própria (autorizadas pelo cartão e por P15): `LinhaDoItem.tsx` (a marca "faltou" na linha, como a de "preciso comprar"), `AcoesDaLista.tsx`, `acoesDaBarra.ts` e `app/viagem/[id]/index.tsx` (a barra com duas ações, P37) e o bloco "faltou" na tela do item (`app/viagem/[id]/item/[itemId].tsx`).

**A Lista depois da saída (P41, observação do QA).** Com a viagem em `traveling` ou `returning`, a Lista deixa de dizer "Parada 2 de 5 · Carregar": a rota e a marca do cabeçalho ficam na parada do camping, e a frase "Faltam N para o carro." (e "Tudo no carro. Parada 2 concluída.") dá lugar a "Viagem em andamento. Toque em “Faltou algo” se precisar." (texto `lista.naEstadia`). O número "x de y no carro" e a régua continuam. Pura em `jaSaiu(status)` e `textoDoQueFalta(progresso, status)`; teste em `src/lista/depoisDaSaida.test.ts`.

## 4. Decisões e dúvidas do cartão (item 11)

| # | Resposta | De onde |
| --- | --- | --- |
| D1 | Dois toques: linha do item → "faltou" na tela do item. O botão "Faltou algo" também está na tela da estadia, com ponto de entrada na lista. | P15, P35 |
| D2 | Tabela do item 2 | P15, P35 |
| D3 | Item escrito à mão registra `missing_marked` com `is_custom: true` e sem `catalog_key`; nunca o nome | P20, P35 |
| D4 | Item removido não aparece na escolha nem se marca. Para um removido, o caminho é a seção "Removidos" da lista ("Restaurar") e depois "faltou". O painel e a busca por nome não repetem o que já está na lista, nem o removido | P35, corrigida pela P37 (ver nota abaixo) |
| D5 | Painel de baixo com `Modal` e componentes existentes, em `src/estadia/` | P35 |
| D6 | "Faltou" fica fora da conferência da volta (1.8, P16) e aparece em "Em casa" (1.9, P15). A 1.7 só grava a marca | P15, P16, P35 |
| D7 | Sem título "Regras à mão" na etapa 1 | P35 |

Nota sobre D4: o texto original dizia que o caminho era "adicionar item" (que restaura). Na 1.3 como entrou no main, o "adicionar item" não oferece o item removido (ele está na seção "Removidos") e recusa o do catálogo que já está na lista, removido ou não. O piloto corrigiu a decisão (P37): o item removido volta pela seção "Removidos" e aí pode ser marcado "faltou". Escrever o mesmo nome no painel cria um item novo (a SPEC §4 manda nunca juntar sozinho).

## 5. Eventos de medição (B6)

`missing_marked` com `catalog_key`, ou `is_custom: true` no item escrito à mão; nunca o nome. Só quando a marca **liga** de verdade: marcar o que já está marcado, desmarcar e o que é recusado não registram nada. O item novo registra também `item_added_manual` (é verdade: a pessoa o adicionou) e, ao nascer, reavalia o aviso de 3 dias da 1.6 (a contagem de itens a separar mudou, RET-04).

## 6. Pontos para a validação humana e para as outras features

- **Aceitos pelo piloto (P37):** item novo a separar, ordem pela última alteração e "faltou" indisponível depois de `returning` (nesta versão da regra a barra ainda mostra "Faltou algo" em `returning`, mas a tela da estadia explica que ele fechou).
- **Ordem da lista de "faltou".** Não há coluna de "quando faltou" (a 1.7 não tem migração); a ordem é a hora da última alteração do item, que, na prática, é a própria marca. Mexer no item depois (por exemplo, "preciso comprar") pode trocar a posição dele. Se o responsável quiser a ordem exata, a coluna entra por migração e pela SPEC §3.
- **Item novo é `a separar`.** O item que nasce da anotação tem `pack_state` `todo` e conta no total do progresso e no "a separar" do aviso de saída (1.5). Se isso incomodar (o item já está no camping), é decisão de produto para a 1.5 e a 1.8 (D6: "faltou" fica fora da conferência da volta).
- **Depois de "returning".** Quando o checklist da volta abre (1.8), o "faltou" deixa de valer (a estadia acabou); quem quiser anotar "faltou" depois disso é decisão de produto.
- **Depois de "Confirmar saída" a pessoa volta à Lista (P39).** A tela "Durante a estadia" não abre sozinha: a Lista mostra "Saída confirmada." e a barra do alto passa a ter "Adicionar item" e "Faltou algo"; a estadia fica a um toque, o que atende a P14. Ponto para o responsável conferir ao validar a etapa: se preferir que a saída leve direto à estadia, a mudança é do destino em `saida.tsx` e `BotaoVouSair.tsx` (1.5) e das jornadas da 1.5.
- **Teclado no painel.** O painel é um `Modal` e foi conferido no emulador em claro e escuro, com a letra do sistema em 100, 130 e 200 % (capturas em `docs/evidencias/1.7/<condição>/`). Com a letra em 200 % os nomes longos de categoria e o botão "Anotar “nome”" cortavam o texto; o painel passou a quebrar a linha (cada opção limitada à largura da caixa; botão que cresce em altura). O corretor do teclado do emulador trocou "Pilha extra" por "Pilhas extra" ao fechar o teclado: é o teclado, não o app, e a jornada usa "Fita isolante".

## 7. Testes e jornadas

- `src/estadia/estadia.test.ts` (projeto `core`, SQLite do Node): disponibilidade por data com relógio injetado; marcar e desmarcar sem mexer em estado e quantidade; item do catálogo fora da lista, nome escrito, nome vazio, categoria inválida; item já na lista não se duplica; recálculo não apaga o item anotado; ordem da lista de "faltou"; medição (`catalog_key`, `is_custom`, sem nome, sem evento repetido); e a prova dos **dois toques** (conta os `tapOn` do trecho marcado da jornada).
- `src/lista/acoesDaBarra.test.ts`: a barra tem sempre duas ações; "Editar respostas" some depois da saída; "Faltou algo" nunca junto dele.
- `e2e/jornadas/1.7/faltou.yaml` e `faltou-sem-internet.yaml` (modo avião do começo ao fim, fechando e abrindo o app). Passam por "Vou sair" e "Confirmar saída" (1.5) antes da estadia.
- Capturas: `docs/evidencias/1.7/` (claro e escuro; letra 100, 130 e 200 %).
