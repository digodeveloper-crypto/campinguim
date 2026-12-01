# Feature 1.10: repetir a última viagem e modelos salvos

PRD **E1-12** ("Repetir a última viagem ou salvar uma lista como modelo. Uma nova viagem é criada em um toque a partir da anterior, com os ajustes do E1-11 aplicados"). SPEC §7 ("Nova viagem a partir da anterior: 'Repetir a última' e modelos salvos. Mostra o que mudou por aprendizado"), §3 (`trip.source_trip_id`), §5 (Aprendizado), §12 (`trip_created` com `from_previous`, `trip_repeated`), §13 J1 (último passo). Decisões do piloto P1, P6, P18, P23, P33, P37, P40 e P44 (`C:\campinguim-wt\_cartoes\00-decisoes-do-piloto.md`).

## 1. O que a pessoa vê

- **Início.** Logo abaixo da viagem em andamento (antes das outras viagens, que crescem com o tempo), o botão **"Repetir a última"**, com a linha "Última concluída: {nome}". Só aparece quando existe viagem concluída (`closed`, P44 D5); sem ela, o botão não aparece. Abaixo, **"Modelos salvos"** (sempre).
- **Um toque em "Repetir a última"** cria a viagem nova e abre a tela da viagem repetida: o nome novo, "Nova viagem a partir de {anterior}, sem data." e o bloco **"O que mudou pela última viagem"** (o mesmo texto da faixa da 1.9), com uma linha por mudança:
  - o que faltou na última viagem e entra na lista (ícone "entrou");
  - o que sobrou em viagens seguidas e vem reduzido, "de 10 para 8" (ícone "informação");
  - o que sobrou mas já estava em 1 ("sobrou da última vez");
  - o que sai da lista (ícone "saiu"; na prática, os ajustes do camping, que a repetição não leva).
  Sem mudança: "Nada mudou: a lista é a da última viagem." O rodapé tem uma ação: **"Ver a lista"**. Na lista, cada item que mudou tem a marca da 1.9 na linha (com o "Desfazer"); a faixa "O que mudou pela última viagem" da 1.9 não aparece de novo, porque a pessoa acabou de ver o resumo (complemento da P44).
- **Lista.** No fim, depois de "Removidos", a ação discreta **"Salvar como modelo"** (P44 D1), em qualquer etapa da viagem. O rodapé de uma ação (P33) e a barra de duas ações (P37) não mudam.
- **Modelos salvos.** Vinda da lista, a tela abre com "Salvar {viagem} como modelo", o campo "Nome do modelo" (começa com o nome da viagem) e "Salvar modelo". Cada modelo é uma linha de 56 com o nome e "2 noites · 4 pessoas": um toque cria a viagem nova e abre a lista dela. Abaixo de cada linha, "Renomear" (o campo aparece na própria linha) e "Apagar" (a confirmação aparece na própria linha, sem caixa do sistema). Sem modelos: "Nenhum modelo salvo. Para salvar, abra uma viagem e toque em Salvar como modelo." e "Ver as viagens".

Telas sem protótipo (P3): montadas com `Tela`, `CabecalhoEtapa`, `Rota`, `Botao`, `Discreto`, `Folha`, `LinhaAlerta`, `Vazio`, `Mensagem`, `CampoTexto`, `LinhaDeBotoes`. Um mascote só na tela da viagem repetida (o da rota); nenhum no Início nem nos modelos.

## 2. Regras

| Regra | Como ficou | Fonte |
| --- | --- | --- |
| "A última" | A viagem `closed` mais recente do aparelho, na mesma ordem do histórico do aprendizado (data de ida; sem data, a de criação). Viagem apagada ou não concluída não conta | P18, P44 D5, P40 D2 |
| O que herda | As respostas (tipo, noites, pessoas por faixa, pets, clima, chuva, destino), os itens manuais não removidos, as quantidades editadas e os removidos. Família e pessoas novas (UUIDs novos), iguais às da anterior | P18, P44 D2; `repetirViagem` do core |
| O que não herda | Datas (nasce sem data, RET-02), nome (novo automático), estados (todos zerados), ajustes do camping, marcas do aprendizado antigo | P18; regras.md §4 ponto 12 |
| Nome | O automático da R2: com destino, o destino ("Cunha"); sem destino, "Viagem sem data". A pessoa troca depois em "Editar respostas" (1.2) | R2, P23 (ver §6) |
| Aprendizado | `repetirViagem` aplica o histórico do aparelho da 1.9 (`historicoDoAparelho`, `src/aprendizado/historico.ts`): o que faltou na última entra (ou volta, se removido); consumível que sobrou em viagens seguidas vem reduzido, com a marca na linha | E1-11, P40 |
| Estado | A viagem nasce com a lista gravada, já em `packing` (P6: a lista existe) | P6 |
| Origem | `trip.source_trip_id` = a anterior. A viagem original não muda | SPEC §3 |
| Modelo | Respostas sem data + itens manuais não removidos + gerados com quantidade editada ou removidos. Sem estados, sem marcas do aprendizado. As famílias viram `familia-<posição>` no modelo e a família da viagem nova ao usar | P18, P44 D3 |
| Criar de modelo | Mesma criação da repetição, sem `source_trip_id`; aplica o aprendizado do histórico como toda viagem nova; abre direto a lista, com a faixa da 1.9 na primeira abertura, como toda viagem nova | P44 D6, P40 D5 |
| Limite | Nenhum na 0.1.0 | P18 |
| Renomear e apagar | Nome de 1 a 120 letras, sem espaço nas pontas. Apagar some de vez (é só do aparelho); as viagens criadas pelo modelo não mudam | P44 D3 |

## 3. Medição

| Ação | Eventos |
| --- | --- |
| Repetir a última | `trip_created` com `from_previous: true` (mais `kind`, `nights`, `people`, `has_dates: false`, `has_destination`), `trip_repeated` (sem propriedades) e `list_generated` (`items_added` = itens da lista não removidos, `items_removed` = 0), uma vez cada |
| Criar de modelo | `trip_created` com `from_previous: false` e `list_generated`. Não é viagem repetida: sem `trip_repeated` (P44 D4) |
| Salvar, renomear, apagar modelo | Nenhum (não há evento no catálogo da B6) |

O `list_generated` é o mesmo de toda lista gerada (1.2): a lista da viagem nova nasce aqui, e não pela abertura da tela.

## 4. Dados

- **Tabela só local `modelo`** (migração local 4, `apps/mobile/src/dados/migracoes.ts`; `docs/dados-locais.md` §4): `id`, `nome`, `respostas` (JSON), `itens` (JSON), `criado_em`, `atualizado_em`. Nunca sincroniza na 0.1.0. Camada de acesso: `apps/mobile/src/dados/acesso/modelos.ts` (criar, listar, obter, renomear, apagar; confere nome e JSON). O conteúdo do JSON é do app (`src/repetir/modelo.ts`) e é conferido na leitura: modelo que não confere ("Este modelo não abre mais") não cria viagem.
- A nova tabela entrou também em `TABELAS_SO_LOCAIS` da verificação da B4 (`src/dados/verificacao.ts`), senão a verificação acusaria tabela desconhecida.
- **Gravar em passos.** A camada da B4 grava a viagem (com família e pessoas) numa transação, os itens noutra, marca os removidos e muda o estado. Se o app cair no meio, a viagem fica em `planning` e a lista abre pelo caminho comum (`garantirLista`, 1.2): nada se perde nem duplica; no pior caso a lista sai sem os ajustes herdados.
- Dois toques rápidos no botão não criam duas viagens: a ação roda uma de cada vez.

## 5. Código

| Onde | O quê |
| --- | --- |
| `apps/mobile/src/repetir/repetir.ts` | `ultimaViagemFechada`, `repetirAUltima`, `salvarComoModelo`, `criarDeModelo` |
| `apps/mobile/src/repetir/modelo.ts` | O que o modelo guarda, ida e volta do JSON conferida, nome do modelo |
| `apps/mobile/src/repetir/familias.ts` | Troca das famílias nas referências dos itens (`chave@família`) |
| `apps/mobile/src/repetir/oQueMudou.ts`, `ResumoDoQueMudou.tsx` | O resumo "O que mudou pela última viagem" |
| `apps/mobile/src/repetir/leitura.ts`, `ganchos.ts` | Leituras e ganchos das telas |
| `apps/mobile/src/repetir/SecaoRepetir.tsx`, `LinhaDoModelo.tsx` | Bloco do Início e linha do modelo |
| `apps/mobile/app/viagem/repetir.tsx`, `app/modelos.tsx` | As duas telas novas |
| `apps/mobile/app/inicio.tsx`, `app/viagem/[id]/index.tsx` | Toque mínimo: o bloco no Início e "Salvar como modelo" no fim da lista |
| `apps/mobile/src/componentes/Botoes.tsx` (compartilhado, P46) | O texto do `Botao` sem ícone ocupa a largura do botão: com letra em 100 %, o Android cortava a última palavra ("Ver a" no lugar de "Ver a lista") |

## 6. Pendências e pontos para o responsável

1. **Limite de modelos na versão gratuita** (PRD §18 reserva "modelos ilimitados" para a versão paga): sem limite na 0.1.0; decidir quando houver versão paga.
2. **Sincronização dos modelos** (aparecer em outro aparelho): não sincronizam na 0.1.0; a entidade não está na SPEC §3. Fica para a 2.2/B5.
3. **Nome da viagem repetida**: segue a R2 (sem data: o destino, ou "Viagem sem data"). A P44 D2 cita "Viagem, {mês}" (P23), que pede data; como a viagem nasce sem data, a R2 vale. Confirmar.
4. **Destino herdado**: tratado como resposta (está no formulário da 1.1), então a viagem repetida e o modelo levam o destino.
5. O aviso remoto "Repetir a última viagem" antes de feriados (RET-05) é da 3.9; ele usará `repetirAUltima`.

## 7. Testes e jornadas

- Unitários (`apps/mobile/src/repetir/repetir.test.ts`, projeto `core`, SQLite do Node): a última viagem; 1 `trip` com `source_trip_id`, 1 `trip_family`, pessoas iguais com UUIDs novos; sem data e nome automático; estados zerados; removidos, manuais e quantidades editadas levados; ajuste do camping não levado; aprendizado (faltou entra mesmo removido; duas sobras seguidas reduzem com o aviso; uma sobra só não reduz); a original não muda (linha a linha); eventos uma vez cada; a lista não é gerada de novo ao abrir; resumo com entradas, saídas e reduções; modelos (salvar sem data e sem estados, criar com as respostas do modelo e o aprendizado, sem contar como repetida, listar, renomear, apagar, sem limite, conteúdo que não confere). Migração 4 em `src/dados/__testes__/migracoes.test.ts`.
- Jornadas Maestro (`e2e/jornadas/1.10/`), em modo avião: `repetir.yaml` (J1, último passo: viagem de referência fechada em Em casa com sobra, "Repetir a última" duas vezes, o gás reduzido na segunda) e `modelos.yaml` (salvar, renomear, usar, apagar). `capturas.mjs` roda as duas em tema claro e escuro e letra 100, 130 e 200 %; capturas em `docs/evidencias/1.10/`.
