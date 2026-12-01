# Lista: gerar, mostrar e recalcular

Feature **1.2** (gerar a lista e as quantidades), 28/11/2026. Cobre **E1-02** e **E1-03**, respeita **NF-04** (gerar ou recalcular em até 1 segundo, sem internet) e fecha o último critério de **E1-01** ("na primeira abertura, a lista aparece sem pedir conta"). Liga o motor de regras da B3 (`docs/regras.md`) à tela e ao banco local da B4 (`docs/dados-locais.md`).

Referências: `docs/SPEC.md` §3, §5, §6 ("água cheia"), §7 (Lista), §9 (L1 a L8), §12 (`list_generated`), §13 (J1, "conferir quantidades"); protótipo Rumo, tela 4 (e tela 2 para "editar respostas"); `docs/componentes.md`; decisões do piloto R2, P3, P6 a P10, P12, P22 e P24 (27 e 28/11/2026).

## 1. Requisitos

| ID | Critério de aceite (PRD) | Onde |
| --- | --- | --- |
| E1-02 | Mudar uma resposta recalcula a lista e mostra quantos itens entraram e saíram. Categorias sem itens (pet, crianças) não aparecem. | `src/lista/respostas.ts` (`salvarRespostas`), `src/lista/gravar.ts` (`recalcularEGravar`), `src/lista/modelo.ts` (`secoesDaLista`, `textoDaMudanca`) |
| E1-03 | As quantidades mudam ao alterar pessoas ou noites. As fórmulas vêm do conteúdo definido na spec. | O motor da B3 (`itens.json`); gravado por `recalcularEGravar`; texto por `quantidadeDoItem` |
| NF-04 | Até 1 segundo em aparelho intermediário, sem internet. | Teste de desempenho no Node (referência e família de 10 pessoas); medição no aparelho físico na validação humana (V9) |
| E1-01 (último) | Na primeira abertura, a lista aparece sem pedir conta. | `garantirLista` na abertura da tela; jornada `e2e/jornadas/1.2/` |

## 2. Telas

| Rota | Arquivo | O que mostra | Mascote |
| --- | --- | --- | --- |
| `/viagem/[id]` | `app/viagem/[id]/index.tsx` | Protótipo tela 4 (parada 2, Carregar): nome e "2 noites · destino"; o resumo das respostas (datas; tipo, pessoas, pets, clima e chuva); as categorias recolhíveis com "x de y no carro" e os itens com nome, quantidade e estado; depois delas, as tarefas de véspera com "feito". Rodapé: "Editar respostas" e, depois de mudar uma resposta, a frase "N entraram, M saíram" (região anunciada) | o da rota |
| `/viagem/[id]/editar` | `app/viagem/[id]/editar.tsx` | Sem protótipo (P3): o formulário da tela 2 (o mesmo `FormularioDaViagem` da 1.1) com as respostas gravadas e, no alto, o nome da viagem (R2). "Salvar e refazer a lista" grava, recalcula e volta à lista | o da rota |

Na etapa 1 não há alertas do camping: "Gerar lista" leva direto à lista (a tela 3 do protótipo é da 3.3). A etiqueta "depende do camping" não aparece (P9). Os controles de marcação, os filtros e o progresso total são da 1.4; o "Vou sair" é da 1.5.

A frase da mudança fica no rodapé, e não no alto: a pessoa volta de "editar respostas" com a lista rolada onde estava, e o rodapé está sempre à vista. A frase fica na memória do app até a tela sair (`guardarMudanca` e `tirarMudanca`), não no banco.

## 3. Gerar, recalcular e gravar (`src/lista/`)

| Arquivo | O que faz |
| --- | --- |
| `entrada.ts` | `entradaDaViagem` e `lerViagemParaLista`: `trip`, `trip_family` e `trip_person` viram a `EntradaDaViagem` do motor. Clima sem resposta vale ameno e chuva sem resposta vale não (R1). `destino` = `destination_name` ou `camping_id`. `dadosDoCamping` é sempre falso na etapa 1 |
| `conversao.ts` | `paraNovoItem` e `deLinha`: `ItemDaLista` ↔ `trip_item` sem perda (referência, quantidade por pessoa, detalhe, aprendizado, estados). O tipo de tarefa e as partes das refeições voltam do catálogo e das respostas, não são gravados (`docs/regras.md` §6) |
| `gravar.ts` | `gerarEGravar`, `garantirLista`, `recalcularEGravar`, `lerItens`, `contarItensASeparar` |
| `respostas.ts` | `salvarRespostas` (validação da 1.1, viagem, pets, pessoas, recálculo) e `nomeDepoisDeEditar` |
| `tarefas.ts` | Tarefas de véspera com "feito" (`tarefasDaVespera`, `marcarTarefa`) |
| `modelo.ts` | Modelo da tela: seções por categoria, texto da quantidade, frase da mudança, resumo das respostas |
| `ganchos.ts` | `useListaDaViagem(id)`: garante a lista, lê itens e tarefas, entrega a mudança a anunciar |
| `LinhaDoItem.tsx`, `BarraDaLista.tsx` | Pontos de extensão (seção 6) |

**Gerar.** Quando a tela da viagem abre e a viagem está em `planning`, `garantirLista` gera a lista com o motor e grava tudo numa transação (`inserirItens`); a viagem passa a `packing` (P6). Se a lista já estava gravada e só o estado não mudou (falha entre as duas gravações), só muda o estado. Em qualquer outro estado, nada é gerado de novo.

**Recalcular.** `recalcularEGravar` lê os itens gravados (com os removidos pela pessoa), chama `recalcularLista` do motor e grava só a diferença:

- item que entrou: linha nova, origem `generated`;
- item que saiu (ex.: a manta ao trocar para calor): `deleted_at` pela função nova `apagarItens` da camada de acesso (P7). Não vira "removido pela pessoa": se a resposta voltar, o item volta como linha nova (a referência fica livre);
- item que ficou: a quantidade, a quantidade por pessoa e o detalhe mudam onde a pessoa não editou;
- removidos pela pessoa (L5), manuais (L6) e quantidades editadas (L7) não mudam: quem decide é o motor.

Rodar o recálculo de novo com as mesmas respostas não muda nada (as gravações da B4 são em transações separadas; se uma falhar no meio, o próximo recálculo completa a diferença).

**Editar respostas.** `salvarRespostas` confere as respostas com o `validar` da 1.1 (resposta inválida não grava nada), grava a viagem (tipo, noites, data de ida e volta, clima, chuva, destino, nome), os pets da família e as pessoas por faixa (acrescenta ou tira a mais nova da faixa; as pessoas não têm nome, PRV-01) e recalcula. Viagem ainda em `planning` gera a lista em vez de recalcular.

**Nome da viagem (R2).** Campo em branco volta ao nome automático das respostas novas. Nome que a pessoa não tocou e que era o automático acompanha as respostas (pôr destino e data numa "Viagem sem data" vira "Cunha, dez/2026"). Nome escrito pela pessoa fica.

**Medição.** `list_generated` na geração (`items_added` = total, `items_removed` = 0) e em cada recálculo (entraram e saíram), com teto de 9999 (B6), pela medição do app (`useMedicao()` da 1.11) nas duas telas.

## 4. Como a lista aparece

- **Categorias**: as 11 do catálogo, na ordem do catálogo; sem item, a categoria não aparece (E1-02). O nome vem de `categorias.*` no arquivo de textos, com as mesmas chaves e nomes do catálogo; o bloco `categorias` da página web foi corrigido junto (P8). Um teste confere que os dois arquivos e o catálogo dizem a mesma coisa.
- **Itens**: na ordem do catálogo; item escrito à mão (1.3) no fim da categoria; removido não aparece.
- **Quantidade** (`design/prototipos/direcao/telas.md` §3), com as unidades de `unidades` em `itens.json`:

| Caso | Exemplo |
| --- | --- |
| Número | `2` (gás), `4` (cadeiras) |
| Com unidade | `1 jogo`, `4 pares`, `2 sacos de 5 kg`, `1 saco de 4 kg`, `4 dias de porções` |
| Por pessoa, regra diferente de 1 | `12 (3 por pessoa)`, `8 (2 por pessoa)`; com 1 por pessoa, só o total (`4`) |
| Com detalhe em litros | `36 L em 8 galões de 5 L` |
| Com detalhe em metros (ajuste do camping, etapa 3) | `1 · 20 m` |
| Item-tarefa | `tarefa: conferir`; `tarefa: 3 cafés, 3 almoços e 2 jantares` (singular com 1) |
| Quantidade editada à mão (1.3) | só o número e a unidade (`4 galões de 5 L`); o detalhe some (P12) |

- **Água**: sempre com a quantidade cheia (SPEC §6), como o motor gera.
- **Tarefas de véspera** (`tarefas.json`, P10): depois das categorias, uma `FaixaTarefa` por tarefa, com "feito". O protótipo mostra uma tarefa no alto; as de véspera são seis e, no alto, empurravam a lista inteira para fora da primeira tela (vista no emulador), então ficam no fim. O "feito" fica na tabela só local `tarefa_da_viagem` (`trip_id`, `task_key`, `done_at`), criada pela migração local 3; desmarcar apaga a linha; nunca sincroniza. As tarefas da volta (1.8) usam a mesma tabela.

## 5. Mudanças fora de `src/lista/` (declaradas ao piloto)

| Onde | O que | Por quê |
| --- | --- | --- |
| `src/dados/migracoes.ts` (B4) | Migração local 3, `tarefa_da_viagem` | P10 (autorizada); `TABELAS_SO_LOCAIS` e os testes de migração, esquema e verificação acompanham |
| `src/dados/acesso/itens.ts` (B4) | `apagarItens(ctx, ids)`, apagamento lógico em uma transação; comentário do arquivo atualizado | P7 (autorizada), com teste em `acesso.test.ts` |
| `src/viagens/FormularioDaViagem.tsx` (1.1) | Propriedade opcional `topo` (campos a mais abaixo do cabeçalho) | O campo do nome em "editar respostas" (R2) no mesmo formulário; sem `topo`, a tela da 1.1 não muda |
| `src/viagens/telas.test.ts` (1.1) | `src/lista` em `PASTAS_DE_COMPONENTES` (ao lado de `src/emBreve`, da 1.11) | A trava de um mascote por tela passa a contar os componentes da lista, como `docs/viagens.md` §5 pede |
| `apps/web/src/textos/pt-BR.json` | Só o bloco `categorias` | P8 |

## 6. Para as próximas features

- **1.3 (editar a lista)**: liga `aoAbrir` em `LinhaDoItem` (tela do item) e acrescenta "adicionar item" e "Removidos" na tela; `lista.vazia` hoje aponta para "Editar respostas" (a única ação da 1.2) e pode passar a citar "adicionar item".
- **1.4 (marcação)**: liga `aoMudar` em `LinhaDoItem` e põe progresso e filtros como filhos de `BarraDaLista`; o "feito" das tarefas conta no progresso (`tarefasDaVespera`).
- **1.5**: "Vou sair" entra no rodapé da lista, como ação principal da etapa. "Adicionar item" e "Editar respostas" ficam na barra do alto (`AcoesDaLista`, P33).
- **1.6**: `contarItensASeparar(ctx, tripId)` para o lembrete de 3 dias.
- **1.8**: as tarefas da volta usam `marcarTarefa` (a tabela já aceita as chaves de `tarefas.volta`).
- **1.9 e 1.10**: `paraNovoItem`, `deLinha` e `gerarEGravar` são o ponto em que o aprendizado entra. Desde a 1.9 (P42), `learning_steps` guarda quantas reduções valem e `deLinha`/`paraNovoItem` o leem e gravam (`docs/sobrou-e-faltou.md`).

## 7. Testes e jornadas

| Onde | O que |
| --- | --- |
| `src/lista/lista.test.ts` | Contra o SQLite do Node: conversão sem perda item a item; pessoal com `qty_per_person`, água com 36 L, tarefa com `qty` nulo, grupo com `family_id` nulo; `item_ref` único; a viagem de referência gravada é a lista esperada da família da Carla (69 itens); L1, L2, L3; formato das quantidades; P6; falha entre as gravações; categorias sem itens somem; `list_generated`; contagem para a 1.6; L4 com 5 entradas, 3 saídas apagadas por `deleted_at` e o evento; voltar ao frio traz a manta e recalcular de novo não muda nada; mais pessoas e noites mudam gás, água, gelo e sacos de lixo; L5, L6, L7 com itens criados direto no banco; L8; resposta inválida não grava; desempenho (referência e 10 pessoas, gerar e recalcular abaixo de 1 s) |
| `src/lista/modelo.test.ts` | Categorias do app = catálogo = página; frase da mudança; resumo das respostas; tarefas de véspera e "feito" por viagem; nome da viagem ao editar (R2); pessoas gravadas ao editar |
| `src/dados/__testes__/*` | Migração 3 registrada; `apagarItens` |
| `e2e/jornadas/1.2/lista-gerada.yaml` | Viagem de referência → lista com as categorias; água `36 L em 8 galões de 5 L`, gás 2, cadeiras 4, lanterna 2, manta 4; tarefas da véspera; "Editar respostas" → calor → "5 entraram, 3 saíram"; lençol entra, manta sai; fechar e abrir mantém a lista |
| `e2e/jornadas/1.2/lista-sem-internet.yaml` | O mesmo trecho com o modo avião ligado do começo ao fim |

Capturas das jornadas, nos temas claro e escuro e na letra 100, 130 e 200 %: `docs/evidencias/1.2/`. Tempos medidos no emulador (77 ms para gerar 69 itens, 46 ms para salvar e recalcular): `docs/evidencias/1.2/desempenho.md`; o app registra esses tempos só no ambiente local (`[campinguim:lista]`).

## 8. Item gerado que volta depois de a regra deixar de valer (1.3)

Um item gerado que a pessoa removeu e restaurou continua sendo de origem `generated`. Se, enquanto ele estava removido, a pessoa mudou uma resposta e a regra do catálogo deixou de incluí-lo, ele reaparece na lista ao ser restaurado, sem motivo para estar ali, e **sai no próximo recálculo** (aparece em "N saíram"). É a regra do core: o recálculo só mexe em itens gerados e o que não entra mais sai. Para manter o item de vez, a pessoa o adiciona de novo pela tela "Adicionar item", que o grava como manual.
