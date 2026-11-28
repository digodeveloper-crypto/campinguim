# Evidências da 1.1-FIX: letra mudada com o app aberto

Emulador `campinguim-a` (emulator-5554), tela padrão 1080 × 2340, tema claro. Capturas do Maestro, só do app. Viagem de referência da SPEC §9 (barraca com carro, 2 noites, 2 adultos, 2 crianças, 1 pet, frio, sem data), com a lista na tela.

| Arquivo | APK | Condição | O que mostra |
| --- | --- | --- | --- |
| `antes-letra-100-lista.png` | antes da correção (base da 1.1) | letra 100 % | a lista na tela, antes de mudar a letra |
| `antes-letra-130-raiz-erro.png` | antes da correção | letra 1.0 → 1.3 com o app aberto | o Android recria a tela e a raiz cai em "Algo não deu certo", sem botão (registro: "erro na abertura: The imperative router is unavailable before the first render has finished") |
| `depois-01-lista-letra-100.png` | com a correção | letra 100 % | a lista |
| `depois-02-lista-letra-130.png` | com a correção | letra 1.0 → 1.3 com o app aberto | a lista continua, com a letra nova ("Sem data": 76 px, igual ao app aberto já em 130 %) |
| `depois-02-lista-letra-200.png` | com a correção | letra 1.3 → 2.0 com o app aberto | a lista continua, na forma de 200 % (rota só com números; "Sem data": 101 px, igual ao app aberto já em 200 %) |
| `depois-03-lista-densidade-320.png` | com a correção | `wm density 320` com o app aberto | a lista continua, redesenhada na densidade nova |
| `depois-04-lista-tela-recriada.png` | com a correção | "não manter atividades": sair e voltar recria a tela com o JavaScript vivo | a raiz monta de novo e abre direto na viagem (P1), sem cair no erro |

Como repetir: `node e2e/jornadas/1.1/letra-com-app-aberto.mjs` (emulador ligado e app instalado). O executor devolve letra, densidade e a opção de atividades ao padrão no fim.
