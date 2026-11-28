# Medição no app: como cada feature registra

Criado na feature **1.11** (funções "em breve" e funil) em 27/11/2026. Cobre **DAT-01, DAT-04, DAT-05, NF-13, RET-09 e RET-10**. As regras do catálogo de eventos e a validação são da B6 (`docs/textos-e-eventos.md`, seções 3 e 4); este documento diz como usar a medição dentro do app.

## 1. Como registrar um evento

```tsx
import { useMedicao } from '../src/medicao/ProvedorDaMedicao';

const medicao = useMedicao();
void medicao.registrar('trip_created', { kind: 'tent_car', nights: 2, people: 4, has_dates: true, has_destination: false, from_previous: false });
```

- `useMedicao()` devolve a instância única do app: o registrador da B6 sobre a tabela local `evento_local` (B4). O provedor (`ProvedorDaMedicao`) está em `app/_layout.tsx`, dentro do `ProvedorDoBanco`.
- `registrar` **nunca lança erro** e não precisa de `await`: devolve `{ ok: true, id }`, `{ ok: false, motivo: 'invalido', erros }` ou `{ ok: false, motivo: 'armazenamento' }`. Medir nunca derruba o app nem atrasa uma tela.
- Evento registrado enquanto o banco ainda abre (uma fração de segundo) espera o banco e é guardado em seguida. Fora do provedor (teste de tela, galeria), `useMedicao()` devolve uma medição que não guarda nada.
- Cada evento guardado leva `id`, nome, hora (UTC), propriedades e o `install_id` do aparelho (identificador aleatório da instalação, sem relação com a pessoa). Sem conta, `profile_id` é nulo.
- **Só eventos do catálogo da B6**, com os nomes de `docs/textos-e-eventos.md`, seção 3. Evento ou propriedade fora do catálogo é recusado, e o motivo nunca repete o valor recusado.
- **Nenhum dado pessoal**: sem nome, e-mail, texto digitado, nome de camping ou valor exato. Dinheiro vira faixa (`medicao.faixaDe(centavos)`). Item escrito à mão leva `is_custom: true` no lugar de `catalog_key` (veja a seção 3).
- O registro acontece **depois** de a alteração ser gravada no aparelho, na mesma função que trata o toque ou o resultado, nunca dentro de uma transação do banco.

## 2. Quem registra o quê

| Evento | Quem registra | Quando |
| --- | --- | --- |
| `app_opened` | **1.11** (`abertura.ts`, chamada pelo provedor) | Uma vez a cada vez que o app começa. `origin`: `icon` (padrão), `notification` (a 1.6 entrega a origem), `invite_link` (só com a 2.4) |
| `install_attributed` | **1.11** (`abertura.ts`) | Uma vez, na primeira abertura. `channel` é sempre `unknown` na 0.1.0 (veja a seção 4) |
| `coming_soon_tapped` | **1.11** (`SecaoEmBreve`) | A cada toque numa função "em breve" |
| `trip_created` | 1.1 e 1.10 | Ao criar a viagem (a 1.1 registra por `useMedicao()` na tela de nova viagem, uma vez por viagem); `from_previous` verdadeiro quando vem de repetir a última ou de modelo |
| `trip_repeated` | 1.10 | Viagem criada a partir de outra |
| `list_generated` | 1.2 | Ao gerar e ao recalcular a lista |
| `item_state_changed` | 1.4 | A cada mudança de `pack_state` |
| `item_removed`, `item_added_manual` | 1.3 | Edição da lista |
| `need_buy_marked` | 1.4 | "Preciso comprar" |
| `departure_checked` | 1.5 | "Confirmar saída" |
| `missing_marked` | 1.7 | "Faltou" |
| `return_checklist_done` | 1.8 | Ao concluir o checklist da volta |
| `leftover_marked` | 1.9 | "Sobrou" |
| `notification_opened` | 1.6 | Toque num lembrete (junto com a origem da abertura) |

Os eventos das etapas 2 e 3 (grupo, convidado, gastos, camping, alertas) são das features delas.

**Abertura pelo lembrete (1.6).** O provedor lê a origem pela propriedade `origemDaAbertura`: `<ProvedorDaMedicao origemDaAbertura={…}>` recebe uma função que devolve `'icon'` ou `'notification'`. Sem a propriedade, vale `icon`.

## 3. Item escrito à mão (P20, decidido em 27/11/2026)

Item que a pessoa escreve não tem `catalog_key`. Os eventos `item_state_changed`, `item_removed`, `item_added_manual`, `need_buy_marked`, `missing_marked` e `leftover_marked` aceitam `is_custom: true` no lugar da chave, **nunca o nome digitado**. As duas propriedades juntas, `is_custom: false` e qualquer texto são recusados. `affiliate_clicked` segue só com `catalog_key`. A regra vale na SPEC (seção 12) e no catálogo (`packages/core/src/eventos/catalogo.ts`).

```tsx
void medicao.registrar('item_state_changed', item.catalogKey ? { catalog_key: item.catalogKey, to_state: 'in_car' } : { is_custom: true, to_state: 'in_car' });
```

## 4. Decisões de rotina desta feature (27/11/2026, para o responsável revisar na validação da 0.1.0)

| Ponto | Decisão |
| --- | --- |
| `install_attributed.channel` | `unknown` na 0.1.0 (P20). O app não pede o "install referrer" (permissão fora da lista fechada do manifesto) e não há link de convite até a 2.4; `DAT-04` ("quantos usuários vieram de cada canal") só funciona de fato a partir da 2.4 |
| Fila de eventos no aparelho | **Sem teto**, o da B6 (pendência 6 de `docs/textos-e-eventos.md`; P20). Na 0.1.0 não existe envio, então a fila só cresce; cada evento tem poucas dezenas de bytes. O teto e o descarte ficam para a 2.2, junto com o envio em lote (`listarPendentes` e `marcarEnviados`) |
| Consentimento | Nenhuma tela de consentimento na 0.1.0 (P20): a medição é só no aparelho, e nada sai dele (DAT-02 e PRV-04 falam de dados que saem do aparelho). Um teste confere que nenhum arquivo da medição nem da seção "em breve" fala com a rede. Quando o envio existir (2.2), a tela de consentimento entra antes dele, com texto legal em rascunho marcado (V6) |
| Onde fica a seção "em breve" | Na parte de baixo do Início (P1), como componente `SecaoEmBreve` (`apps/mobile/src/emBreve/`) que `app/inicio.tsx` inclui. Não há rota nem tela própria; a jornada chega a ela pelo Início |
| Contagem dos toques | Cada toque conta (não só o primeiro): o interesse é a frequência (PRD, seção 18) |
| `app_opened` | Uma vez por vez que o app começa, não a cada volta do segundo plano: o funil pergunta se a pessoa abriu, não quantas vezes trouxe o app para a frente |

## 5. Conferir no aparelho (só no ambiente local)

O link `campinguim://?verificar-medicao=1` mostra, sobre a tela, quantos eventos de cada nome estão guardados (só nomes e números, nenhuma propriedade), como `coming_soon_tapped=3`. Como o `verificar-banco` da B4, só existe quando a configuração é do ambiente `local`; num app de loja o link não faz nada. A jornada `e2e/jornadas/1.11/em-breve.yaml` usa este link e confere `app_opened=2`, `install_attributed=1`, `trip_created=1` e `coming_soon_tapped=3`.

## 6. Testes

| Onde | O que |
| --- | --- |
| `apps/mobile/src/medicao/medicaoDoApp.test.ts` (projeto `core` do Vitest) | O evento válido aparece em `evento_local` com `id`, nome, hora e `install_id`; evento inválido não chega ao armazenamento e não derruba o app; `app_opened` a cada abertura com a origem; `install_attributed` só na primeira, com `unknown` e sem `invite_token_hash`; `coming_soon_tapped` para as duas funções; funil completo (RET-10) com `ehUsuarioAtivo`; fila sem internet e sem teto; nenhum arquivo fala com a rede; privacidade (nenhum texto livre, nome, e-mail ou valor exato; item escrito à mão por `is_custom`) |
| `packages/core/src/eventos/eventos.test.ts` | `is_custom` nos eventos de item (P20) e a comparação do catálogo com a tabela da SPEC |
| `apps/mobile/src/viagens/gravar.test.ts` | `trip_created` pela medição do app, uma vez por viagem criada; a tela de nova viagem usa `useMedicao()` e o provisório saiu (P24) |
| `e2e/jornadas/1.11/em-breve.yaml` (Maestro) | Criar uma viagem, a seção "em breve" no Início, os três toques e a contagem de eventos no aparelho |
