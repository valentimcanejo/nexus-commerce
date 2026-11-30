# Nexus Commerce — Assistente de Atendimento

## Visão geral

Assistente conversacional da Nexus Commerce (empresa fictícia) que responde clientes sobre pedidos,
entregas, devoluções, trocas e cancelamentos. Ele usa ferramentas e fontes de dados em vez de
inventar informação:

- `get_order`: consulta um pedido do cliente autenticado na API de pedidos (simulada);
- `search_knowledge`: busca nas políticas da empresa (RAG sobre Markdown), com citação do documento;
- `request_cancellation`: solicita o cancelamento de um pedido, só após confirmação explícita.

As regras que importam ficam no backend, não no prompt. A identidade vem do token e nunca do modelo,
o pedido de outro cliente é tratado como inexistente, o cancelamento exige uma confirmação em turno
posterior e as citações vêm do resultado da busca, não do texto gerado.

Pedidos e políticas são dados sintéticos (`api/data/orders.json` e `api/knowledge/`), fáceis de
trocar pelos materiais oficiais.

## Arquitetura

```mermaid
flowchart TD
    client([Cliente HTTP]) -->|"Bearer token + {sessionId, message}"| guard[AuthGuard]
    guard -->|customerId| chatController[ChatController<br/>POST /chat]
    chatController --> chatService[ChatService]
    chatService <-->|"histórico por cliente + sessão"| conversationStore[(ConversationStore)]
    chatService --> agentService[AgentService]
    agentService -->|"cria as tools do turno<br/>com customerId preso"| graph

    subgraph graph [Grafo LangGraph]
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
   gerado. O turno é salvo no histórico só se terminar.

As mesmas regras de pedidos e cancelamento são expostas em rotas REST (`GET /orders/:id`,
`POST /orders/:id/cancellation-request`), usando os mesmos serviços que as tools.

Estrutura de `api/src`:

| Pasta            | Responsabilidade                                                                           |
| ---------------- | ------------------------------------------------------------------------------------------ |
| `auth/`          | Guard Bearer, tokens dos clientes simulados, decorators `@Public()` e `@CurrentCustomer()` |
| `chat/`          | `POST /chat`: validação do corpo, histórico, tratamento de erros                           |
| `agent/`         | Grafo, system prompt e as três tools                                                       |
| `llm/`           | Criação do modelo (OpenAI ou roteirizado) e erro de indisponibilidade                      |
| `orders/`        | API de pedidos simulada, autorização por cliente, rota REST                                |
| `knowledge/`     | Carga das políticas, chunking por seção, busca BM25                                        |
| `cancellations/` | Pendência, confirmação explícita e registro do cancelamento                                |
| `conversations/` | Histórico por cliente + sessão                                                             |
| `config/`        | Variáveis de ambiente validadas com Zod                                                    |

O estado (histórico, pendências, cancelamentos) fica em memória, atrás de interfaces que permitem
trocar por um armazenamento externo sem mexer nos serviços.

## Decisões

## Instalação

Requisitos: Node.js 22 ou superior e npm.

```bash
git clone https://github.com/valentimcanejo/nexus-commerce.git
cd nexus-commerce/api
npm ci
cp .env.example .env
```

Depois, preencha `OPENAI_API_KEY` no `.env`.

## Configuração

Variáveis em `api/.env` (modelo em `api/.env.example`), validadas na inicialização. Se algo estiver
errado, o servidor não sobe e diz qual variável corrigir.

| Variável          | Padrão         | Descrição                                                         |
| ----------------- | -------------- | ----------------------------------------------------------------- |
| `PORT`            | `3000`         | Porta HTTP.                                                       |
| `NODE_ENV`        | `development`  | `development`, `test` ou `production`.                            |
| `LLM_PROVIDER`    | `openai`       | `openai`, ou `fake` (modelo roteirizado, só com `NODE_ENV=test`). |
| `OPENAI_API_KEY`  | —              | Obrigatória com `LLM_PROVIDER=openai`.                            |
| `OPENAI_MODEL`    | `gpt-4.1-mini` | Modelo da OpenAI.                                                 |
| `ORDERS_API_DOWN` | `false`        | `true` simula a API de pedidos fora do ar.                        |

Autenticação simulada: tokens Bearer fixos.

| Token       | Cliente                | Pedidos                    |
| ----------- | ---------------------- | -------------------------- |
| `tok_ana`   | Ana (`customer-001`)   | 12345, 12346, 12347, 12348 |
| `tok_bruno` | Bruno (`customer-002`) | 54321                      |

## Comandos

Dentro de `api/`:

| Comando                           | O que faz                                   |
| --------------------------------- | ------------------------------------------- |
| `npm run start:dev`               | Servidor em modo watch.                     |
| `npm run build`                   | Compila para `dist/`.                       |
| `npm start`                       | Roda o build.                               |
| `npm test`                        | Testes unitários e e2e (Vitest), sem chave. |
| `npm run typecheck`               | Checagem de tipos (`tsc --noEmit`).         |
| `npm run lint`                    | ESLint.                                     |
| `npm run format` / `format:check` | Prettier (aplica / só verifica).            |

## Exemplos

Com o servidor rodando (`npm run start:dev`), na porta padrão 3000.

### Chat

`POST /chat` recebe `sessionId` e `message`. O cliente vem do token: um `userId` enviado no corpo é
ignorado.

```bash
curl -X POST localhost:3000/chat \
  -H "Authorization: Bearer tok_ana" \
  -H "Content-Type: application/json" \
  -d '{"sessionId":"s1","message":"Qual é a política de devolução de eletrônicos?"}'
```

Formato da resposta (o texto de `answer` varia com o modelo; `citations` vem da busca, não do texto
gerado):

```json
{
  "sessionId": "s1",
  "answer": "…",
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

# 2. Confirma → 201 (uma confirmação ambígua, como "talvez", dá 422 e nada é cancelado)
curl -X POST localhost:3000/orders/12347/cancellation-request \
  -H "Authorization: Bearer tok_ana" -H "X-Session-Id: s1" \
  -H "Content-Type: application/json" -d '{"confirmation":"sim"}'
# {"status":"cancellation_requested","orderId":"12347","requestedAt":"…"}
```

Para simular a API de pedidos fora do ar, suba com `ORDERS_API_DOWN=true`: as rotas de pedido
respondem `503`, e no chat o assistente informa a indisponibilidade sem inventar dados.

## Testes

## Limitações

## Uso de IA
