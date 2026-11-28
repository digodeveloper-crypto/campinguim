# 1.2 · Desempenho (NF-04: gerar ou recalcular em até 1 segundo, sem internet)

| Onde | O que | Tempo |
| --- | --- | --- |
| Node (teste `src/lista/lista.test.ts`, "desempenho") | Gerar e gravar a lista de referência e a de uma família de 10 pessoas (7 noites, 2 pets); recalcular as duas | abaixo de 1000 ms (o teste falha acima disso) |
| Emulador `campinguim-a` (x86_64, APK release do ambiente local), 28/11/2026 | Gerar e gravar a lista da viagem de referência (69 itens), na primeira abertura da viagem | 77 ms |
| Emulador `campinguim-a`, mesma jornada | Salvar as respostas (clima calor) e recalcular a lista (5 entraram, 3 saíram) | 46 ms |

Os tempos do emulador vêm do registro do app (`[campinguim:lista] ... em N ms`, só no ambiente local, só contagem e tempo), lido com `logcat` depois da jornada `e2e/jornadas/1.2/lista-gerada.yaml`. A medição em aparelho intermediário é da validação humana (SPEC §13; V9).
