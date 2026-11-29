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

## Testes

## Limitações

## Uso de IA
