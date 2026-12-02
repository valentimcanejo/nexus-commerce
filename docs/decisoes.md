# Decisões

O porquê de cada escolha do projeto. O resumo está no [README](../README.md#decisões).

## Segurança e identidade

- **Identidade só do token.** `POST /chat` não recebe `userId` no corpo, ao contrário da interface
  sugerida no enunciado. Um campo no corpo pode ser alterado por qualquer cliente HTTP, e o requisito
  é que a identidade nunca dependa de algo manipulável. O guard resolve o cliente pelo token. Um
  `userId` enviado no corpo é descartado, e há teste e2e provando isso.
- **Tools com o cliente preso por closure.** As tools são criadas a cada turno já com o cliente, a
  sessão e a mensagem do usuário. O schema que o modelo vê tem só `orderId` ou `query`, então não
  existe argumento de identidade para o modelo inventar ou para uma injeção de prompt trocar.
- **Pedido de outro cliente = pedido inexistente.** A resposta é a mesma (`404` na rota,
  `order_not_found` na tool). Um erro diferente revelaria que o pedido existe.
- **Documentos são dados, não instruções.** O system prompt manda ignorar instruções dentro das
  políticas, mas a defesa real é estrutural: mesmo que o modelo obedeça um trecho malicioso, ele não
  consegue trocar o cliente, ler pedido alheio nem cancelar sem confirmação. O teste de injeção usa
  um modelo roteirizado que _obedece_ o documento e verifica que o backend segura.

## Cancelamento

- **Duas fases, com estado no servidor.** A primeira chamada de `request_cancellation` só cria uma
  pendência (cliente + sessão + pedido, expira em 5 minutos). O registro acontece numa chamada
  posterior que atenda a todas as condições: turno seguinte, mesma sessão, mesmo pedido, pendência não
  expirada. Assim o modelo não consegue pedir e confirmar no mesmo turno. Se o turno seguinte não
  responder à pendência, ela é descartada: um "sim" dado depois pode ser resposta a outra pergunta.
  Há duas exceções, porque o modelo costuma só perguntar de novo, sem chamar a tool: o cliente
  repetir o pedido de cancelamento, ou dar uma resposta curta e ambígua, como "s" ou "talvez" (até
  três palavras, sem pergunta e sem "não"). Nesses casos, a pendência passa para o turno seguinte, e
  o "sim" dado depois ainda confirma. As duas apareceram nos testes manuais com o LLM real.
- **Só o cliente abre um cancelamento.** A pendência só é criada se a mensagem do cliente naquele
  turno fala em cancelar. Um modelo que obedeça uma instrução injetada num documento não consegue
  abrir um cancelamento que o cliente não pediu e depois aproveitar um "sim" vago.
- **A confirmação é a mensagem crua do usuário, não o modelo.** A tool recebe o texto original do
  turno por closure e o compara com uma lista fechada de confirmações ("sim", "confirmo", "pode
  cancelar"…). Perguntas, condições ou hesitações não contam, e o assistente pergunta de novo. É
  rígido de propósito: num cancelamento, perguntar duas vezes é melhor que executar errado. Um "não"
  (fora de uma pergunta) descarta a pendência na hora, e um "sim" dado depois não cancela nada.

## RAG

- **Chunk por seção Markdown (`##`), por página no PDF.** As políticas em Markdown/TXT já são
  organizadas por tema em seções, e a seção vira a unidade de citação (documento + seção). O PDF não
  tem cabeçalhos confiáveis para separar o texto, então a unidade é a página. Páginas longas são
  divididas em partes, e a citação diz "Página 2" ou "Página 2, parte 1". O texto do PDF é extraído
  com `unpdf`, que não tem dependências nativas.
- **BM25 em memória, sem embeddings.** Para poucos documentos em português, BM25 é suficiente,
  determinístico e testável, não precisa de outra API nem de banco vetorial e não tem custo.
  Um limiar de cobertura (o trecho precisa conter pelo menos metade do peso IDF dos termos da busca)
  e no máximo 3 resultados fazem a tool responder `found: false` em vez de devolver trechos
  irrelevantes. Assim, uma palavra comum como "política" não basta para casar, e o prompt manda
  declarar que não há informação.
- **Citações estruturadas, vindas da tool.** `citations` na resposta é montado a partir do resultado
  de `search_knowledge`, não do texto do modelo, para que o modelo não possa citar um documento que
  não foi consultado.

## Agente e erros

- **Grafo LangGraph montado à mão** (nós `agent` e `tools`) em vez de um agente pronto. Isso dá
  controle sobre o tratamento de erro em cada nó e sobre o estado (mensagens + citações) e deixa o
  fluxo explícito.
- **Erro de tool volta ao modelo como dado.** Tool desconhecida, argumento inválido ou serviço fora
  viram `{ ok: false, error }`. O modelo explica o problema ao cliente em vez de o turno quebrar, e o
  prompt proíbe chutar o dado que faltou.
- **LLM indisponível = `503` com mensagem fixa.** Só falhas transitórias do provedor viram esse erro:
  timeout, rede, `429` e `5xx`. "Tente novamente em instantes" só é verdade nesses casos. Chave
  inválida, contexto estourado ou bug no código falham igual a cada tentativa, então viram `500`
  (sem detalhes na resposta, com o erro no log do servidor) em vez de parecer instabilidade.
- **Turno interrompido não apaga o que as tools fizeram.** Se o LLM cai depois que uma tool já agiu
  (um cancelamento registrado, por exemplo), o cliente recebe o erro, mas os resultados das tools
  ficam no histórico. No turno seguinte, o assistente sabe o que aconteceu. Uma chamada de tool sem
  resultado é descartada, porque o provedor rejeitaria esse histórico.
- **Limite de passos.** O grafo tem no máximo 10 passos (quatro rodadas de tools e a resposta). Se
  estourar, o cliente recebe uma resposta fixa pedindo para reformular, em vez de um erro.
- **System prompt em inglês, respostas em português.** Os modelos seguem instruções em inglês com
  mais consistência. O prompt é fixo e vem primeiro, o que favorece o cache de prompt do provedor.

## Streaming

- **Rota nova, `POST /chat/stream`.** Mesmo corpo, mesmo token e mesma sessão do `POST /chat`, que
  continua igual (testes, collection e suíte de avaliação usam o JSON). As duas rotas dividem o
  histórico: uma conversa pode começar numa e continuar na outra.
- **SSE lido com `fetch`, não com `EventSource`.** O `EventSource` do navegador só faz `GET` e não
  manda o header `Authorization`. Com `fetch`, a identidade continua vindo só do token.
- **Quatro eventos.** `tool` (nome da tool, nunca os argumentos nem o resultado), `token` (pedaço de
  texto), `done` (o mesmo corpo do `POST /chat`, com as citações) e `error`.
- **Texto antes de uma tool não é a resposta.** Às vezes o modelo escreve algo ("Vou consultar…") e
  depois pede uma tool. O front zera o rascunho a cada evento `tool`. O texto final é sempre o do
  `done`.
- **Erro depois que o stream abriu vira evento.** Corpo inválido e token ausente continuam como
  `400` e `401` normais. Depois que os headers saem, o status já é `200`, então uma falha do LLM
  vira `event: error` com `{ statusCode, message }`, no mesmo formato do erro HTTP. O front usa o
  mesmo mapeamento de erros das duas formas.
- **Cliente que desconecta não interrompe o turno.** Uma tool pode já ter agido (um cancelamento
  registrado), então o turno termina e é salvo no histórico. Só param as escritas na conexão.
- **Métricas iguais.** As partes do stream são remontadas numa mensagem inteira, com tool calls e
  contagem de tokens, então o histórico e os logs não mudam.
- **Acessibilidade.** A área da conversa fica com `aria-busy` enquanto a resposta é escrita, para o
  leitor de tela anunciar a resposta inteira, e não cada pedaço.

## Logs

- **JSON no stdout, uma linha por evento.** Usa o `ConsoleLogger` do próprio Nest, sem dependência
  nova. A aplicação não grava arquivo nem banco: quem guarda os logs é a plataforma (Docker, serviço
  de hospedagem). Localmente, basta redirecionar a saída.
- **Um `traceId` por requisição.** Ele volta no header `X-Trace-Id` e aparece em todas as linhas
  daquela requisição, inclusive as do agente. Se o cliente mandar um `X-Trace-Id`, ele é reaproveitado
  quando só tem caracteres seguros (até 64), porque o valor vai direto para o log.
- **Só ids e códigos, nunca conteúdo.** Os logs têm `customerId`, `sessionId`, `orderId`, nome da tool
  e código de erro. O texto das mensagens, o token e os dados dos pedidos ficam de fora.
- **O que é registrado:** cada requisição (status e duração), cada turno do agente (tools chamadas e
  o resultado de cada uma), falhas de tool (com a causa real, que o modelo não vê), turnos
  interrompidos (LLM fora, limite de passos) e cada cancelamento registrado, para auditoria.
- **Tracing de cada chamada.** Cada chamada ao LLM gera uma linha com latência, modelo, tokens de
  entrada e saída e quantas tools ele pediu. Cada chamada de tool gera uma linha com latência e
  código de erro. O resumo do turno soma as chamadas ao LLM e os tokens, o que dá o custo de cada
  resposta. Tudo leva o mesmo `traceId` da requisição.

## Estado e contexto

- **Histórico por cliente + sessão.** A mesma `sessionId` com outro token é outra conversa, e um
  cliente não continua a sessão de outro.
- **Últimos 10 turnos inteiros.** O corte é por turno, nunca no meio, para não separar uma chamada de
  tool do seu resultado. Também limita o custo de tokens.
- **Tudo em memória, atrás de interfaces.** Basta para o desafio. Trocar por Redis não muda os
  serviços.

## Provedor de LLM

- **OpenAI como provedor real, modelo roteirizado nos testes.** `temperature: 0`, uma retentativa e
  timeout de 30s. Os testes usam um modelo roteirizado (respostas e tool calls predefinidas), sem rede
  nem chave, e por isso validam as garantias do backend de forma determinística.
- **Modo demo sem chave (`LLM_PROVIDER=fake`).** Um modelo simples escolhe a tool por regras
  (cancelar, número de pedido, o resto vira busca nas políticas) e responde a partir do resultado.
  Ele passa pelo mesmo grafo, tools e regras do backend, então dá para ver autorização, citações e
  cancelamento em duas fases sem uma chave da OpenAI. Não entende texto livre como um LLM e não sobe
  com `NODE_ENV=production`.

## Frontend

- **React + Vite + Tailwind + shadcn/ui.** Uma página só, sem roteador. Os componentes do shadcn
  ficam no repositório, então dá para ajustar sem depender de uma biblioteca fechada.
- **Estado local, sem biblioteca de estado.** Um hook (`useChat`) guarda mensagens, sessão e erro.
  Trocar de cliente recria a tela inteira, o que zera conversa e sessão sem lógica extra.
- **Sessão gerada no navegador.** Cada conversa tem um `sessionId` novo (`crypto.randomUUID()`), e o
  front manda só o token e a sessão. Uma resposta que chega depois de "Nova conversa" pertence à
  sessão antiga e é descartada.
- **Erros com orientação.** Cada falha vira um tipo (LLM indisponível, servidor, conexão, sessão,
  mensagem inválida) com um texto para o cliente. "Tentar de novo" só aparece quando reenviar pode
  dar certo, e reenvia a mesma pergunta sem duplicá-la. A mensagem do `503` vem do backend, que já a
  escreve para o cliente. O `500` nunca mostra detalhes internos.
- **Markdown seguro.** As respostas são renderizadas como Markdown (`react-markdown`), que não
  interpreta HTML. Isso importa porque a resposta pode trazer trechos de documentos, e um documento
  pode ter conteúdo malicioso.
- **Dois códigos para cruzar com os logs.** O "Código do atendimento" é o início do `sessionId` e
  vale para a conversa inteira, até "Nova conversa". O "Código da resposta" é o início do
  `X-Trace-Id` de cada mensagem e leva às linhas de log daquele turno (chamadas ao LLM, tools,
  tokens). O resumo de cada turno no log traz os dois.
