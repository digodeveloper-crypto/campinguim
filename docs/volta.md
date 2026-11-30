# Checklist da volta

Feature **1.8**, 29/11/2026. Cobre **E1-10** ("Checklist da volta: conferir o que veio, tarefas de desmontagem (contar espeques, recolher lixo) e marcar o que precisa secar ou lavar em casa"; critérios: "A lista de ida vira lista de conferência. Itens não conferidos ficam destacados. Itens 'secar em casa' geram um lembrete dois dias depois") e a regra de negócio do PRD §10 ("Estados do item · Volta: conferido, não conferido, secar ou lavar em casa"). Funciona em modo avião (SPEC §4).

Referências: `docs/SPEC.md` §3 (`trip_item.return_state`), §5 (tarefas da volta), §7 (etapa 1, item 8), §10 (lembretes), §12 (`return_checklist_done`), §13 (J1); `docs/DESIGN.md` 3.3 e 7.4; protótipo Rumo, tela 8 (`design/prototipos/rumo/08-volta.html`); decisões do piloto P6, P16, P19 e P30 (28 e 29/11/2026). Código em `apps/mobile/src/volta/`, tela em `apps/mobile/app/viagem/[id]/volta.tsx`.

## 1. Como se chega e o que muda na viagem (P6, P16, P30 D1 e D5)

- A tela da viagem mostra o botão **"Checklist da volta"** enquanto a viagem está em `traveling` (depois de "Confirmar saída", 1.5) ou `returning` (para voltar ao checklist). Com ou sem data de ida.
- **Ao abrir o checklist**, a viagem passa de `traveling` a `returning` (P6: "`returning` ao abrir o checklist da volta (1.8)") e o app grava o dia local em que a volta abriu. Abrir de novo não muda nada. Em qualquer outro estado (`planning`, `packing`, `closed`) abrir a tela não muda o estado.
- **Concluir a volta** não muda o estado: a viagem já está em `returning`, e só a 1.9 ("Em casa") a leva a `closed`. A conclusão fica gravada e a 1.9 a lê por `voltaConcluida(ctx, tripId)` (`src/volta/estado.ts`).
- A volta só se abre depois da saída confirmada. O aviso "Antes de sair" leva à tela da viagem (SPEC §10: "não o início do app"), e dali a pessoa abre o checklist.

## 2. A conferência (E1-10; P16, P30 D6)

A lista de ida vira lista de conferência (`src/volta/modelo.ts`):

| Entra | Fica fora |
| --- | --- |
| Os itens da lista que não foram removidos pela pessoa | Item removido (`removed`) |
| Item adicionado durante a estadia (`origin = manual`) | Item "faltou" (`missing`): foi comprado em falta, não veio de casa (P16) |
| Item-tarefa ("conferir documentos"): entra como **tarefa**, na faixa com "feito" (P30 D6), conta no progresso | |

Três estados por item, **exclusivos** (PRD §10; `return_state`):

| Estado | `return_state` | Como aparece (DESIGN.md 3.3) |
| --- | --- | --- |
| não conferido | `unchecked` | `texto-suave`, losango vazio, "não conferido", **destacado** com a faixa de 4 `separei` à esquerda |
| conferido | `checked` | `texto`, losango cheio com visto, "conferido" |
| secar ou lavar em casa | `dry_at_home` | `carro`, ícone de secar, "secar ou lavar em casa", mais "Lembrete em 2 dias" |

- **Um sinal só (P16).** "Secar ou lavar em casa" é um botão só. A tela grava sempre `dry_at_home`; se o banco trouxer `wash_at_home` (a SPEC §3 o prevê), vale o mesmo sinal na tela e nos lembretes. O catálogo (`itens.json`) não tem marca de "secar" por item; qualquer item pode receber o sinal.
- **Toques** (`aposConferido`, `aposSecar`): "conferido" liga e desliga; em item "secar", o toque passa a conferido simples. "Secar ou lavar em casa" liga em qualquer estado e, ao desligar, **volta a conferido** (a pessoa já tinha olhado o item ao marcar).
- **Progresso "x de y conferidos"**: contam como conferidos os itens `checked` **e** os "secar ou lavar em casa" (quem marcou o sinal viu o item, e o item não pode ficar como pendente). Pendente é só o `unchecked`. Por categoria (régua curta, `Categoria` com `volta`) e no total (número grande e régua da volta: cheia em `texto`, vazia com borda `linha`). Lista vazia nunca completa.
- Mudar o estado de um item da volta **não** mexe em `pack_state` nem em `need_buy`.

## 3. Tarefas da volta (P16: o texto vem do catálogo; D3 do cartão: tabela da 1.2)

`packages/content/catalogo/tarefas.json`, bloco `volta`, seis tarefas, **separadas em dois blocos como no protótipo** (tela 8):

- **Desmontagem** (4): contar os espeques, apagar o fogo até esfriar, recolher todo o lixo, olhar o chão em volta da barraca antes de sair. Cada uma com `FaixaTarefa` e botão "feito".
- **Em casa** (2, `emCasa`): abrir a barraca para secar; guardar o saco de dormir solto. São avisos para depois, como no protótipo (linha com o ícone da casa, sem botão); a 1.9 pode dar "feito" a elas (a tabela já aceita as duas chaves).

O "feito" fica na tabela só local `tarefa_da_viagem` (`trip_id`, `task_key`, `done_at`; migração local 3 da 1.2, P10), a mesma das tarefas de véspera: **sem migração nova** e sem sincronização. As tarefas não entram na régua dos itens conferidos. Os textos vêm do catálogo, não do arquivo de textos (P16, resposta à dúvida D4 do cartão).

## 4. Concluir a volta (P16, D7)

"Concluir a volta" (`acoes.concluirVolta`), no rodapé:

- **Sem itens não conferidos**: conclui na hora.
- **Com itens não conferidos** (permitido, com aviso): o primeiro toque mostra "Faltam N itens sem conferir. Eles ficam marcados como não conferidos." com "Concluir assim mesmo" e "Voltar a conferir". Os itens não conferidos continuam destacados.
- Depois de concluída, o rodapé mostra "Volta concluída. A próxima parada é Em casa." e "Voltar à viagem". O checklist segue aberto para ajustes; a conclusão fica gravada uma vez.
- **Medição (B6):** `return_checklist_done` com `unchecked_count` (0 a 9999, só o número, nunca nome), **uma vez por viagem**, na primeira conclusão. Os itens não conferidos contam os itens da conferência com `unchecked`, inclusive item-tarefa.

Onde fica o estado da volta: `estado_local` (só do aparelho, não sincroniza), com `volta_aberta:<trip_id>` (data local `YYYY-MM-DD`) e `volta_concluida:<trip_id>` (instante). Não há coluna de "volta concluída" na SPEC §3; se a 2.2 precisar sincronizar a conclusão, a decisão e a migração do servidor são dela.

## 5. Lembretes da volta (SPEC §10; P19, P30 D1, D2 e D8)

Pelo motor da 1.6 (`src/lembretes/`): dois tipos novos em `TIPOS_DA_VIAGEM`, sem mexer nos dois que existiam. Horários na configuração (`HORARIOS`), hora local do aparelho:

| Aviso | Quando | Condição | Texto (SPEC §10) | `kind` |
| --- | --- | --- | --- | --- |
| Checklist da volta | Último dia da viagem (`end_date`), 8h | A viagem tem data; a volta não foi concluída; lembretes ligados | `notificacoes.checklistDaVolta`: "Antes de sair: confira o que veio com você" | `return_checklist` |
| Secar a barraca | 2 dias depois da volta, 18h | Há item com "secar ou lavar em casa" (`dry_at_home` ou `wash_at_home`, sem removidos nem "faltou"); lembretes ligados | `notificacoes.secarABarraca`: "A barraca já secou? Pode guardar" | `dry_tent` |

- **A hora do "A barraca já secou?" (18h) é premissa minha:** a SPEC §10 diz só "2 dias depois da volta". Fica em `HORARIOS.secarABarraca` para o responsável confirmar na validação da 0.1.0.
- **O dia da volta** é o último dos dois: o fim da viagem (`end_date`) e o dia em que o checklist abriu. Abrir antes do fim não adianta o aviso; abrir depois do fim, ou numa viagem **sem data**, conta a partir da abertura. Por isso o "A barraca já secou?" existe também sem data (P30 D1), e o "Antes de sair" só com data (RET-02). O dia fica gravado na abertura e não se move depois: o aviso não "anda" a cada abertura do app.
- O sinal "secar" **agenda** o aviso quando o primeiro item é marcado, **mantém** com mais de um e **cancela** quando o último é desmarcado (ou removido, ou marcado "faltou"). Um aviso por viagem, id `<trip_id>:dry_tent`.
- Concluir a volta cancela o "Antes de sair". Tocar em qualquer um dos dois abre a tela da viagem e registra `notification_opened` com `kind` `return_checklist` ou `dry_tent` (tratamento de toque da 1.6, sem mudança).
- **Horário que já passou não agenda, sem aviso** (P19, D8): nada vai para o passado. Mudar as datas depois de concluída a volta não reagenda o "Antes de sair" (concluída). Apagar a viagem cancela os dois.
- A reavaliação sai de `criarVolta` (`src/volta/toques.ts`): depois de gravar uma mudança do sinal "secar" e depois de concluir. A passada geral da raiz (abrir, voltar ao primeiro plano, ir ao segundo plano) acerta o resto.
- Limite herdado da F0 (achado 12; `docs/lembretes.md` §7): aparelho desligado na hora do aviso perde o aviso, aceito na 0.1.0.

## 6. Telas

| Rota | Arquivo | O que mostra | Mascote |
| --- | --- | --- | --- |
| `/viagem/[id]/volta` | `app/viagem/[id]/volta.tsx` | Protótipo tela 8 (parada 4, Volta): cabeçalho "Checklist da volta" com a frase "Cada item conferido antes de guardar no carro."; progresso "x de y conferidos" com a régua da volta; "Desmontagem" (4 tarefas com "feito"); "Em casa" (2 avisos); "Tarefas" (itens-tarefa, só se houver); "Conferir o que volta" (categorias recolhíveis com régua curta, primeira aberta, cada item com "conferido" e "secar ou lavar em casa"). Rodapé: "Concluir a volta" | o da rota (parada Volta) |
| `/viagem/[id]` | `app/viagem/[id]/index.tsx` | **Só um botão** no rodapé, "Checklist da volta", com a viagem em `traveling` ou `returning` | o da rota |

Componentes da B2 usados, sem alterar: `Tela`, `CabecalhoEtapa`, `Rota`, `Categoria` (`volta`), `Regua` (`volta`), `Alternancia` (`conferido`, `secar`, com `falado` obrigatório: "{nome}: conferido", "{nome}: secar ou lavar em casa"), `LinhaEstado` (`conferido`, `naoConferido`, `secar`), `FaixaTarefa`, `Faixa`, `Folha`, `Divisoria`, `Rodape`, `Mensagem` (região anunciada: "Lembrete em 2 dias", aviso de não conferidos, "Volta concluída") e `MensagemErro`. O nome falado da linha diz o estado: "Lanterna, 2, não conferido". Estado nunca só por cor; alvos de 44 dp; sem texto solto no JSX.

## 7. Textos

Existiam: `volta.titulo|intro|conferirOQueVolta|desmontagem|tarefas|progressoConferidos|categoriaAria|alternarConferido|alternarSecar|alternarFeito`, `acoes.concluirVolta`, `estados.conferido|naoConferido|secar|feito`, `mensagens.lembrete`, `notificacoes.checklistDaVolta|secarABarraca`. Novas, em `volta` (escritas por esta feature, português simples, sem exclamação; nenhuma `[PENDENTE]` era desta feature): `carregando`, `vazia`, `progressoFalado`, `faltam` (e `_um`), `completo`, `faltamConferir` (e `_um`), `concluirAssimMesmo`, `voltarAConferir`, `concluida`, `voltarAViagem`. O bloco "Em casa" usa `emCasa.emCasa`.

## 8. Mudanças fora de `src/volta/` (declaradas ao piloto)

| Onde | O que | Por quê |
| --- | --- | --- |
| `src/lembretes/regras.ts`, `motor.ts`, `configuracao.ts` (1.6) | Os tipos `return_checklist` e `dry_tent` em `TIPOS_DA_VIAGEM`, `planejarLembretes` com a situação da volta (opcional), `instanteDepoisDe`, horários novos; o motor lê a volta de `src/volta/estado.ts`. A viagem **sem data** passa a ter plano (só o "A barraca já secou?") | O cartão manda usar o motor da 1.6 para os dois avisos da volta. Nada mudou nos dois avisos antigos |
| `src/lembretes/lembretes.test.ts` (1.6) | Os testes que contavam "dois avisos" por viagem com data passam a contar três (entra o "Antes de sair") e o teste dos horários confere os dois novos | Consequência de o "Antes de sair" ser agendado junto dos demais (cartão, item 5) |
| `app/viagem/[id]/index.tsx` (1.2) | O botão "Checklist da volta" no rodapé, só em `traveling` e `returning` | Entrada da volta (P16). Mínimo, por causa da 1.5 |
| `src/textos/pt-BR.json` | Chaves novas de `volta` | Textos da feature |
| `src/viagens/telas.test.ts` (1.1) | `src/volta` em `PASTAS_DE_COMPONENTES` | A trava de um mascote por tela passa a contar os componentes da volta |

Nenhuma migração: o "feito" das tarefas usa `tarefa_da_viagem` e o estado da volta usa `estado_local`. Nenhuma mudança em `packages/core`, `packages/content`, `supabase/`, tema, componentes ou no resto de `src/dados/`.

## 9. Decisões minhas, para o responsável rever na validação da 0.1.0

1. **A hora do "A barraca já secou?" é 18h** (a SPEC não diz a hora). Aceita pelo piloto como premissa de configuração (P32); o responsável confirma na validação da 0.1.0.
2. **"Secar ou lavar em casa" conta como conferido** no progresso e não fica destacado.
3. **Desligar "secar" volta a conferido**, não a não conferido.
4. **As tarefas "Em casa" não têm "feito"** nesta tela (como no protótipo); a 1.9 decide.
5. **O dia da volta** (último dia entre o fim da viagem e a abertura do checklist) define quando o "A barraca já secou?" chega.
6. **A conclusão da volta fica em `estado_local`**, só no aparelho.
7. **Item-tarefa** ("conferir documentos") entra na faixa de tarefas com "feito" e conta no progresso e no `unchecked_count`.

## 10. Testes e jornadas

| Onde | O que |
| --- | --- |
| `src/volta/volta.test.ts` | Contra o SQLite do Node, com a viagem de referência (69 itens, 6 tarefas de véspera): a conferência traz os itens não removidos, todos `unchecked` e destacados; "faltou" e removido ficam fora, item adicionado na estadia entra, item-tarefa vai para as tarefas; estados exclusivos (tabela dos toques, `wash_at_home`); gravação sem mexer em `pack_state` e `need_buy`; progresso por categoria e total; frases; as seis tarefas (4 + 2) separadas, "feito" por viagem sem mexer nas de véspera; abrir a volta (P6, com e sem data, outros estados, idempotente); concluir (evento com `unchecked_count`, uma vez só, estado segue `returning`); lembretes pelo motor da 1.6: "Antes de sair" no último dia às 8h, cancelado ao concluir, horário passado não agenda; "A barraca já secou?" agendado ao marcar o primeiro item, mantido com dois, cancelado ao desmarcar o último, dia da volta nos três casos, viagem sem data, `wash_at_home`, removido e "faltou" não contam; toques na tela (resposta na hora, fila, falha relê, sem banco); sem rede |
| `src/lembretes/lembretes.test.ts` | Os 37 casos da 1.6, ajustados para o terceiro aviso |
| `e2e/jornadas/1.8/volta.yaml` | Trecho de J1: viagem de referência; "Vou sair" e "Confirmar saída"; abrir a volta; todos "não conferidos" e destacados; conferir alguns; "secar ou lavar em casa" mostra "Lembrete em 2 dias"; as tarefas; concluir com itens não conferidos (aviso) e depois sem; fechar e abrir mantém tudo |
| `e2e/jornadas/1.8/volta-sem-internet.yaml` | O mesmo roteiro com o modo avião ligado do começo ao fim |
| `e2e/jornadas/1.8/lembretes.mjs` | Relógio adiantado e modo avião (`scripts/relogio-e-aviao.mjs`): "Antes de sair: confira o que veio com você" no último dia às 8h e "A barraca já secou? Pode guardar" 2 dias depois, conferidos no sistema e na barra de avisos |
| `e2e/jornadas/1.8/tudo.mjs` | Tudo de uma vez: instala o APK, roda os roteiros em claro e escuro, letra 100, 130 e 200 %, os lembretes, e copia as capturas para `docs/evidencias/1.8/` |

Capturas (só telas do app), nos temas claro e escuro e na letra 100, 130 e 200 %: `docs/evidencias/1.8/`.

Resultado das provas no emulador (30/11/2026, Android 15 de teste, `emulator-5554`): o roteiro principal passou nas seis condições (claro e escuro, letra 100, 130 e 200 %); em claro e letra 100 passaram também o sem internet e a volta completa (51 itens da mochila); a jornada dos lembretes passou (12 passos: alarme "Antes de sair" no sistema, aviso em modo avião, "Já secou?" ao marcar, cancelar ao desmarcar e voltar ao marcar, aviso em modo avião). As jornadas da 1.5 (três roteiros, claro e letra 100) e dos lembretes da 1.6 também passaram depois do rebase. Suíte completa: 7 de 7 etapas (1087 unitários, 137 do servidor, 32 da web).

Ajustes em roteiros de outras features, consequência da 1.8 e da 1.3: `e2e/jornadas/1.6/lembretes.mjs` espera agora três alarmes por viagem com data (o terceiro é o "Antes de sair" do último dia, às 8h), e `e2e/jornadas/1.6/lembretes/2-mudar-data.yaml` procura "Editar respostas" para baixo (o botão foi para a barra da lista, abaixo dos filtros, na 1.3).
