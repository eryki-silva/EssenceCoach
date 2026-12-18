# Revisão da jogada no Windows

1. Extraia o ZIP inteiro. Use Node.js 24.5 ou superior da série 24. Na primeira instalação, abra `INSTALAR-REPLAY.cmd` e aguarde a preparação do leitor.
2. Abra `INICIAR-WINDOWS.cmd`. Consulte o ID da partida, escolha seu herói e clique em **Buscar replay da Valve**. Se a Valve já tiver removido o replay, selecione o arquivo .dem correspondente e use **Processar arquivo**.
3. No fim do mapa, clique em **Revisar agora** para pausar no instante atual. Cada botão ↶ identifica uma possível morte e volta 15 segundos no mapa. O painel mantém os dados da jogada selecionada até a próxima revisão.
4. **Ouvir / parar** usa a síntese de voz do navegador quando disponível. A voz pode depender de serviços do sistema. As perguntas são digitadas.

## Perguntas opcionais

Instale [Ollama para Windows](https://ollama.com/download/windows), abra o aplicativo e execute `ollama pull qwen2.5:7b` no PowerShell. O download ocupa vários GB. Com o Ollama aberto, escreva uma pergunta curta, como “Em qual momento fiquei distante dos meus suportes?”. Cada pergunta é independente. O servidor envia apenas a pergunta e o resumo exibido para o modelo local na porta 11434. A busca da partida e o download do replay ainda precisam de internet.

## Como conferir a análise

O painel usa amostras de 15 e 5 segundos antes da referência e o instante escolhido. Em uma possível morte, usa a última janela antes da transição de vida (um segundo antes). Recargas e mana vêm de amostras com até dois segundos de idade. Os botões usam mudanças de estado em até dois segundos, que podem incluir reincarnações ou perder mortes em lacunas. Eventos atribuídos ao herói pelo nome interno podem incluir unidades com o mesmo nome.

O raio de 1.200 unidades é um filtro de proximidade. Reveja o trecho na perspectiva do jogador no Dota para conferir terreno, visão, cargas, controles e objetivos. O modelo pode errar mesmo citando um horário válido. O painel opera em replays processados, sem captura de tela ao vivo.

Teste com `node --test test/review.test.mjs`.
