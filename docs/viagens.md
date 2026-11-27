# Viagens: criar, abrir e ler

Feature **1.1** (criar viagem, com e sem data), 27/11/2026. Cobre **E1-01**, **E1-13** e **RET-02**; respeita **RET-03** (nenhum pedido de permissão), **E1-14** na parte "guardar no aparelho, sem conta" e **NF-05** (o app abre direto na viagem em andamento). É a primeira feature com tela de produto: define o padrão de tela, navegação e gravação que as seguintes copiam.

Referências: `docs/SPEC.md` §3, §5, §7, §9, §12 e §13 (J1); protótipo Rumo, telas 1 e 2; `docs/componentes.md`; `docs/dados-locais.md`; decisões do piloto R1, R2, P1 a P6 (27/11/2026).

## 1. Telas e navegação

| Rota | Arquivo | O que mostra | Mascote |
| --- | --- | --- | --- |
| `/` | `app/index.tsx` | Nada (só o fundo): decide para onde o app abre e sai do caminho | nenhum |
| `/abertura` | `app/abertura.tsx` | Protótipo tela 1: mascote `principal` de 176 sobre as curvas de nível, "CAMPINGUIM", a frase, a prévia das cinco paradas (some em 130 % e 200 %), "Sem cadastro..." e "Começar" | `principal` |
| `/inicio` | `app/inicio.tsx` | Sem protótipo (P3): "Em andamento" (a viagem em andamento mais nova, em destaque), "Outras viagens" e "Nova viagem" no rodapé | nenhum |
| `/viagem/nova` | `app/viagem/nova.tsx` | Protótipo tela 2: o formulário da viagem e "Gerar lista" | o da rota |
| `/viagem/[id]` | `app/viagem/[id]/index.tsx` | A viagem gravada: nome, "2 noites · destino" e as respostas. A lista entra aqui com a 1.2 | o da rota |

Para onde o app abre (decisão P1; `src/viagens/navegacao.ts`, `destinoDaRaiz`):

| Situação | Abre em |
| --- | --- |
| Primeira vez, nenhuma viagem | Abertura (a marca `abertura_vista` vai para `estado_local` ao tocar em "Começar"; nunca sincroniza) |
| Abertura já vista, nenhuma viagem | Nova viagem |
| Exatamente uma viagem em andamento (estado diferente de `closed`) | Direto nela, com o Início por baixo: "Voltar" leva ao Início |
| Duas ou mais em andamento, ou só encerradas | Início |

"Voltar" da viagem: volta para a tela anterior; quando não há (a viagem veio da primeira nova viagem), vai ao Início. A nova viagem só tem "Voltar" quando veio do Início.

Não há pedido de conta nem de permissão em nenhuma dessas telas (E1-01, RET-03). O botão "Legenda" não aparece na etapa 1 (P2).

## 2. Formulário da viagem (reutilizável)

`src/viagens/FormularioDaViagem.tsx` recebe `valoresIniciais`, `titulo`, `subtitulo`, `acao` (texto do botão do rodapé), `aoEnviar(respostas)` e `aoVoltar`. A 1.1 o usa com `RESPOSTAS_PADRAO`; a 1.2 ("editar respostas") e a 1.10 (nova viagem a partir de outra) passam as respostas de uma viagem gravada com `respostasDaViagem(viagem, familia, pessoas)`.

| Campo | Obrigatório | Padrão (R1) | Grava em |
| --- | --- | --- | --- |
| Tipo (barraca com carro, trilha com mochila, motorhome) | sim | nenhum | `trip.kind` |
| Noites | sim, de 1 a 365 | 0 (sem resposta) | `trip.nights` |
| Data de ida | não | em branco | `trip.start_date`; `trip.end_date` = ida + noites (P5) |
| Adultos, adolescentes (12 a 17), crianças (5 a 11), menores de 5 | pelo menos uma pessoa | 2, 0, 0, 0 | uma linha de `trip_person` por pessoa (`adult`, `teen`, `child`, `toddler`), sem nome (PRV-01) |
| Pets | não | 0 | `trip_family.pets` |
| Clima | não | ameno | `trip.climate` (`cold`, `mild`, `hot`) |
| Chance de chuva | não | não | `trip.rain` |
| Destino | não | em branco | `trip.destination_name`, texto livre (P4); vazio vira nulo |

Regras do formulário (`src/viagens/formulario.ts`, puras e testadas):

- **Data** digitada como `18/12/2026` (também aceita `18-12-2026`, `18.12.2026`, `1/2/2027` e `18122026`). Dia que não existe é erro. Data no passado é aceita sem aviso (P5). Embaixo do campo, a volta calculada ("Volta em dom., 20 de dez.").
- **Nome automático** (R2): "Cunha, dez/2026"; sem data, "Cunha"; sem destino nem data, "Viagem sem data"; **com data e sem destino, "Viagem, dez/2026"** (caso que a decisão R2 não exemplifica: escolha do ajudante, seguindo o mesmo formato; a 1.2 permite editar o nome). Sem campo de nome no formulário.
- **Família**: "Minha família" (R2), organizadora (`is_organizer` 1).
- **Erros**: cada erro aparece junto do campo, com ícone e frase em `atencao` (nunca só cor, D-5), e uma frase anunciada no rodapé ("Confira os campos marcados acima."). Mudar o campo tira o erro dele.
- **Falha ao gravar**: mensagem de erro com "Tentar de novo" (`MensagemErro`, D-5). Nada fica pela metade: a camada da B4 grava viagem, família e pessoas numa transação.

## 3. Gravação, estado e ponto de entrada da 1.6

`gravarNovaViagem(ctx, respostas, { medicao, aoCriarViagemComData })` (`src/viagens/gravar.ts`):

1. confere as respostas (`validar`); resposta inválida volta com os erros e nada é gravado;
2. chama `criarViagem` da B4: `trip` com `status` `planning` (P6), `owner_profile_id` e `updated_by` nulos (sem conta, E1-14), `is_group` falso, `source_trip_id` nulo; `trip_family`; `trip_person`;
3. registra `trip_created` (`kind`, `nights`, `people`, `has_dates`, `has_destination`, `from_previous` falso); a medição nunca impede a gravação;
4. **só se a viagem tem data**, chama `aoCriarViagemComData(tripId)` (`src/viagens/aoCriarViagemComData.ts`), vazia na 1.1: a 1.6 a preenche com a tela que explica o motivo e o pedido de permissão (RET-03).

**Medição.** Até a 1.11 integrar o provedor (`useMedicao()`, P20), a tela usa `medicaoNoBanco(ctx)` (`src/viagens/medicao.ts`): o `criarMedicao` da B6 sobre o `criarArmazenamentoNoBanco` da B4, o mesmo par que o provedor vai usar. No rebase com a 1.11, a tela troca para `useMedicao()` e o arquivo sai.

## 4. Leitura para as telas

`src/viagens/ganchos.ts`: `useViagens()` (todas, da mais nova para a mais antiga) e `useViagem(id)` (viagem, família organizadora e pessoas; `dados` nulo se a viagem não existe). Os dois leem quando o banco fica pronto e de novo sempre que a tela volta ao primeiro plano, e devolvem `recarregar` para a ação "Tentar de novo". Textos derivados da viagem ("2 noites", "18/12/2026 a 20/12/2026", "Sem data", "2 noites · Cunha"): `src/viagens/descricao.ts`.

## 5. Travas das telas (pendência T9)

`src/viagens/telas.test.ts`, valendo para todas as telas de `app/` (menos a galeria, ferramenta de desenvolvimento):

- **No máximo um mascote por tela.** A trava lê o código de cada tela e soma `<Mascote>`, a `<Rota>` com parada atual e mascote (o padrão dela), o `<CabecalhoEtapa mascote=...>` e os mascotes dos componentes de tela que ela usa (`src/viagens/*.tsx`). A linha da viagem (lista do Início) não tem mascote. Mascote em ramos que se excluem conta duas vezes (a trava é mais rígida que a tela). Quando outra feature criar componentes de tela fora de `src/viagens`, ela acrescenta a pasta em `PASTAS_DE_COMPONENTES`.
- **Barra de status no tema**: todo `<StatusBar>` do app usa `style={escuro ? 'light' : 'dark'}` (a raiz, que antes ficava fixa em `dark`, e a `Tela`).

A tela provisória da B1 saiu (com as chaves `telaProvisoria.*`); a fumaça do Maestro passou a conferir a abertura (`e2e/jornadas/fumaca/abre-o-app.yaml`, e `fumaca-banco/banco-cifrado.yaml` espera a abertura). O raio 16 e o tema só claro da tela provisória (T9) saíram com ela. `src/cores.ts` continua, porque `src/dados/ProvedorDoBanco.tsx` (área da B4) ainda o importa.

## 6. Textos

Escritos por esta feature (V5), em `apps/mobile/src/textos/pt-BR.json`: `estadosGerais.vazio` e `estadosGerais.erro` (antes `[PENDENTE]`, tirados da lista de `docs/textos-e-eventos.md` §8) e as chaves novas `acoes.novaViagem`, `acoes.tentarDeNovo`, `acoes.verViagens`, `campos.dataDeIda`, `criarViagem.dataDica|volta|destinoDica|erroTipo|erroNoites|erroPessoas|erroData|confira|obrigatorio`, o grupo `viagem` (nomes automáticos, "Minha família", noites, respostas) e o grupo `inicio`.

## 7. Testes e jornadas

| Onde | O que |
| --- | --- |
| `src/viagens/formulario.test.ts` | Padrões R1; obrigatórios; noites de 1 a 365; datas (formatos, calendário, volta, `noitesEntre` do core, passado aceito); nome automático; conversão da viagem de referência (4 pessoas: 2 `adult`, 2 `child`, pets 1, `cold`, sem chuva); caminho de volta das respostas; `trip_created` válido no catálogo da B6 e sem o destino; textos; para onde o app abre; ordem do Início |
| `src/viagens/gravar.test.ts` | Contra o SQLite do Node: 1 `trip`, 1 `trip_family` organizadora, 4 `trip_person`, nenhum `trip_member`, dono nulo; com e sem data; com e sem destino; a 1.6 chamada só com data; resposta inválida não grava; `trip_created` na fila do aparelho; medição que falha não impede |
| `src/viagens/telas.test.ts` | Travas T9 (seção 5), com prova de que a trava falha quando deve |
| `e2e/jornadas/1.1/criar-viagem.yaml` | Abertura sem pedido de conta nem de permissão; erros; viagem de referência sem data e sem destino; reabrir direto na viagem; Início |
| `e2e/jornadas/1.1/criar-viagem-com-data.yaml` | Com data e destino ("Cunha, dez/2026", 18/12/2026 a 20/12/2026); com data e sem destino ("Viagem, jan/2027"); duas em andamento abrem no Início |

Capturas das jornadas, nos temas claro e escuro, letra 100, 130 e 200 % e tela pequena: `docs/evidencias/1.1/`.

## 8. Para as próximas features

- **1.2**: a lista entra em `app/viagem/[id]/index.tsx` (a 1.1 deixa a rota, o cabeçalho e as respostas); "editar respostas" usa o `FormularioDaViagem` com `respostasDaViagem(...)`; ao gerar a lista, a viagem passa a `packing` (P6).
- **1.6**: preenche `aoCriarViagemComData(tripId)`.
- **1.10**: "repetir a última" e modelos entram no Início; `propriedadesDoEvento(viagem, true)` marca `from_previous`.
- **1.11**: troca `medicaoNoBanco(ctx)` por `useMedicao()`; a seção "em breve" entra no Início, na parte de baixo.
