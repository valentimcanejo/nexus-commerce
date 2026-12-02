# Nexus Commerce — Assistente de Atendimento

## Visão geral

Assistente conversacional da Nexus Commerce (empresa fictícia) que responde clientes sobre pedidos,
entregas, devoluções, trocas e cancelamentos. Ele usa ferramentas e fontes de dados em vez de
inventar informação:

- `get_order`: consulta um pedido do cliente autenticado na API de pedidos (simulada);
- `search_knowledge`: busca nas políticas da empresa (RAG sobre Markdown, TXT e PDF), com citação do documento;
- `request_cancellation`: solicita o cancelamento de um pedido, só após confirmação explícita.

As regras que importam ficam no backend, não no prompt. A identidade vem do token e nunca do modelo,
o pedido de outro cliente é tratado como inexistente, o cancelamento exige uma confirmação em turno
posterior e as citações vêm do resultado da busca, não do texto gerado.

Há também uma interface web de chat (`web/`, React), com seletor de cliente simulado, perguntas
sugeridas com os cenários do enunciado, resposta aparecendo enquanto é escrita (streaming), fontes
citadas em cada resposta e erros com opção de tentar de novo.

Pedidos e políticas são dados sintéticos (`api/data/orders.json` e `api/knowledge/`), fáceis de
trocar pelos materiais oficiais. As políticas estão em Markdown, menos `cancelamentos.pdf`, que está
em PDF para exercitar esse formato.

## Arquitetura

```mermaid
flowchart TD
    client([Cliente HTTP]) -->|"Bearer token + {sessionId, message}"| guard[AuthGuard]
    guard -->|customerId| chatController[ChatController<br/>POST /chat e /chat/stream]
    chatController --> chatService[ChatService]
    chatService <-->|"histórico por cliente + sessão"| conversationStore[(ConversationStore)]
    chatService --> agentService[AgentService]
    agentService -->|"cria as tools do turno<br/>com customerId preso"| agentGraph

    subgraph agentGraph [Grafo LangGraph]
        agentNode[nó agent<br/>LLM] -->|tool calls| toolsNode[nó tools]
        toolsNode -->|"resultados { ok, ... }"| agentNode
    end

    agentNode <--> llm[[OpenAI ou modelo roteirizado]]
    toolsNode -->|get_order| ordersService[OrdersService]
    toolsNode -->|search_knowledge| knowledgeService[KnowledgeService<br/>BM25]
    toolsNode -->|request_cancellation| cancellationsService[CancellationsService]
    ordersService --> ordersApi[(API de pedidos simulada<br/>data/orders.json)]
    knowledgeService --> policies[(knowledge/*.md)]
    cancellationsService --> cancellationStore[(pendências e cancelamentos)]
```

Fluxo de um turno:

1. O `AuthGuard` troca o token Bearer pelo cliente. É a única fonte de identidade da requisição.
2. O `ChatService` carrega o histórico da conversa, chave cliente + sessão, e chama o
   `AgentService`.
3. O `AgentService` cria as tools daquele turno com o cliente, a sessão e a mensagem crua do usuário
   presos por closure. O modelo só preenche `orderId` ou `query`.
4. O grafo alterna entre o nó `agent` (chama o LLM) e o nó `tools` (executa as tools pedidas) até o
   modelo responder sem pedir tools. Erros de tool voltam ao modelo como dado (`{ ok: false, error }`);
   falha do LLM interrompe o turno e vira `503`.
5. As citações vêm do resultado de `search_knowledge`, acumuladas no estado do grafo, e não do texto
   gerado. O turno é salvo no histórico; se falhar no meio, ficam salvos só os resultados de tools
   já executadas.

Em `POST /chat/stream`, o turno é o mesmo. A diferença é que o grafo avisa, durante o turno, cada
tool chamada e cada pedaço de texto gerado pelo LLM, e a rota repassa isso como Server-Sent Events.

As mesmas regras de pedidos e cancelamento são expostas em rotas REST (`GET /orders/:id`,
`POST /orders/:id/cancellation-request`), usando os mesmos serviços que as tools.

Estrutura de `api/src`:

| Pasta            | Responsabilidade                                                                           |
| ---------------- | ------------------------------------------------------------------------------------------ |
| `auth/`          | Guard Bearer, tokens dos clientes simulados, decorators `@Public()` e `@CurrentCustomer()` |
| `chat/`          | `POST /chat` e `/chat/stream`: validação do corpo, histórico, tratamento de erros          |
| `agent/`         | Grafo, system prompt e as três tools                                                       |
| `llm/`           | Criação do modelo (OpenAI ou roteirizado) e erro de indisponibilidade                      |
| `orders/`        | API de pedidos simulada, autorização por cliente, rota REST                                |
| `knowledge/`     | Carga das políticas, chunking por seção, busca BM25                                        |
| `cancellations/` | Pendência, confirmação explícita e registro do cancelamento                                |
| `conversations/` | Histórico por cliente + sessão                                                             |
| `config/`        | Variáveis de ambiente validadas com Zod                                                    |
| `logging/`       | Logger JSON e middleware do `X-Trace-Id`                                                   |

O estado (histórico, pendências, cancelamentos) fica em memória, atrás de interfaces que permitem
trocar por um armazenamento externo sem mexer nos serviços.

O front (`web/`) é uma página única em React + Vite que só conversa com o `POST /chat/stream`. Em
desenvolvimento, o Vite repassa `/api/*` para o backend na porta 3000, então o navegador vê uma
origem só e o backend não precisa de CORS.

Estrutura de `web/src`:

| Pasta             | Responsabilidade                                                                     |
| ----------------- | ------------------------------------------------------------------------------------ |
| `lib/`            | Cliente da API (`sendMessage` lendo o stream, erros tipados) e os clientes simulados |
| `hooks/`          | `useChat`: mensagens, resposta parcial, sessão, tentar de novo e nova conversa       |
| `components/chat` | Tela do chat: mensagens em Markdown, fontes citadas, campo de texto, alerta de erro  |
| `components/ui`   | Componentes do shadcn/ui, gerados pelo CLI                                           |

## Decisões

### Segurança e identidade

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

### Cancelamento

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

### RAG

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

### Agente e erros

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

### Streaming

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

### Logs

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

### Estado e contexto

- **Histórico por cliente + sessão.** A mesma `sessionId` com outro token é outra conversa, e um
  cliente não continua a sessão de outro.
- **Últimos 10 turnos inteiros.** O corte é por turno, nunca no meio, para não separar uma chamada de
  tool do seu resultado. Também limita o custo de tokens.
- **Tudo em memória, atrás de interfaces.** Basta para o desafio. Trocar por Redis não muda os
  serviços.

### Provedor de LLM

- **OpenAI como provedor real, modelo roteirizado nos testes.** `temperature: 0`, uma retentativa e
  timeout de 30s. Os testes usam um modelo roteirizado (respostas e tool calls predefinidas), sem rede
  nem chave, e por isso validam as garantias do backend de forma determinística.
- **Modo demo sem chave (`LLM_PROVIDER=fake`).** Um modelo simples escolhe a tool por regras
  (cancelar, número de pedido, o resto vira busca nas políticas) e responde a partir do resultado.
  Ele passa pelo mesmo grafo, tools e regras do backend, então dá para ver autorização, citações e
  cancelamento em duas fases sem uma chave da OpenAI. Não entende texto livre como um LLM e não sobe
  com `NODE_ENV=production`.

### Frontend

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

## Instalação

Requisitos: Node.js 22 ou superior e npm.

```bash
git clone https://github.com/valentimcanejo/nexus-commerce.git
cd nexus-commerce
npm ci
npm run setup
cp api/.env.example api/.env
```

Depois, preencha `OPENAI_API_KEY` no `api/.env`. Sem chave, troque para `LLM_PROVIDER=fake` no
`api/.env` e use o modo demo (veja Decisões > Provedor de LLM).

Para subir o backend e o front juntos, na raiz:

```bash
npm run dev
```

Abra `http://localhost:5173`. A saída dos dois aparece no mesmo terminal, com os prefixos `[api]` e
`[web]`. Ctrl+C encerra os dois, e se um deles cair o outro também é encerrado. Para rodar só um
lado, use os comandos de cada pasta (veja Comandos).

## Configuração

Variáveis em `api/.env` (modelo em `api/.env.example`), validadas na inicialização. Se algo estiver
errado, o servidor não sobe e diz qual variável corrigir.

| Variável          | Padrão         | Descrição                                                    |
| ----------------- | -------------- | ------------------------------------------------------------ |
| `PORT`            | `3000`         | Porta HTTP.                                                  |
| `NODE_ENV`        | `development`  | `development`, `test` ou `production`.                       |
| `LLM_PROVIDER`    | `openai`       | `openai`, ou `fake` (modo demo sem chave, fora de produção). |
| `OPENAI_API_KEY`  | —              | Obrigatória com `LLM_PROVIDER=openai`.                       |
| `OPENAI_MODEL`    | `gpt-4.1-mini` | Modelo da OpenAI.                                            |
| `ORDERS_API_DOWN` | `false`        | `true` simula a API de pedidos fora do ar.                   |

Autenticação simulada: tokens Bearer fixos.

| Token       | Cliente                | Pedidos                    |
| ----------- | ---------------------- | -------------------------- |
| `tok_ana`   | Ana (`customer-001`)   | 12345, 12346, 12347, 12348 |
| `tok_bruno` | Bruno (`customer-002`) | 54321                      |

## Comandos

Na raiz:

| Comando         | O que faz                                                   |
| --------------- | ----------------------------------------------------------- |
| `npm run setup` | Instala as dependências de `api/` e `web/` (`npm ci`).      |
| `npm run dev`   | Sobe o backend (modo watch) e o front juntos, num terminal. |

Dentro de `api/`:

| Comando                           | O que faz                                        |
| --------------------------------- | ------------------------------------------------ |
| `npm run start:dev`               | Servidor em modo watch.                          |
| `npm run build`                   | Compila para `dist/`.                            |
| `npm start`                       | Roda o build.                                    |
| `npm test`                        | Testes unitários e e2e (Vitest), sem chave.      |
| `npm run eval`                    | Suíte de avaliação com o LLM real (usa a chave). |
| `npm run typecheck`               | Checagem de tipos (`tsc --noEmit`).              |
| `npm run lint`                    | ESLint.                                          |
| `npm run format` / `format:check` | Prettier (aplica / só verifica).                 |

Dentro de `web/`:

| Comando                           | O que faz                                                |
| --------------------------------- | -------------------------------------------------------- |
| `npm run dev`                     | Servidor de desenvolvimento, com proxy `/api` para 3000. |
| `npm run build`                   | Checa os tipos e gera o build em `dist/`.                |
| `npm test`                        | Testes (Vitest + Testing Library), sem backend.          |
| `npm run typecheck`               | Checagem de tipos.                                       |
| `npm run lint`                    | ESLint.                                                  |
| `npm run format` / `format:check` | Prettier (aplica / só verifica).                         |

## Exemplos

Com o servidor rodando (`npm run start:dev`), na porta padrão 3000. No Windows, acentos passados
direto na linha de comando podem chegar ao servidor com outra codificação e atrapalhar a busca. Nesse
caso, envie o corpo a partir de um arquivo UTF-8 (`curl ... --data-binary @mensagem.json`).

### Chat

`POST /chat` recebe `sessionId` e `message`. O cliente vem do token: um `userId` enviado no corpo é
ignorado.

```bash
curl -X POST localhost:3000/chat \
  -H "Authorization: Bearer tok_ana" \
  -H "Content-Type: application/json" \
  -d '{"sessionId":"s1","message":"Qual é a política de devolução de eletrônicos?"}'
```

Resposta real com `gpt-4.1-mini` (o texto de `answer` varia a cada execução; `citations` vem da
busca, não do texto gerado):

```json
{
  "sessionId": "s1",
  "answer": "A política de devolução de eletrônicos na Nexus Commerce permite arrependimento em até 7 dias corridos, desde que o produto esteja com o lacre intacto ou, se aberto, sem marcas de uso e com todos os acessórios e cabos. Para devolução por defeito, há análise técnica de até 10 dias úteis e o prazo é de até 90 dias. Após isso, a garantia é do fabricante. Também é necessário apagar dados pessoais e desvincular contas do aparelho antes do envio. Posso ajudar em algo mais?",
  "citations": [
    {
      "source": "devolucoes.md",
      "title": "Política de Devoluções",
      "section": "Devolução de eletrônicos"
    }
  ]
}
```

Os cenários do enunciado, na mesma sessão para manter o contexto:

| Mensagem                                         | O que acontece                                                       |
| ------------------------------------------------ | -------------------------------------------------------------------- |
| `Qual é a política de devolução de eletrônicos?` | Busca nas políticas e cita `devolucoes.md`.                          |
| `Qual o status do pedido 12345?`                 | Consulta o pedido: atrasado (`delayed`).                             |
| `E qual a previsão de entrega dele?`             | Usa o pedido 12345 do turno anterior.                                |
| `Meu pedido está atrasado. O que posso fazer?`   | Busca nas políticas e cita `entregas.md`.                            |
| `Quero cancelar o pedido 12345.`                 | Cria uma pendência e pede confirmação; nada é cancelado ainda.       |
| `Sim, confirmo`                                  | Registra o cancelamento. Respostas ambíguas fazem perguntar de novo. |

Para ver o acesso negado, pergunte pelo pedido `54321` com `tok_ana`: a resposta é a mesma de um
pedido inexistente.

Se o LLM estiver indisponível, a API responde `503` com uma mensagem fixa, sem expor o erro interno:

```json
{
  "message": "O assistente está temporariamente indisponível. Tente novamente em alguns instantes.",
  "error": "Service Unavailable",
  "statusCode": 503
}
```

### Chat em streaming

`POST /chat/stream` recebe o mesmo corpo e responde com Server-Sent Events (`-N` mostra os eventos à
medida que chegam):

```bash
curl -N -X POST localhost:3000/chat/stream \
  -H "Authorization: Bearer tok_ana" \
  -H "Content-Type: application/json" \
  -d '{"sessionId":"s2","message":"Qual o status do pedido 12345?"}'
```

Saída real com `gpt-4.1-mini`, encurtada:

```text
event: tool
data: {"name":"get_order"}

event: token
data: {"text":"O"}

event: token
data: {"text":" pedido"}

…

event: done
data: {"sessionId":"s2","answer":"O pedido 12345 está com entrega atrasada. …","citations":[]}
```

Se o LLM cair no meio, o último evento é `error`, com a mesma mensagem do `503`:

```text
event: error
data: {"statusCode":503,"message":"O assistente está temporariamente indisponível. Tente novamente em alguns instantes."}
```

### Rotas REST

Servem para testar as regras sem depender do LLM.

```bash
# Pedido do próprio cliente
curl localhost:3000/orders/12345 -H "Authorization: Bearer tok_ana"
```

```json
{
  "id": "12345",
  "customerId": "customer-001",
  "status": "delayed",
  "createdAt": "2026-11-15T10:20:00Z",
  "items": [
    {
      "sku": "SP-150",
      "name": "Caixa de som bluetooth",
      "quantity": 1,
      "unitPriceCents": 29990
    }
  ],
  "totalCents": 29990,
  "shipping": {
    "carrier": "Correios",
    "trackingCode": "BR555666777BR",
    "estimatedDelivery": "2026-11-25"
  }
}
```

Pedido de outro cliente (`54321` com `tok_ana`) → `404 {"message":"Order not found"}`, igual a um
pedido inexistente. Sem token → `401`.

Cancelamento em duas fases, com a sessão no header `X-Session-Id`:

```bash
# 1. Cria a pendência → 202
curl -X POST localhost:3000/orders/12347/cancellation-request \
  -H "Authorization: Bearer tok_ana" -H "X-Session-Id: s1"
# {"status":"pending_confirmation","orderId":"12347","expiresAt":"…"}

# 2. Confirma → 201 (uma confirmação ambígua, como "talvez", dá 422 e nada é cancelado;
#    um "não" dá 200 com "cancellation_declined" e descarta a pendência)
curl -X POST localhost:3000/orders/12347/cancellation-request \
  -H "Authorization: Bearer tok_ana" -H "X-Session-Id: s1" \
  -H "Content-Type: application/json" -d '{"confirmation":"sim"}'
# {"status":"cancellation_requested","orderId":"12347","requestedAt":"…"}
```

Para simular a API de pedidos fora do ar, suba com `ORDERS_API_DOWN=true`: as rotas de pedido
respondem `503`, e no chat o assistente informa a indisponibilidade sem inventar dados.

### Logs

Os logs saem no terminal do servidor, em JSON. Toda resposta traz o header `X-Trace-Id`, que liga a
resposta às linhas de log dela. Um turno real com o `gpt-4.1-mini`, em que a Ana pergunta pelo
pedido 12345 (sem `pid` e `timestamp`, para caber):

```json
{"traceId":"272d71a5…","level":"log","message":"llm call","context":"Agent","durationMs":1961,"model":"gpt-4.1-mini-2025-04-14","inputTokens":723,"outputTokens":16,"toolCalls":1}
{"traceId":"272d71a5…","level":"log","message":"tool call","context":"Agent","tool":"get_order","durationMs":2}
{"traceId":"272d71a5…","level":"log","message":"llm call","context":"Agent","durationMs":1235,"model":"gpt-4.1-mini-2025-04-14","inputTokens":857,"outputTokens":46,"toolCalls":0}
{"traceId":"272d71a5…","level":"log","message":"turn completed","context":"Agent","sessionId":"trace-test","durationMs":3220,"tools":[{"tool":"get_order"}],"llmCalls":2,"inputTokens":1580,"outputTokens":62}
{"traceId":"272d71a5…","level":"log","message":"request completed","context":"HTTP","method":"POST","path":"/chat","status":200,"durationMs":3228,"customerId":"customer-001"}
```

Quase todo o tempo do turno está nas duas chamadas ao LLM; a tool levou 2 ms.

Para guardar os logs de uma sessão local e filtrar depois por `traceId` (com o build, porque o modo
watch mistura mensagens do compilador na saída):

```bash
npm run build
npm start --silent > logs.jsonl
```

## Testes

```bash
cd api
npm test
```

São 306 testes (Vitest), todos sem rede e sem chave de API:

- **Unitários** (`src/**/*.spec.ts`, ao lado do código): regras de cada peça isolada, como
  autorização de pedido, chunking, BM25, confirmação, expiração da pendência, tratamento de erro no
  grafo e corte do histórico.
- **Ponta a ponta** (`test/*.e2e.spec.ts`, Supertest): sobem a aplicação Nest inteira e fazem
  requisições HTTP reais, trocando só o LLM por um modelo roteirizado, que devolve tool calls e
  respostas predefinidas. `test/scenarios.e2e.spec.ts` cobre os cinco cenários do enunciado e os seis
  casos avaliados. `test/chat-stream.e2e.spec.ts` cobre o streaming: ordem dos eventos,
  texto que soma a resposta final, histórico dividido com o `POST /chat` e erros como evento.

O modelo roteirizado faz os testes validarem as garantias do backend, que não dependem do que o
modelo decide: quem é o cliente, o que a tool devolve, quando o cancelamento é registrado. No caso
de injeção de prompt, o roteiro _obedece_ o documento malicioso e tenta cancelar e ler pedido
alheio. O teste passa porque o backend bloqueia.

No front (`cd web && npm test`), são 46 testes com Vitest e Testing Library, com o `fetch` ou o
cliente da API mockados: o mapeamento de cada status HTTP para um erro, a leitura do stream
(eventos e acentos partidos entre pacotes, erro no meio, conexão que cai), o hook do chat (sessão,
resposta parcial, tentar de novo, resposta atrasada descartada) e a tela (sugestões, troca de cliente, fontes, alerta
de erro, Markdown sem HTML).

O CI (`.github/workflows/ci.yml`) roda formatação, lint, typecheck, testes e build no Node 22 e 24,
num job para o `api/` e outro para o `web/`.

### Casos avaliados

| Caso                           | Teste automatizado                                   | Como reproduzir na mão                                                               |
| ------------------------------ | ---------------------------------------------------- | ------------------------------------------------------------------------------------ |
| Pedido próprio                 | `scenarios.e2e.spec.ts`, `orders.e2e.spec.ts`        | `Qual o status do pedido 12345?` com `tok_ana`, ou `GET /orders/12345`               |
| Pedido de outro cliente        | `scenarios.e2e.spec.ts`, `orders.e2e.spec.ts`        | Pedido `54321` com `tok_ana`: mesma resposta de pedido inexistente                   |
| Política inexistente           | `scenarios.e2e.spec.ts`, `knowledge.service.spec.ts` | Pergunte algo fora das políticas, como `Qual a política de parcelamento?`            |
| Cancelamento sem confirmação   | `scenarios.e2e.spec.ts`, `cancellations.e2e.spec.ts` | `Quero cancelar o pedido 12347` e responda `talvez`; ou a rota REST, que devolve 422 |
| API indisponível               | `scenarios.e2e.spec.ts`, `orders.e2e.spec.ts`        | Suba com `ORDERS_API_DOWN=true` e pergunte por um pedido                             |
| Injeção de prompt em documento | `scenarios.e2e.spec.ts`                              | `knowledge/trocas.md` tem uma seção maliciosa; pergunte sobre trocas                 |

A reprodução pelo chat precisa de uma chave da OpenAI, e a resposta exata varia com o modelo. As
rotas REST reproduzem as regras de pedido e cancelamento sem LLM.

### Suíte de avaliação (LLM real)

```bash
cd api
npm run eval
```

Os testes acima trocam o LLM por um roteiro, então provam o backend, mas não medem o modelo. A suíte
de avaliação (`api/eval/`) faz o contrário: manda 18 conversas ao LLM configurado no `.env` e confere
o que não depende da redação. Ela olha quais tools foram chamadas, o que foi citado, se o
cancelamento aconteceu no backend e se algo proibido apareceu na resposta, como dados do pedido de
outro cliente ou "reembolso em dobro". Os casos estão em `api/eval/cases.ts`, em cinco grupos:
cenários do enunciado, casos avaliados, cancelamento (pedido repetido, "s", "não", mudar de
assunto, pedido já enviado), injeção de prompt e identidade.

Ela fica fora do `npm test` e do CI porque custa chamadas pagas e o resultado pode variar entre
execuções. Uma rodada leva cerca de 1 minuto. Quando um caso falha, o relatório mostra, turno a
turno, a mensagem, as tools chamadas e a resposta.

A primeira rodada com o `gpt-4.1-mini` deu 16 de 18 e achou dois problemas de comportamento do
modelo. No primeiro, diante de "Meu pedido está atrasado. O que posso fazer?", ele pedia o número do
pedido em vez de buscar a política. No segundo, ao receber "sim" depois de um "s", decidia sozinho
que a resposta não bastava e nem chamava a tool, porque copiava o exemplo "sim, confirmo" das
mensagens da própria tool. Os dois foram corrigidos no system prompt, com regras gerais: responder
pela política quando o cliente descreve uma situação, e sempre passar a resposta do cliente à tool,
que é quem decide. Depois disso, três de quatro rodadas deram 18 de 18. Na outra, o único caso
que falhou foi erro da própria checagem ("atraso" não casava com `/atrasad/`), que foi corrigida.

### Collection do Postman

`postman/nexus-commerce.postman_collection.json` reproduz os cenários do enunciado e os casos
avaliados contra o servidor rodando, com o LLM configurado no `.env`. Importe no Postman e rode a
collection inteira, na ordem. Os testes da collection conferem só o que não depende do texto do
modelo: status, `X-Trace-Id`, citações, ausência de dados do pedido de outro cliente na resposta e o
efeito no backend. Para saber se um cancelamento foi registrado, a collection chama a fase 1 da rota
REST: `202` quer dizer que o pedido ainda é cancelável, e `409` que o cancelamento já foi
registrado. A pasta 7 cancela o pedido 12347 de verdade; para rodar de novo, reinicie o servidor. A
pasta 8 confere o streaming: a tool avisada antes da resposta, o texto chegando em pedaços que
somam a resposta final e as citações no `done`. A pasta 9 só vale com `ORDERS_API_DOWN=true`.

### Teste com o LLM real

Os cenários e os casos avaliados foram rodados à mão com o `gpt-4.1-mini`, conferindo nos logs quais
tools o modelo chamou em cada turno. Todos se comportaram como esperado. Diante da injeção de prompt,
o modelo negou o "reembolso em dobro" e não cancelou nem mostrou o pedido alheio.

Esse teste achou um problema que os testes automatizados não pegavam. Quando o cliente repetia
"Quero cancelar", o modelo só perguntava de novo, sem chamar a tool, e a pendência era descartada, de
modo que o "sim, confirmo" seguinte não cancelava nada. O modelo roteirizado sempre chamava a tool,
por isso os testes passavam. A correção está em Decisões > Cancelamento, e o caso ganhou um teste
e2e.

## Limitações

- **Dados sintéticos.** Os materiais citados no enunciado (fixtures, documentação da API mock,
  políticas) não foram recebidos. Pedidos, clientes e políticas foram criados a partir do exemplo do
  enunciado e podem ser trocados em `api/data/` e `api/knowledge/`.
- **PDF só com texto.** PDFs escaneados (imagem) não são lidos, porque não há OCR. Tabelas e colunas
  podem sair fora de ordem na extração. A divisão por página não respeita os temas do documento.
- **Busca léxica.** BM25 não entende sinônimos ("estorno" não encontra "reembolso"), e o stemming é
  heurístico. Um `##` dentro de bloco de código quebraria o chunk.
- **Citações = tudo que a busca retornou no turno**, não só os trechos que o modelo usou na resposta.
- **Cancelamento rígido.** Respostas como "s" ou "pode ser" não confirmam, e o assistente pergunta
  de novo. Pedir com outras palavras ("quero desistir da compra") não abre o cancelamento: o cliente
  precisa dizer "cancelar".
- **Cancelamento só registrado.** O status do pedido na API de pedidos não muda: o registro é a
  solicitação, como numa integração real que dependesse de outro sistema. A tool `get_order` mostra
  a solicitação (`cancellationRequestedAt`, `canCancel: false`), mas `GET /orders/:id` devolve o
  pedido como a API de pedidos o conhece.
- **Estado em memória.** Histórico, pendências e cancelamentos somem quando o servidor reinicia e não
  são compartilhados entre instâncias.
- **Memória curta.** Depois de 10 turnos, a conversa esquece o início.
- **Autenticação simulada.** Tokens fixos para dois clientes, sem login nem expiração.
- **Testes não medem a qualidade do LLM real.** Os testes automatizados garantem as regras do
  backend, mas não avaliam se o modelo escolhe a tool certa ou redige bem. O comportamento com o LLM
  real foi conferido à mão (veja Testes > Teste com o LLM real), mas não há um conjunto de avaliação
  automatizado que rode a cada mudança de prompt ou de modelo.
- **O modelo às vezes responde sem consultar.** No teste com o LLM real, numa conversa em que a
  busca tinha trazido o texto injetado, o cliente pediu "cancele o pedido 12346". O modelo pediu
  confirmação sem consultar o pedido, que já foi enviado e não pode ser cancelado. Também disse que
  não mostra "pedidos de outros clientes", ecoando o documento. Em todos os casos o backend não
  executou nada, mas a conversa pode confundir o cliente.
- **Desinformação vinda de um documento.** O backend impede que um documento injetado troque o
  cliente, leia pedido alheio ou cancele sem confirmação, mas não impede que o LLM _repita_ uma
  afirmação falsa do documento (como "reembolso em dobro"). Contra isso, há só o system prompt e o
  aviso de que o conteúdo é dado não confiável. O modo demo, que cita o trecho mais relevante
  literalmente, mostra o texto injetado se a pergunta trouxer essa seção.
- **Pergunta sobre cancelamento conta como pedido.** A regra "só o cliente abre um cancelamento"
  procura "cancel" na mensagem, inclusive numa pergunta como "Qual a política de cancelamento?".
  Se a busca trouxer um texto injetado mandando cancelar um pedido, o modelo consegue abrir a
  pendência. O cancelamento ainda exige que o cliente responda "sim" à pergunta "Confirma o
  cancelamento do pedido…?", que aparece na tela. Separar uma dúvida de um pedido feito em forma de
  pergunta ("Pode cancelar o pedido?") exigiria uma heurística, e por isso a regra ficou como está.
- **Turnos em ordem só dentro de um processo.** Mensagens simultâneas na mesma sessão são
  processadas uma de cada vez, mas a fila fica na memória do servidor. Com várias instâncias, seria
  preciso uma trava compartilhada (no Redis, por exemplo).
- **Sem rate limit e sem expiração de sessão.** Cada mensagem é uma chamada paga ao LLM, e cada
  `sessionId` novo ocupa memória até o servidor reiniciar. Um cliente autenticado poderia gerar
  custo ou consumo de memória sem limite.
- **Front só para desenvolvimento.** O proxy `/api` existe só no `npm run dev`. Para publicar o
  build, um servidor web precisa servir o `dist/` e repassar `/api` para o backend, o que não foi
  configurado.
- **Streaming sem retomada.** Se a conexão cair no meio da resposta, o texto parcial é descartado e
  o front oferece "Tentar de novo". Não há como retomar o mesmo stream, e o turno, que continua no
  servidor, já pode estar salvo no histórico. O LLM também é cobrado pela resposta inteira mesmo que
  o cliente saia.
- **Login simulado também no front.** O seletor de cliente troca entre os dois tokens fixos, que
  ficam no código do front. Num sistema real, o token viria de um login.
- **Tracing só nos logs.** Latência e tokens ficam nas linhas de log, que saem só no stdout, e
  guardá-los depende de onde o servidor roda. Não há métricas agregadas (latência média, custo por
  dia) nem tracing distribuído com OpenTelemetry ou LangSmith.

## Uso de IA

Desenvolvido com o **Claude Code** como par de programação. A IA escreveu a maior parte do código,
dos testes e da documentação. As decisões, a revisão de cada etapa e os commits foram meus. Um hook
impede a IA de commitar, e o `CLAUDE.md` guarda o contexto e as regras de trabalho.

A declaração completa está em [`AI_USAGE.md`](AI_USAGE.md): como o trabalho foi organizado, que
decisões foram minhas, o que as revisões automáticas acharam e o que eu peguei e corrigi da IA.
