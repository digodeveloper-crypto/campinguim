# Aviso de saída

Feature **1.5**, 29/11/2026. Cobre **E1-06** ("avisar na saída o que está separado mas não está no carro, e o que não foi separado"; critério: "ao tocar em 'vou sair', o app lista os pendentes dos dois tipos antes de confirmar"). Funciona sem internet e grava primeiro no aparelho (SPEC §4).

Referências: PRD E1-06 e §10 ("Estados do item"); `docs/SPEC.md` §3 (`trip.status`), §7 (Aviso de saída), §12 (`departure_checked`), §13 (J1); protótipo Rumo, tela 6 (`design/prototipos/rumo/06-aviso-de-saida.html`); `docs/DESIGN.md` 7.4, 8 e 10; decisões do piloto P6, P13, P14 e P30 (27 a 29/11/2026). Código em `apps/mobile/src/lista/saida/` e `apps/mobile/app/viagem/[id]/saida.tsx`.

## 1. O que a pessoa vê

O botão **"Vou sair"** é a **única ação principal do rodapé** da lista (uma ação principal por etapa, decisão P33), enquanto a viagem está em `packing` (lista pronta, ainda não saiu). "Editar respostas" deixou o rodapé e é ação secundária da `BarraDaLista` (uma linha de ações abaixo das respostas; a 1.3 junta "Adicionar item" ali). Ao tocar em "Vou sair":

| Situação | O que acontece |
| --- | --- |
| Há item fora do carro **ou** tarefa da véspera por fazer | Abre o aviso de saída (`/viagem/<id>/saida`) |
| Nada fora do carro e nenhuma tarefa por fazer | **Confirma direto, sem a tela** (D4): a viagem sai, o evento é registrado e a lista passa a mostrar "Saída confirmada." |

O aviso tem, de cima para baixo (protótipo Rumo, tela 6):

- o cabeçalho "Conferir a carga" (parada Carregar) com o mascote: `pose-alerta` com item fora do carro, `pose-comemorando` com tudo no carro, **também ao abrir a tela já com a carga fechada** (D5). Um mascote só: a rota vai sem o dela (`<Rota comMascote={false}>`), e a trava de um mascote por tela (T9) confere;
- o progresso, só de itens: "{x} de {y} no carro", o que falta e a régua. Com item separado fora do carro: "{n} itens separados ainda fora do carro."; só com itens a separar: "Faltam {n} para o carro."; sem nada fora: "{x} de {y} no carro. Carga fechada.". Anunciado a cada mudança (região `polite`);
- **"Separados e fora do carro"**: os itens `set_aside`, por categoria como a lista principal (categoria que abre e recolhe, "x de y no carro" da categoria inteira). Vazio: "Nenhum item separado ficou fora do carro.";
- **"Não separados"**: os itens `todo`, também por categoria. Vazio: "Nada ficou sem separar.";
- o grupo **"Tarefas da véspera"** (D3, P30), só com as que ainda não estão feitas, cada uma com "feito" (a regra da 1.2, `marcarTarefa`). Some quando todas estão feitas;
- o botão principal no rodapé: **"Sair assim mesmo"** enquanto houver item fora do carro e **"Confirmar saída"** quando a carga fecha. O rótulo só olha os itens; a tarefa da véspera por fazer **não** troca o botão (a tela 6 do protótipo e a J1 pedem "Confirmar saída" com os 3 itens no carro, e a viagem de referência sempre tem as 6 tarefas por fazer).

Cada linha de item mostra nome, quantidade, o estado (com a faixa de 4 e o ícone; "preciso comprar" aparece junto, como na lista) e **um só botão, "está no carro"** (`Alternancia` de 44 dp, nome falado "{nome}: está no carro"). Tocar tira o item da lista na hora e sobe o contador; é o mesmo toque `carro` da 1.4 (`criarMarcacao`, mesma regra e mesma fila de gravações, sem reescrever `src/lista/marcacao/`). Para desfazer, a pessoa volta à lista.

"Voltar" no cabeçalho volta à lista sem mudar nada. **"Sair assim mesmo" e "Confirmar saída" fazem o mesmo**; só o rótulo muda (P30, D1).

Depois de confirmar, a pessoa volta à **tela da viagem** (a lista), que mostra "Saída confirmada." no rodapé e já não tem o botão "Vou sair". A tela da estadia (1.7) e o checklist da volta (1.8) acrescentam o que é deles a essa mesma tela.

## 2. A regra (`src/lista/saida/`)

| Arquivo | O que faz |
| --- | --- |
| `regra.ts` | Puro. `montarAviso(secoes, tarefas)`: as duas listas por categoria, as tarefas por fazer, as contagens, `cargaFechada` e `semPendencia`; `deixadosParaTras(secoes)` (o valor do evento, com o teto de 9999) |
| `secoes.ts` | `secoesNoEstado(secoes, estado)`: as categorias com só os itens de um estado de separação (o "x de y" da categoria segue sendo o da categoria inteira, como nos filtros da 1.4) |
| `confirmar.ts` | `confirmarSaida(ctx, tripId, medicao?, vistoNaTela?, lembretes?)`: `packing` → `traveling`, `reavaliarLembretes` (os avisos de antes da viagem saem do sistema) e `departure_checked`; devolve `{ confirmou, deixadosParaTras }` ou o motivo |
| `ganchos.ts` | `useAvisoDeSaida(tripId)`: lê viagem, itens e tarefas do aparelho; entrega a marcação da 1.4, o "feito" das tarefas e a confirmação |
| `BotaoVouSair.tsx` | O ponto de ligação na lista: `BotaoVouSair` (decide entre abrir o aviso e confirmar direto) e `SaidaConfirmada` (a frase, anunciada, depois da saída) |
| `LinhaDaSaida.tsx` | A linha do item do aviso |

**Quem entra em cada lista (D2 e D3, P30).** Item removido pela pessoa não entra em nenhuma. Item `in_car` não entra em nenhuma. `set_aside` vai para "Separados e fora do carro"; `todo` vai para "Não separados", **também o que tem "preciso comprar"** (ele é `todo`; a marca aparece na linha). As tarefas da véspera por fazer vão para o grupo próprio.

**`left_behind_count` (D2).** Itens que **não estão no carro**: os `set_aside` mais os `todo`, sem os removidos; as tarefas contam à parte e **não entram** no número. Limitado a 0 a 9999 (catálogo da B6). Com a carga fechada vale 0.

**Estado da viagem (P6, P14).** `confirmarSaida` muda `trip.status` de `packing` para `traveling`, com `alterarViagem` (a camada da B4, que já grava para o servidor na etapa 2), e não mexe em mais nada: nem itens, nem tarefas, nem datas. Vale também para a viagem **sem data** (P30). Só `packing` sai:

| Estado da viagem | `confirmarSaida` |
| --- | --- |
| `packing` | sai; grava `traveling` e registra `departure_checked` |
| `traveling`, `returning`, `closed` | `ja-saiu`: nada é gravado e nenhum segundo evento é registrado (um segundo toque não conta duas saídas) |
| `planning` (a lista ainda não foi gerada) ou sem estado | `sem-lista`: nada muda |
| viagem apagada ou inexistente | `inexistente` |

A confirmação usa o número que a pessoa **viu** na tela (`vistoNaTela`), porque os toques "está no carro" gravam numa fila, em sequência, e o último pode ainda não ter chegado ao banco quando o botão é tocado; sem esse número, lê o aparelho.

## 3. Medição (B6)

`departure_checked` com `left_behind_count` (inteiro 0 a 9999), uma vez por saída confirmada, pelo mesmo `useMedicao()` da 1.11. Nada de nome, item, e-mail ou texto livre. A falha da medição nunca impede a saída (B6).

## 4. Textos

Todos em `apps/mobile/src/textos/pt-BR.json` (V5), tom do DESIGN.md 10, sem exclamação. Já existiam: `acoes.vouSair|sairAssimMesmo|confirmarSaida`, `avisoDeSaida.titulo|separadosFora|naoSeparados|naoSeparadosVazio|faltam|faltam_um|completo|noCarroAria`, `lista.tarefasDaVespera`. **Duas chaves novas** (faltava texto):

| Chave | Texto | Onde aparece |
| --- | --- | --- |
| `avisoDeSaida.separadosForaVazio` | "Nenhum item separado ficou fora do carro." | Primeiro bloco, quando todos os separados já estão no carro |
| `avisoDeSaida.saidaConfirmada` | "Saída confirmada." | Rodapé da lista, depois de sair |

Nenhuma chave `[PENDENTE]` era desta feature.

## 5. Mudanças fora das pastas da feature (declaradas ao piloto)

| Onde | O que | Por quê |
| --- | --- | --- |
| `apps/mobile/app/viagem/[id]/index.tsx` e `src/lista/BarraDaLista.tsx` (1.2) | O rodapé fica só com `BotaoVouSair` (e `SaidaConfirmada` ao lado da frase da mudança); "Editar respostas" vai para a nova propriedade `acoes` da `BarraDaLista` | Decisão P33: uma ação principal por etapa; a 1.3 funde "Adicionar item" na mesma linha. A 1.8 e a 1.7 também mexem na tela da viagem |
| `apps/mobile/src/lembretes/regras.ts` (1.6) | `planejarLembretes` não gera os avisos de 3 dias e da véspera quando `trip.status` não é `planning` nem `packing`; `ViagemDoLembrete` ganha `status` opcional; teste em `lembretes.test.ts` | Decisão P33 (toque mínimo autorizado): quem saiu não recebe aviso de antes da viagem |
| `e2e/jornadas/1.2/*.yaml`, `e2e/jornadas/1.6/lembretes/2-mudar-data.yaml` | Só o sentido da rolagem até `editar-respostas` (agora no alto: `UP`) | O botão saiu do rodapé fixo |
| `apps/mobile/src/lista/` | Só a pasta nova `saida/` | Cartão, item 4 |

A regra de marcação da 1.4 (`src/lista/marcacao/`), o core, o catálogo, `src/dados/`, o tema e os componentes **não foram alterados**.

## 6. Testes e jornadas

| Onde | O que |
| --- | --- |
| `src/lista/saida/saida.test.ts` | Contra o SQLite do Node, com a viagem de referência (69 itens e 6 tarefas): 3 itens `set_aside` e o resto no carro → a primeira lista tem exatamente os 3 e a segunda está vazia ("Nada ficou sem separar."); item `todo` aparece na segunda; `in_car` não aparece em nenhuma; removido não aparece; agrupamento por categoria na ordem da lista, com o "x de y" da categoria inteira; tarefas por fazer num grupo próprio, fora do número de itens; "preciso comprar" entra uma vez; "está no carro" ali tira o item e atualiza o contador (66 → 69 de 69, "Carga fechada."); botão "Sair assim mesmo" → "Confirmar saída"; sem pendência (e tarefa por fazer como pendência); confirmar com pendências grava `traveling` e `left_behind_count` 3; o número soma `todo` e `set_aside` sem tarefas e sem removidos (67); confirmar sem pendência (0); número visto na tela e teto 9999; confirmar de novo não grava nem conta outra saída; `planning` e viagem inexistente não mudam; só o estado da viagem muda; viagem sem data; a lista da viagem que saiu continua abrindo; `returning` não volta a `traveling`; textos sem exclamação |
| `e2e/jornadas/1.5/aviso-de-saida.yaml` | J1 ("aviso de saída com 3 itens fora do carro"): lista de referência; "Vou sair" com tudo por fazer; 66 itens ao carro ali mesmo; os 3 restantes separados com os toques da 1.4; as duas listas; "Sair assim mesmo"; os 3 ao carro, "69 de 69 no carro. Carga fechada." e "Confirmar saída"; as tarefas seguem no grupo próprio; confirma, volta à lista com "Saída confirmada." e sem "Vou sair"; fecha e abre; `departure_checked=1` |
| `e2e/jornadas/1.5/aviso-de-saida-pendencias.yaml` | "Sair assim mesmo" com tudo por fazer; voltar sem confirmar não muda nada; `departure_checked=1` |
| `e2e/jornadas/1.5/aviso-de-saida-sem-internet.yaml` | Tudo com o modo avião ligado: os 69 itens ao carro e as 6 tarefas feitas no aviso; ao voltar, "Vou sair" confirma direto, sem a tela; fecha e abre |
| `e2e/jornadas/1.5/capturas.mjs` | Roda a J1 nas 6 condições (claro e escuro × letra 100, 130 e 200 %) e copia as capturas para `docs/evidencias/1.5/<condição>/` |

A prova do número exato de `left_behind_count` fica nos testes unitários (a tela de verificação do aparelho só conta eventos).

## 7. Pendências e decisões para o responsável revisar na 0.1.0

- **Tarefa da véspera por fazer não troca o botão.** O botão olha só os itens (pedido literal da tela 6 e da J1). A tarefa por fazer aparece no grupo próprio e, se for a única pendência, faz o "Vou sair" abrir a tela em vez de confirmar direto. Se o responsável preferir que o botão só diga "Confirmar saída" quando nem as tarefas estiverem por fazer, é uma linha em `saida.tsx`.
- **Lembretes depois da saída (resolvido na rodada 1, P33).** `planejarLembretes` não gera os avisos de 3 dias e da véspera quando a viagem já saiu, e `confirmarSaida` reavalia os lembretes logo depois de mudar o estado: o que estava agendado é cancelado, e as passadas gerais (abrir o app) não os trazem de volta. Os lembretes da volta (1.8) são outros avisos e não são afetados.
- Desfazer a saída não existe na 0.1.0 (a SPEC não pede); a lista não tem como voltar a `packing`.
- A tela "Durante a estadia" é da 1.7: até lá, "a tela da viagem" é a lista, com "Saída confirmada.".
