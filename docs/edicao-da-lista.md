# Editar a lista e recalcular

Feature **1.3** (editar a lista e recalcular), 28/11/2026. Cobre **E1-04** (adicionar, remover, renomear, alterar a quantidade e escrever uma nota por item; item removido não volta ao recalcular; item adicionado à mão nunca é apagado por recálculo). Tudo grava primeiro no aparelho e funciona sem internet (SPEC, seção 4).

Referências: `docs/SPEC.md` §3 (`trip_item`), §4 (regras de conflito), §5 ("Recálculo"), §7 (Item, Adicionar item), §9 (L5 a L8), §12 (`item_removed`, `item_added_manual`); protótipo Rumo, tela 5; `docs/componentes.md`; `docs/lista.md` (a lista da 1.2); `docs/medicao-no-app.md`; decisões do piloto P3, P7, P11, P12, P20 e P22 (27 e 28/11/2026).

## 1. Requisitos

| ID | Critério de aceite (PRD) | Onde |
| --- | --- | --- |
| E1-04 | Editar a lista: adicionar, remover, renomear, alterar quantidade e escrever uma nota por item. Item removido não volta ao recalcular. Item adicionado à mão nunca é apagado por recálculo. | `src/lista/edicao/operacoes.ts` (gravar), telas Item e Adicionar item, seção "Removidos"; a regra do recálculo é a do core (`recalcularLista`, B3) |

## 2. Telas

| Rota | Arquivo | O que mostra | Mascote |
| --- | --- | --- | --- |
| `/viagem/[id]/item/[itemId]` | `app/viagem/[id]/item/[itemId].tsx` | Protótipo tela 5: o nome (campo para renomear) e a categoria; quantidade com "menos" e "mais" (44 dp); "Medida" (só quando há unidade ou detalhe); "Motivo" (P11); o bloco de estado ("separei", "está no carro") e "preciso comprar" (da 1.4, `BlocoDoEstado`; some quando o item está removido); nota (texto longo, opcional); "Remover da lista", que vira "Desfazer" com a mensagem "Removido da lista." | o da rota |
| `/viagem/[id]/adicionar` | `app/viagem/[id]/adicionar.tsx` | Sem protótipo (P3), composta com os componentes da B2: campo de busca; "Criar o item “…”" (texto livre) logo abaixo; as 11 categorias quando é texto livre; quantidade; "Sugestões do catálogo" (os itens do catálogo que não estão na lista); rodapé "Adicionar à lista" | o da rota |
| `/viagem/[id]` (a lista, da 1.2) | `app/viagem/[id]/index.tsx` | Só o que a 1.3 acrescenta: tocar no nome do item abre a tela Item; "Adicionar item" e "Editar respostas" na barra do alto, abaixo do progresso e dos filtros (`AcoesDaLista`, decisão P33: o rodapé é da ação principal da etapa, "Vou sair" na 1.5 e "Checklist da volta" na 1.8, e fica sem ação na 1.3; os botões são compactos, de 44 dp: uma linha e cada rótulo numa linha a 100 %; a partir de 115 % de letra empilham, cada um numa linha); a mensagem "Item adicionado." (uma vez, ao voltar); a seção "Removidos da lista" no fim, com "Restaurar" | o da rota |

**Gravar.** Quantidade grava a cada toque (uma gravação por vez, na ordem dos toques). Nome e nota gravam 500 ms depois de a pessoa parar de digitar e de novo ao sair da tela (Voltar, ou o voltar do Android): nada se perde com o texto ainda no campo. Nome vazio ou longo demais não grava; a mensagem aparece no campo e o que estava gravado fica.

**Remover e restaurar.** Na tela Item, "Remover da lista" grava na hora e mostra "Removido da lista." com "Desfazer". Na lista, o item some; no fim dela, a seção "Removidos da lista" mostra cada um com "Restaurar", que o traz de volta para a categoria dele e diz "Item restaurado.".

**Adicionar.** Dois caminhos na mesma tela:

- **Do catálogo.** A busca ignora acento, caixa e espaço sobrando e exige todas as palavras do termo no nome. Tocar numa sugestão a escolhe (faixa e a palavra "escolhido"); a quantidade começa em 1. O item leva nome, categoria e unidade do catálogo e **guarda a `catalog_key`** (P12). Os itens que já estão na lista, **inclusive os removidos**, não são sugeridos (o removido volta pela seção "Removidos").
- **Escrito à mão.** O nome é o que está no campo; a pessoa **escolhe a categoria entre as 11** (P12), sem categoria o botão recusa com "Escolha uma categoria."; a quantidade começa em 1. Sem `catalog_key`.

Dois itens com o mesmo nome ficam os dois: o app nunca junta sozinho (SPEC, seção 4).

## 3. Regras e decisões

| Ponto | Regra |
| --- | --- |
| Quantidade editada à mão | Grava `qty` e `qty_edited = 1`; o recálculo não a muda mais (L7). Repetir o mesmo valor não marca o item como editado |
| Detalhe da quantidade | Some quando a quantidade é editada à mão ("36 L em 8 galões de 5 L" vira "4 galões de 5 L"), P12; a tela da lista (1.2) já faz isso |
| Item removido | `removed = 1`; fica guardado; nunca volta por recálculo (L5) e pode ser restaurado. Se a resposta tira e devolve a regra, ele continua removido |
| Item adicionado | Origem `manual`, `item_ref` = o próprio `id`; nunca é apagado nem alterado por recálculo (L6) |
| Item do catálogo adicionado | Guarda a `catalog_key`; o item de escopo grupo fica do grupo (`family_id` nulo), os outros na família da viagem. Assim a referência bate com a do item gerado, e o recálculo reconhece a chave ocupada: o gerado igual **não entra em duplicado** (`adicionarItemManual` do core, estendido com `catalogKey` e testado; a única mudança no core) |
| Nome e nota de item gerado | Ficam depois do recálculo (o core mantém o `existente`; D7 do cartão: a nota é mantida) |
| Item-tarefa (`qty` nula) | Pode ser renomeado, anotado e removido; não tem contador de quantidade |
| Motivo de estar na lista (P11) | Texto curto derivado da regra "Entra quando" do catálogo, com as respostas da viagem (`src/lista/edicao/motivo.ts`): "Faz parte da lista básica." (regra `sempre`); senão "Porque vai chover.", "Porque o clima é frio.", "Porque há crianças na viagem.", "Porque a viagem tem 3 noites.", "Porque o clima é de calor e vai chover." (só as condições que de fato valem). Item escrito à mão: "Você adicionou este item." Os textos de cada condição estão em `item.motivos`; um teste confere que **toda condição do catálogo tem texto** e que todo item gerado tem frase, então uma regra nova no catálogo sem texto faz a suíte falhar |
| Quantidade | Número inteiro de 1 a 999 (negativa, fracionária ou zero é recusada com "A quantidade é um número inteiro, de 1 a 999."). Para tirar um item, "Remover da lista" |
| Nome e nota | Nome de 1 a 120 letras; nota de 0 a 500 (em branco apaga a nota) |

## 4. Medição

| Evento | Quando | Propriedades |
| --- | --- | --- |
| `item_removed` | Ao remover (uma vez; remover o que já está removido não conta) | `catalog_key` (item do catálogo, gerado ou escolhido na busca) **ou** `is_custom: true` (escrito à mão); nunca o nome |
| `item_added_manual` | Ao adicionar | `catalog_key` (da busca) **ou** `is_custom: true` (texto livre); nunca o nome |

Renomear, mudar a quantidade, anotar e restaurar **não registram evento**: o catálogo da B6 não os tem. Adicionar e remover não são recálculo e não registram `list_generated`.

## 5. Arquivos

| Arquivo | O que faz |
| --- | --- |
| `src/lista/edicao/validacao.ts` | Confere nome, quantidade e nota; mensagens em português do arquivo de textos |
| `src/lista/edicao/operacoes.ts` | `renomearItem`, `mudarQuantidade`, `mudarNota`, `removerDaLista`, `restaurarNaLista` e `adicionarNaLista` (reutilizável pela 1.7, "faltou" em item que não está na lista, e pela 1.9) |
| `src/lista/edicao/sugestoes.ts` | Busca no catálogo e sugestões (sem acento, sem caixa; só o que não está na lista) |
| `src/lista/edicao/motivo.ts` | O motivo de estar na lista |
| `src/lista/edicao/ganchos.ts` | Ler o item, gravar texto pouco depois de digitar e na saída, o aviso de uma vez da lista |
| `src/lista/edicao/SecaoRemovidos.tsx` | A seção "Removidos da lista" com "Restaurar" |
| `src/lista/ganchos.ts` e `src/lista/leitura.ts` (da 1.2 e da 1.6) | Só: `removidos` nos dados da lista (`leitura.ts`) e `reler` |
| `src/lista/AcoesDaLista.tsx` | Os dois botões secundários da barra do alto da lista (ver a tela da lista acima) |
| `packages/core/src/lista.ts` | Só: `NovoItemManual.catalogKey` (P12) |

## 6. Para a 1.4 e as próximas features

- A tela Item é uma só, das duas features (1.4 criou o bloco de estado; a 1.3 a estendeu): `BlocoDoEstado` fica entre o motivo e a nota, como no protótipo, e lê o estado do aparelho com o gancho da 1.4 (`useItemDaViagem`), sem mexer em nome, quantidade nem nota.
- `adicionarNaLista` aceita o item do catálogo ou o escrito à mão, com a quantidade; a 1.7 ("faltou" em item que não está na lista) o chama e marca `missing` em seguida. A 1.9 usa `catalogKey` para o aprendizado.
- `restaurarNaLista` serve também ao "faltou" de um item removido (a regra é do core).
- Lembretes (1.6): adicionar, remover e restaurar chamam `reavaliarLembretes` depois de gravar (opção `depois` das operações, ligada nas três telas por `useReavaliarLembretes`), porque mudam quantos itens faltam separar no aviso de 3 dias (RET-04). Só chama quando algo mudou; a falha dos lembretes nunca desfaz a gravação. Renomear, quantidade e nota não mudam essa contagem.

## 7. Testes e jornadas

| Onde | O que |
| --- | --- |
| `packages/core/src/lista.test.ts` | `adicionarItemManual` com `catalogKey` (guarda a chave; sem chave segue nula; o recálculo não duplica; chave vazia é recusada) |
| `src/lista/edicao/edicao.test.ts` | Contra o SQLite do Node: nome, quantidade e nota (validação e gravação, `qty_edited`, nota apagada); remover e restaurar (item some da lista visível e volta); eventos com `catalog_key` ou `is_custom` e nunca o nome; L5 completo (remover a grelha, mudar noites para 3: grelha removida, gás 3, sacos de lixo 8, mudas 4 por pessoa), L6, L7, L8 com removido e manual juntos; nome e nota do item gerado ficam; sugestões só de chaves fora da lista (nem removidas); busca sem acento e sem caixa; adicionar do catálogo (grupo e família), texto livre, recusas em português, dois manuais com o mesmo nome |
| `src/lista/edicao/lembretes.test.ts` | Adicionar, remover e restaurar reavaliam o aviso de 3 dias (só quando algo mudou; sem o gancho o aviso fica velho; falha do gancho não desfaz) e as três telas passam o gancho |
| `src/lista/edicao/motivo.test.ts` | O motivo por regra, só as razões que valem, item manual, cobertura de todo o catálogo |
| `e2e/jornadas/1.3/editar-lista.yaml` (Maestro) | Abrir `Lanterna`, quantidade 4 e nota; remover `Grelha portátil e pegador`; adicionar "rede de descanso" por texto livre (Lazer e documentos); adicionar `Lona ou gazebo de sombra` pela busca; editar noites e conferir que a remoção, o manual e a quantidade editada ficam e o gás vai a 3; restaurar a grelha; fechar e abrir |
| `e2e/jornadas/1.3/editar-lista-sem-internet.yaml` | O mesmo roteiro com o modo avião ligado |

Capturas das jornadas, nos temas claro e escuro e na letra 100, 130 e 200 %: `docs/evidencias/1.3/`.

## 8. Decisões de rotina desta feature (para o responsável revisar na validação da 0.1.0)

| Ponto | Decisão |
| --- | --- |
| Quantidade mínima | 1 (o protótipo deixa chegar a 0). Quem quer tirar o item usa "Remover da lista", que se desfaz |
| Quantidade ao adicionar | Começa em 1 e a pessoa ajusta na própria tela. O catálogo não tem quantidade padrão fora da regra "por viagem", e a 1.3 não a inventa |
| Onde fica "Adicionar item" | Na barra do alto da lista, abaixo do progresso e dos filtros, ao lado de "Editar respostas" (o rodapé fica para a ação principal da etapa, P33; os roteiros rolam até o botão) |
| Item escolhido no catálogo que a regra ainda não gera | Entra como manual com a chave: se a resposta mudar e a regra o gerar, o manual ocupa o lugar e não há duplicado |
| Frase do motivo | "Porque {razões}." com as razões do catálogo (P11); sem a quantidade ("2 noites, 4 pessoas") |
| Item de ajuste do camping | Sem motivo na etapa 1 (o ajuste é da etapa 3) |
