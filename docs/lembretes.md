# Lembretes locais e pedido de permissão

Feature **1.6**, 28/11/2026. Cobre **E1-08** (véspera), **RET-03** (permissão no momento certo) e **RET-04** (3 dias antes, só com itens a separar); atende **RET-02** (sem data, sem lembrete), **NF-06** (chega sem internet, a pessoa controla) e **RET-08** na parte "lembretes de viagem". É também o motor que a 1.8 usa para os lembretes da volta e de "secar a barraca".

Referências: `docs/SPEC.md` §10 e §13 (J3); decisões do piloto P1, P3, P19 (corrigida em 28/11/2026) e as respostas Q1 a Q3 de 28/11/2026; decisão D2 do responsável (alarme exato, 26/11/2026); prova F0-3 (`docs/prova-tecnica/evidencias/F0-3/LEIA-ME.md`).

## 1. Os avisos da 0.1.0

Só os dois avisos antes da viagem (P19). Os dois da volta ("Antes de sair" e "A barraca já secou?") entram pelo mesmo motor na 1.8 (`docs/volta.md`, seção 5). Horários em `apps/mobile/src/lembretes/configuracao.ts` (SPEC §10: "os horários são premissas e ficam em config"), na hora local do aparelho:

| Aviso | Quando | Condição | Texto (SPEC §10, arquivo de textos) | `kind` |
| --- | --- | --- | --- | --- |
| Faltam itens para separar | 3 dias antes da ida, 19h | Há itens `todo` (`contarItensASeparar` da 1.2) | `notificacoes.faltamItens` / `_um` ("Faltam 3 dias: N itens para separar") | `pack_reminder` |
| Véspera | Dia anterior à ida, 18h | A viagem tem data | `notificacoes.vespera` | `eve_reminder` |

Título do aviso: o nome da viagem ("Cunha, dez/2026"); sem nome, "Campinguim". Canal do Android: "Lembretes de viagem" (`lembretes-de-viagem`), importância alta.

Regras (testadas em `src/lembretes/lembretes.test.ts`):

- sem data, apagada ou com os lembretes desligados: nenhum aviso;
- **horário que já passou não agenda, sem aviso** (P19). Ida daqui a 2 dias: só a véspera; criada depois das 18h da véspera: nenhum;
- o de 3 dias acompanha o número de itens a separar e **some quando chega a zero**;
- **viagem que já saiu** (`trip.status` diferente de `planning` e `packing`, depois de "Confirmar saída" da 1.5) não tem aviso de 3 dias nem de véspera; a confirmação da saída reavalia os lembretes (decisão P33);
- mudar a data reagenda tudo; tirar a data cancela tudo; apagar a viagem cancela tudo;
- desligar "lembretes de viagem" cancela tudo; ligar agenda de novo.

A pessoa não escolhe a hora na 0.1.0 (resposta Q2 do piloto): o seletor de hora não está no PRD e fica como **pendência para o responsável**.

## 2. O motor (`apps/mobile/src/lembretes/`)

| Arquivo | O que faz |
| --- | --- |
| `configuracao.ts` | Horários, canal e quantas tentativas de agendar |
| `regras.ts` | Puro: `planejarLembretes(situacao, agora)`, `instanteAntesDe`, ids `<trip_id>:<kind>`, dados do aviso |
| `motor.ts` | `reagendarLembretesDaViagem`, `reavaliarLembretes` (o mesmo, para a 1.3 e a 1.4), `cancelarLembretesDaViagem`, `reagendarTodosOsLembretes`, `ligarLembretes`, `lembretesLigados`, `semFalhar` |
| `permissao.ts` | O fluxo da tela de permissão, puro sobre a porta do sistema |
| `sistema.ts` | A porta `SistemaDeAvisos` (agendar, cancelar, listar, permissão, alarme exato, configurações) |
| `avisosDoSistema.ts` | A porta sobre o `expo-notifications` 58.1.9 (AlarmManager do Android) |
| `ganchos.ts` | `useLembretesEmDia` e `useAbrirTelaDoAviso` (raiz do app), `useReavaliarLembretes` (marcação da 1.4) e a origem da abertura para a medição |
| `agrupar.ts` | `agruparPassadas`: toques seguidos na lista viram uma passada só pelo sistema de avisos |

Como o motor deixa o sistema em dia: lê a viagem, conta os itens a separar, calcula o plano e compara com a **lista de agendados do sistema** (os ids são determinísticos, nada é guardado no banco, nenhuma migração nova). Agenda o que falta, troca o que mudou (hora, texto ou título) e cancela o que sobrou. Depois de agendar, lê a lista de novo e **tenta mais uma vez** o que não apareceu (achado da F0-3, observação 10: um primeiro agendamento logo depois de instalar se perdeu sem sinal); se ainda faltar, devolve em `faltando`, sem fingir. As passadas vão numa fila, uma por vez. Erro do sistema de avisos nunca derruba a gravação nem a tela (`semFalhar`).

Quem chama:

| Momento | Onde |
| --- | --- |
| Nova viagem com data | `aoCriarViagemComData(tripId, { ctx, sistema })` (gancho da 1.1), passado por `app/viagem/nova.tsx`. A lista ainda não existe: entra só a véspera |
| A lista nasce (a tela da lista abre e gera) | `lerDadosDaLista` (`src/lista/leitura.ts`) chama `aoGerar` quando gera; a lista (`src/lista/ganchos.ts`) pede `useReavaliarLembretes(tripId)` ali. O aviso de 3 dias entra com a lista na tela, sem esperar o app sair (QA da 1.6, rodada 1, R1) |
| Editar respostas (data mudou, entrou ou saiu; a lista recalculada, ou gerada se ainda não existia) | `app/viagem/[id]/editar.tsx`, depois de `salvarRespostas` |
| Abrir o app, voltar ao primeiro plano, ir para o segundo plano | `useLembretesEmDia` em `app/_layout.tsx`: rede de segurança (avisos que o Android apagou, mudanças que nenhuma tela avisou) |
| Ajustes, chave "lembretes de viagem" | `app/ajustes/index.tsx` |
| Mudança de estado de item (1.4), na lista e na tela do item | `criarMarcacao` (`src/lista/marcacao/ganchos.ts`) chama `depoisDeMudarEstado` depois de gravar cada toque nos dois passos; a lista (`src/lista/ganchos.ts`) e a tela do item (`src/lista/marcacao/useItem.ts`) passam `useReavaliarLembretes(tripId)`. Toques seguidos se agrupam (`agruparPassadas`); "preciso comprar" não reavalia (não muda o que falta separar). Ligado no rebase sobre a 1.4 (29/11/2026) |
| Adicionar, remover ou restaurar item (1.3) | `reavaliarLembretes(deps, tripId)`. Quem fizer o rebase por último liga (decisão P28, item 5): se a 1.3 entrar no `main` antes da 1.6, a 1.6 liga nos pontos dela ao realinhar; senão, a 1.3 liga. Até lá, a passada do segundo plano acerta o número |
| Apagar viagem | `cancelarLembretesDaViagem`. Não há tela que apague viagem na 0.1.0; a passada geral também cancela avisos de viagem apagada |

## 3. Permissão (RET-03, D2, P19)

- **Nunca na abertura nem antes de a viagem ter data.** A tela `app/viagem/[id]/permissao.tsx` aparece **uma vez**, logo depois de a primeira viagem com data ser criada (ou ganhar data na edição), e **antes** do pedido do Android. Sem protótipo (P3): `CabecalhoEtapa` com o mascote `pose-alerta` (o único da tela), uma folha com quando cada aviso chega, e "Permitir avisos" / "Agora não".
- "Permitir avisos" mostra o pedido do sistema. Permitido, e sem o alarme exato no aparelho, a mesma tela pede o **alarme exato** (D2): "Abrir o ajuste do Android" abre "Alarmes e lembretes"; "Seguir sem isso" segue com o aviso aproximado. Recusado (ou "seguir sem isso"), o app **não pede de novo** (`estado_local`, `lembretes_alarme_exato_recusado`).
- **Negada:** a tela mostra a mensagem de erro (ícone, texto e ação) "Os avisos estão desligados neste celular. Os lembretes da viagem não aparecem." com "Abrir as configurações" (configurações do app no Android) e "Ver a lista". Ao voltar das configurações com a permissão dada, a tela segue o fluxo. O app não quebra e os avisos continuam agendados: se a pessoa ligar depois, eles aparecem.
- **"Não pedida" e "negada" no Android 13 ou mais novo.** O `expo-notifications` 58.1.9 devolve `denied` também para a permissão que nunca foi pedida (o status sai de "os avisos estão ligados?", falso até a pessoa permitir). Visto no emulador (Android 16) em 29/11/2026: sem a correção, a primeira viagem com data abria a tela já no estado negado. Agora vale `canAskAgain` (o sistema ainda mostra o pedido: "não pedida") junto da memória de que o app já pediu (`estado_local`, `lembretes_permissao_pedida`): sem a permissão depois de um pedido, é recusa, na tela e nos Ajustes (`permissaoPelaResposta` em `sistema.ts`; `lerPermissaoDoAviso` e `pedirPermissaoDoAviso` em `permissao.ts`).
- Depois da primeira vez, a tela não volta (`estado_local`, `lembretes_permissao_explicada`), qualquer que tenha sido a resposta. O estado fica nos **Ajustes**.
- "Agora não" segue para a lista sem o pedido do sistema.

Estado do app em `estado_local` (só do aparelho, nunca sincroniza): `lembretes_de_viagem` ('1' ou '0', padrão ligado), `lembretes_permissao_explicada`, `lembretes_permissao_pedida`, `lembretes_alarme_exato_recusado`.

## 4. Ajustes mínima (P1, D3 do cartão)

`app/ajustes/index.tsx`, aberta pelo botão discreto "Ajustes" no topo do Início (resposta Q3-d do piloto). Sem protótipo e sem mascote. Mostra:

- a chave "Lembretes de viagem" (caixa de marcar de 44 dp, com o estado falado), com o que ela faz; mudar anuncia "Lembretes de viagem ligados." ou "desligados.";
- permissão negada: a mesma mensagem com "Abrir as configurações";
- permissão ainda não pedida, **com** uma viagem com data: "Permitir avisos" (pedido do sistema por iniciativa da pessoa);
- permissão ainda não pedida, **sem** viagem com data (só viagens sem data, ou nenhuma): só o texto neutro "O app pede para mandar avisos quando você criar uma viagem com data.", sem botão (decisão P28 do piloto, 29/11/2026; RET-03, "nenhum pedido de permissão antes de a pessoa ter uma viagem com data"; observação 1 do QA, rodada 1). A regra fica em `blocoDaPermissaoNosAjustes` e `temViagemComData` (`permissao.ts`);
- alarme exato não concedido: a frase do atraso possível e "Abrir o ajuste do Android" (iniciativa da pessoa; não é o app pedindo de novo).

Avisos de grupo e de reativação (RET-08) entram com as features deles; conta, privacidade e sobre (`ajustesDoApp.conta|privacidade|sobre`) seguem pendentes para as etapas 2 e 3.

## 5. Tocar no aviso

Abre a tela da viagem (`/viagem/<id>`), não o Início (SPEC §10):

- app fechado: `app/+native-intent.ts` faz o app já nascer na viagem do aviso (achado da F0-3);
- app aberto ou em segundo plano, em qualquer tela: `useAbrirTelaDoAviso` empurra a viagem depois que o navegador montou, uma vez por toque.

Medição: `notification_opened` com `kind` (`pack_reminder`, `eve_reminder`) a cada toque; a abertura do app por um aviso conta `app_opened` com `origin: notification` (a 1.6 entrega a origem ao provedor da 1.11).

## 6. Permissões do Android (lista fechada)

Conferido no manifesto final do APK novo (`npm run app:gerar`; `scripts/testes/manifesto.test.ts`). O `expo-notifications` 58.1.9 traz cinco permissões; ficam duas, saem três (`blockedPermissions` em `apps/mobile/app.config.ts`):

| Permissão | Quem traz | Decisão |
| --- | --- | --- |
| `POST_NOTIFICATIONS` | expo-notifications | **Fica**: mostrar o lembrete (Android 13+), pedida só na tela de explicação |
| `RECEIVE_BOOT_COMPLETED` | expo-notifications | **Fica**: os lembretes voltam depois de reiniciar o celular (prova F0-3, caso c) |
| `ACCESS_NETWORK_STATE` | firebase-messaging | **Sai**: só para avisos por servidor (volta com a `c2dm`, na feature dos avisos remotos) |
| `WAKE_LOCK` | firebase-messaging | **Sai**: idem |
| `READ_APP_BADGE` | ShortcutBadger | **Sai**: selo no ícone, o app não usa (trava "selo de fabricante") |

Lista final: `INTERNET`, `POST_NOTIFICATIONS`, `RECEIVE_BOOT_COMPLETED`, `SCHEDULE_EXACT_ALARM`, `VIBRATE` e a interna `DYNAMIC_RECEIVER_NOT_EXPORTED_PERMISSION`. `USE_EXACT_ALARM` e localização continuam fora.

**`VIBRATE` (pendência T8): fica, confirmado no emulador em 29/11/2026.** O canal "Lembretes de viagem" nasce com a vibração ligada e o aviso entregue vibra: no `dumpsys notification`, o canal tem `mVibrationEnabled=true` (`docs/evidencias/1.6/lembretes/canal.txt`) e os dois avisos que chegaram em modo avião têm vibração efetiva (`mVibration= Composed{...duration=350...}` em `aviso-faltam.txt` e `aviso-vespera.txt`). A permissão vem do modelo do Expo e não lê dado da pessoa.

Ícone do aviso: o ícone de uma cor do app (`assets/icone-uma-cor.png`) no tom `acento` do tema claro (plugin do `expo-notifications` no `app.config.ts`).

## 7. Limites conhecidos (decididos)

- **Aparelho desligado na hora do aviso:** o aviso daquele horário se perde, sem aviso de atraso (decisão do responsável para a 0.1.0).
- **"Forçar parada"** do app nas configurações do Android cancela os avisos agendados (Android 15 ou mais novo; prova F0-3, caso f). Voltam quando o app abre de novo: a primeira passada de cada abertura agenda tudo de novo (`refazer`), porque a lista do expo-notifications ainda mostra os avisos que o Android apagou.
- **Sem o alarme exato,** o Android entrega o aviso numa janela: na prova, a janela de um aviso a 30 minutos foi de cerca de 22 minutos; para avisos a dias de distância, pode passar de 1 hora. Não medido em aparelho real. Os textos "até 1 hora depois" (`notificacoes.permissao.alarmeMotivo` e `ajustesDoApp.semAlarmeExato`) **ficam** e serão confirmados na prova em celular de verdade (V9), antes da 1.0.0 (decisão P28, item 2; observação 2 do QA, rodada 1).
- **Celular físico (V9):** o roteiro de lembretes será repetido quando o responsável liberar o aparelho; a aprovação no emulador não depende disso.
- O número de itens no aviso de 3 dias é o do momento do último agendamento (criação, edição, abertura, saída do app ou mudança de item).

- **Fora da 1.6 (decisão P28, itens 3 e 4; vão para a 1.13):** o título e o "Voltar" do cabeçalho não crescem na hora quando a letra muda com os Ajustes abertos (componente da B2), e a instabilidade da jornada `1.4/marcar-itens`.

## 8. Testes, jornadas e evidências

| Onde | O que |
| --- | --- |
| `src/lembretes/lembretes.test.ts` | 37 casos: horários e textos (plural e singular), virada de mês e ano, sem data, apagada, desligados, já passou (incluindo o minuto exato), data inválida, ids; motor contra o SQLite do Node com a lista da 1.2 (agenda e confere na lista do sistema, mantém sem mudança, refaz o agendamento perdido, devolve o que faltou, muda a data, tira a data, apaga a viagem, número de itens até zero, desligar e ligar, avisos de outros donos intocados, "refazer" na abertura, passadas simultâneas, gancho da 1.1, a lista que nasce com o app aberto já sai com o de 3 dias e voltar à tela não pede outra passada, editar respostas antes de a lista abrir, sistema quebrado); ligação com a marcação da 1.4 (o toque reavalia depois de gravar, o número cai e o aviso some no último item, "preciso comprar" não reavalia, toques seguidos agrupados); fluxo da permissão (etapas, uma vez só, pedido só depois do toque, alarme concedido, recusado sem pedir de novo, negada sem quebrar; "denied" do Android 13+ antes do pedido é "não pedida"; recusou uma vez e o sistema ainda perguntaria: negada; Ajustes sem viagem com data só com o texto neutro, e viagem apagada deixa de contar) |
| `src/viagens/telas.test.ts` (1.1) | A trava de um mascote por tela vale para a tela de permissão e os Ajustes |
| `e2e/jornadas/1.6/permissao-concedida.yaml` | Sem data, sem pedido, e os Ajustes só com o texto neutro (sem "Permitir avisos"); com data, a explicação antes do pedido do Android; permitir; alarme exato; Ajustes ligar e desligar; a segunda viagem com data sem explicação |
| `e2e/jornadas/1.6/permissao-negada.yaml` | Negar no pedido do Android; mensagem com o atalho; lista normal; Ajustes com o atalho |
| `e2e/jornadas/1.6/lembretes.mjs` | Relógio adiantado e modo avião, alarmes conferidos no `dumpsys alarm` com a lista na tela e o app em primeiro plano (sem passar pelo segundo plano), troca da data, aviso de 3 dias com o app fechado e véspera com o app aberto, tocar abre a lista (`scripts/relogio-e-aviao.mjs`, sempre por `scripts/android.mjs`) |
| `e2e/jornadas/1.6/capturas.mjs` | As telas da feature em claro e escuro, letra 100, 130 e 200 % (`capturas/*.yaml`, incluindo os Ajustes sem viagem com data em `telas-sem-data.yaml`) |
| `e2e/jornadas/1.6/tudo.mjs` | Tudo de uma vez: instala o APK, roteiros 1.1 e 1.6, lembretes, capturas, e copia as evidências para `docs/evidencias/1.6/` |
| `e2e/jornadas/1.1/criar-viagem-com-data.yaml` | Ajustado: a primeira viagem com data passa pela explicação ("Agora não") |

**Permissões no começo de cada roteiro.** O Maestro concede todas as permissões ao abrir o app (padrão do `launchApp`), e limpar os dados não desfaz permissão já dada. Por isso os roteiros que dependem do pedido abrem o app com `permissions: { notifications: unset }` (e `deny` onde a recusa precisa continuar), e o executor (`scripts/jornadas.mjs`, `capturas.mjs`, `lembretes.mjs`) chama `permissoesDeAparelhoNovo` (`scripts/android.mjs`) antes de cada roteiro: aviso não pedido e alarme exato no padrão do sistema.

**Execução no emulador (campinguim-a, Android 16), 29/11/2026, depois do rebase sobre a 1.4:** `node e2e/jornadas/1.6/tudo.mjs --serial emulator-5554` passou inteiro: roteiros 1.1 e 1.6 (5 de 5, incluindo o `1.11/em-breve` que o filtro "1.1" pega), lembretes (9 passos: alarmes nas horas certas com a data inicial e com a data mudada; "Faltam 3 dias: 62 itens para separar" chegando em modo avião com o app fechado; véspera chegando em modo avião com o app aberto nos Ajustes; o toque abre a lista nos dois casos) e capturas em claro 100, 130 e 200 % e escuro 100 %. Escuro 130 e 200 % rodaram em seguida, só essas duas condições (8 roteiros, todos passaram).

**Rodada 2 do QA (29/11/2026, campinguim-a, APK do commit da P28):** `tudo.mjs` passou nos roteiros 1.1 e 1.6 (5 de 5, com o passo 1b dos Ajustes sem viagem com data) e nos lembretes (9 passos). **R1 provada:** com a lista na tela e o app em primeiro plano (`topResumedActivity` do app, sem Home), o `dumpsys alarm` já tinha os dois alarmes da data inicial (30/11 19h e 02/12 18h) e, depois de mudar a data, os dois da data nova (02/12 19h e 04/12 18h). As capturas passaram em claro e escuro 100 % nessa execução. Na troca para a letra 130 % o emulador travou (o `qemu` deixou de responder e o `adb` ficou sem resposta). Ele foi religado, e as quatro condições que faltavam (claro e escuro em 130 e 200 %) rodaram em seguida, com 12 roteiros, todos passaram.

Capturas e registros: `docs/evidencias/1.6/` (`permissao/`, `lembretes/`, `telas/`; 74 capturas, incluindo os Ajustes sem viagem com data nas 6 condições, e os registros de alarmes, avisos, canal, alarme exato e permissões do APK).
