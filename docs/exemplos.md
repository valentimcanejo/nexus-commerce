# Exemplos

Exemplos de uso da API, com respostas reais. O resumo está no [README](../README.md#exemplos).

Com o servidor rodando (`npm run start:dev`), na porta padrão 3000. No Windows, acentos passados
direto na linha de comando podem chegar ao servidor com outra codificação e atrapalhar a busca. Nesse
caso, envie o corpo a partir de um arquivo UTF-8 (`curl ... --data-binary @mensagem.json`).

## Chat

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

## Chat em streaming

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

## Rotas REST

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

## Logs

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
