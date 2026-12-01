# "Sobrou e faltou" e aprendizado

Feature **1.9**, 30/11/2026. Cobre **E1-11** ("Perguntar em casa o que sobrou e o que faltou, e usar isso na próxima lista"; critério: "Na viagem seguinte, o que faltou já vem na lista e o que sobrou vem com quantidade menor ou sinalizado. A mudança é mostrada ao usuário") e a regra do PRD §10 ("Estados do item · Pós-viagem: sobrou, faltou"). Funciona em modo avião (SPEC §4).

Referências: `docs/SPEC.md` §3 (`trip_item`), §5 ("Aprendizado (E1-11)" e consumíveis), §7 (etapa 1, item 9, Em casa), §9 ("Sobras"), §12 (`missing_marked`, `leftover_marked`), §13 (J1); `docs/regras.md` §3 e §6; protótipo Rumo, tela 9, passo 1 (`design/prototipos/rumo/09-em-casa.html`); decisões do piloto P6, P17, P33, P40 (D1 a D7) e P42. Código em `apps/mobile/src/aprendizado/`, tela em `apps/mobile/app/viagem/[id]/em-casa.tsx`. A regra das sobras e do "faltou" é do core (`aplicarAprendizado`, `desfazerAprendizado`, `reduzirQuantidade`): o app usa, não reescreve.

## 1. Como se chega e o que muda na viagem (P6, P33, P40 D4)

- Na Lista, em `returning` **com o checklist da volta concluído** (1.8, `voltaConcluida`), a ação principal do rodapé passa de "Checklist da volta" a **"Em casa"** (uma ação por etapa, P33). Em `closed`, o rodapé não tem ação.
- Nesse mesmo momento (P45), a barra do alto troca "Faltou algo" por **"Checklist da volta"** (a estadia fechou; a pessoa pode rever o que marcou para secar), sempre com "Adicionar item" ao lado (duas ações, P37); a rota e o cabeçalho ficam na parada **Volta**; e a frase do progresso passa a "Volta concluída. Toque em “Em casa” para fechar a viagem." (`lista.voltaConcluida`). As jornadas da 1.8 reabrem o checklist pela barra.
- **Concluir** Em casa ("Próxima" ou "Pular") fecha a viagem: `returning` → `closed`. Só aí a viagem entra no histórico do aprendizado.
- **Sair no meio** ("Voltar", fechar o app) deixa a viagem em `returning`; Em casa pode ser retomada e as respostas já dadas continuam (cada toque grava na hora).
- Antes da volta concluída, a tela mostra "Em casa abre depois de concluir o checklist da volta." e "Voltar à viagem". Depois de fechada, mostra "Registro da viagem fechado." e "Ver as viagens".
- Os lembretes são reavaliados ao fechar (o motor da 1.6 já trata `closed` como volta concluída).

## 2. Em casa: o passo "Sobrou e faltou" (P17, P40 D1 e D3)

| Regra | Como ficou |
| --- | --- |
| Quem é perguntado | Os consumíveis que estavam na lista (não removidos): `agua`, `gas`, `gelo`, `carvao`, `sacos_lixo`, `papel_hig`, `papel_toalha`, `fraldas`, `lencos`, `racao` (`consumivel` no catálogo; decisão de 26/11/2026). Mais os itens marcados "faltou" na estadia (1.7), mesmo os que não são consumíveis |
| Uma tela | Todos num passo só, como no protótipo escolhido (P17). A SPEC §7 diz "uma pergunta por tela": divergência registrada em `docs/MUDANCAS.md` |
| Respostas | "sobrou" e "faltou" por item, **excludentes** (`Opcao` da B2, 48 de alvo, papel `radio`). Tocar de novo na escolhida desmarca. O que faltou na estadia já vem como "faltou" e pode mudar |
| Gravação | "sobrou": `leftover = 1`, `missing = 0`; "faltou": `missing = 1`, `leftover = 0`; sem resposta: os dois 0. Grava no toque (`responder`), sem rede |
| Ordem | A da lista: categorias e itens na ordem do catálogo |
| Quantidade | "Levado: {quantidade}", no formato da Lista |
| Vazio | "Nenhum consumível na lista para perguntar." |
| Passos 2 e 3 | "Pergunta do camping" e "Sugestão" são da etapa 3 (E3-12, E3-13, E3-25) e não entram. Sem eles, "Pular" e "Próxima" encerram o registro |
| Mascote | Um só, o da rota (parada Em casa) |

**Medição (B6):** `leftover_marked` e `missing_marked` quando a marca **liga**, com `catalog_key` ou, no item escrito à mão, `is_custom: true` (P20). Desligar não tem evento; marcar de novo o que já estava marcado não repete. O "faltou" que veio da estadia não gera evento de novo.

## 3. O histórico do aparelho (P17, P40 D2)

"Daquela pessoa", sem conta na etapa 1, é **o aparelho**. `historicoDoAparelho` entrega ao core, da mais recente para a mais antiga:

- só as viagens `closed` (quem parou antes de concluir Em casa não conta);
- viagem apagada não conta;
- de qualquer tipo (barraca, mochila, motorhome);
- ordem pela **data de ida**; sem data, pela de criação (desempate: a criada depois).

Lê só o que pode mudar alguma coisa: a mais recente (o "faltou") e, para trás, enquanto alguma sobra continua seguida.

**Famílias.** O core pede que as famílias da viagem antiga sejam trocadas pelas da nova. A troca é pela ordem das famílias (na etapa 1, a organizadora é a única); a referência do item gerado é refeita (`chave@família nova`). Sem a troca, o "faltou" de um item por família entraria com a família de outra viagem e a gravação o recusaria.

## 4. O aprendizado na lista nova (P40 D6 e D7; SPEC §5 e §9)

Toda viagem nova, do zero, aplica o aprendizado ao gerar a lista (`gerarEGravar`, ponto de geração da 1.2). A 1.10 (repetir) usa `repetirViagem` do core com o mesmo histórico.

| Caso | Na lista nova | Marca (`learning_kind`) |
| --- | --- | --- |
| Faltou na última viagem, item fora da lista | Entra como item da pessoa (`manual`, que o recálculo não apaga) | `missing`: "faltou na última viagem" |
| Faltou, item removido (repetição) | Volta à lista | `missing` |
| Faltou, item já na lista | Nada muda | sem marca |
| Sobrou em 1 viagem | Nada muda | sem marca |
| Sobrou em 2 seguidas (consumível) | `teto(qty × 0,75)` ou `qty − 1`, mínimo 1 | `reduced`: "sobrou da última vez, de 10 para 8" |
| Cada viagem seguida a mais | Reduz de novo sobre a já reduzida (10, 8, 6, 5, 4, 3, 2, 1) | `reduced`, `learning_steps` + 1 |
| Já em 1 | Fica 1 | `flagged`: "sobrou da última vez" |
| Uma viagem sem a sobra no meio | A contagem recomeça | sem marca |
| Quantidade editada à mão | Não é reduzida | sem marca |

- O aviso "sobrou da última vez" é o texto do catálogo (`alertas.json`, `avisos.sobrou_da_ultima_vez`); "de {de} para {para}" e "faltou na última viagem" estão no arquivo de textos (`aprendizado.*`).
- A água reduzida mostra só o número de galões: o detalhe em litros era da quantidade cheia (como na quantidade editada à mão).
- **Recálculo (1.2, 1.3):** a redução, com o número de reduções, vale sobre a quantidade recalculada até ser desfeita (`learning_steps`).

## 5. Como a mudança é mostrada e desfeita (P40 D5)

- **Na linha do item** (`LinhaDoItem` → `MarcaDoAprendizado`): ícone e texto da marca, abaixo da linha, como "preciso comprar", e o botão "Desfazer" (44 de alvo). Nunca só cor; sem mascote.
- **Faixa "O que mudou pela última viagem"** no alto da Lista, **só na primeira abertura** da viagem nova: "{n} itens mudaram pela última viagem." e uma linha por item ("Ração: faltou na última viagem.") no `LinhaAlerta` da B2, com "Desfazer". O app grava em `estado_local` a chave `aprendizado_mostrado:<trip_id>`; a próxima abertura não mostra a faixa, e a marca segue na linha.
- **Desfazer** é o do core (`desfazerAprendizado`): a quantidade reduzida volta e a marca some. No item que entrou por "faltou", só a marca some; para tirar o item, "Remover da lista" na tela do item (P42 B). O rodapé anuncia "{nome}: mudança desfeita.".
- O título da faixa é `novaViagem.oQueMudou` ("O que mudou pela última viagem"), escrito aqui com o mesmo texto para a 1.10.

## 6. Dados

| Campo | Uso |
| --- | --- |
| `trip_item.missing`, `trip_item.leftover` | Respostas de Em casa (e o "faltou" da estadia, 1.7) |
| `trip_item.learning_kind`, `learning_qty_before`, `learning_percent` | Marca do aprendizado na lista nova (B3, `docs/regras.md` §6) |
| `trip_item.learning_steps` | **Novo (P42):** quantas reduções seguidas valem; 1 ou mais, só com `reduced` |
| `trip.status` | `returning` → `closed` ao concluir Em casa |
| `estado_local` `aprendizado_mostrado:<trip_id>` | A faixa já foi mostrada (só do aparelho) |

**`learning_steps` (P42).** `trip_item` é tabela do PowerSync: a coluna entra pela definição em `src/dados/esquema.ts` e aparece vazia nos aparelhos que já tinham o banco, **sem migração local**. As migrações de `src/dados/migracoes.ts` são só das tabelas que não sincronizam, e não alteram as do PowerSync (regra no topo do arquivo). Linha sem o valor vale uma redução.

**Pendência para a 2.2/B5 (sincronização):** o servidor ainda não tem `trip_item.learning_steps`. A função que aplica a fila (`sync_apply`) só lê os campos que conhece, então o valor fica no aparelho e não sobe. A 2.2 (ou a B5) precisa da migração do servidor, do campo em `sync_apply` e na regra de sincronização, e do teste de ida e volta.

## 7. Testes e jornadas

- **Unitários** (`src/aprendizado/aprendizado.test.ts`, projeto `core`, SQLite do Node): quem é perguntado (os 10 consumíveis, sem removidos, mais o "faltou" da estadia); respostas excludentes e gravação; eventos; abrir, sair no meio e concluir (`closed`); histórico (só `closed`, ordem pela data de ida ou de criação, apagada fora); uma sobra não reduz; duas reduzem com `learning_*`; a série 10 → 8 → 6 → 5 → 4 → 3 → 2 → 1 (sacos de lixo, 4 noites); gás 2 e gelo 2 da viagem de referência vão a 1; item em 1 só sinalizado; sequência quebrada zera; viagem não fechada não conta; só consumível reduz; "faltou" entra com a família da viagem nova; "faltou" traz de volta o removido; quantidade editada não reduz; desfazer; recálculo preserva duas reduções sobre a quantidade nova; faixa só na primeira abertura.
- **Maestro** (`e2e/jornadas/1.9/`): `sobrou-e-faltou.yaml` (trecho "sobrou" da J1 até a viagem seguinte com a ração entrando, a faixa e o desfazer), `sobrou-e-faltou-sem-internet.yaml` (o mesmo em modo avião, fechando o app no meio de Em casa), `duas-sobras.yaml` (três viagens: a terceira nasce com o gás de 2 para 1). `capturas.mjs` roda a principal em claro e escuro, letra 100, 130 e 200 %, e as outras em claro-100; evidências em `docs/evidencias/1.9/`.
