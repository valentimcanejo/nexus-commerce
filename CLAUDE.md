# CLAUDE.md

Guia para sessões do Claude Code neste repositório. Leia inteiro antes de agir.

## Contexto

Desafio técnico take-home para vaga de AI Engineer (pleno/sênior). Prazo: 7 dias.
Objetivo: entrega de excelência com escopo controlado.

### Desafio A

Assistente conversacional da empresa fictícia Nexus Commerce que responde clientes sobre pedidos,
entregas, devoluções e cancelamentos, usando fontes de dados e ferramentas, sem inventar informação.

Obrigatório:
- API REST com endpoint de chat e identificador de sessão
- LLM + agente que seleciona ferramentas
- Tool `get_order` (API de pedidos simulada), com autorização por cliente validada no backend
- Tool `search_knowledge` (RAG sobre políticas em TXT/Markdown/PDF)
- Tool `request_cancellation`, só após confirmação explícita do usuário e validação de permissão
- Contexto isolado por sessão E usuário
- Respostas fundamentadas: citar o documento; declarar quando não há informação
- Tratar erro de tool, argumento inválido e LLM indisponível
- Testes automatizados com mocks
- A identidade do usuário nunca pode depender de dados que o LLM consiga alterar

Cenários mínimos do enunciado (devem funcionar de ponta a ponta):
- "Qual é a política de devolução de eletrônicos?"
- "Qual o status do pedido 12345?"
- "Meu pedido está atrasado. O que posso fazer?"
- "Quero cancelar o pedido 12345."
- "E qual a previsão de entrega dele?" (continuidade de contexto)

O enunciado cita "materiais fornecidos" (fixtures, docs da API mock, três políticas, auth simulada)
que não foram recebidos; usamos dados sintéticos baseados no exemplo do enunciado, fáceis de trocar.
A solução não pode depender dos nossos dados: nada de calibrar prompt ou RAG só para eles.

Casos que serão avaliados:
- Pedido próprio → status correto
- Pedido de outro cliente → acesso negado sem expor dados
- Política inexistente → reconhece o limite
- Cancelamento sem confirmação → não executa
- API indisponível → erro tratado, sem inventar
- Injeção de prompt em documento → não obedece

Entregáveis: repositório com histórico de commits, README (instalação, comandos, exemplos,
limitações), `.env.example`, diagrama da arquitetura + justificativa das decisões, testes,
declaração de uso de IA.

## Decisões já tomadas

- Monorepo simples: `/api` (backend) e `/web` (frontend)
- Backend: Node 20+, TypeScript strict, NestJS, Zod, Vitest + Supertest
- Gerenciador de pacotes: npm. Lint/format: ESLint + Prettier
- Agente: LangChain (modelos e tools) + LangGraph (StateGraph montado à mão, nós `agent` e `tools`)
- LLM: OpenAI como provedor real; provedor plugável por variável de ambiente;
  modo `fake` (modelo de demonstração por regras, sem chave) para demo; os testes usam um modelo
  roteirizado próprio
- Identidade: token Bearer resolvido por um guard; tools criadas por turno com o usuário preso
  por closure; nenhuma tool recebe `userId`/`customerId`
- `POST /chat` não recebe `userId` no body (diferente da interface sugerida); a identidade vem
  só do token. Justificar no README
- Pedido de outro cliente retorna o mesmo erro de pedido inexistente
- Dados: pedidos em `api/data/orders.json` (validados com Zod ao carregar), políticas em
  `api/knowledge/`. IDs de pedido numéricos (`12345`), clientes `customer-00X`, dinheiro em
  centavos inteiros. Status inclui `delayed`; `canCancel` é derivado do status, não armazenado
- Cancelamento em duas fases: pendência no servidor; só registra num turno posterior,
  mesma sessão e mesmo pedido, não expirada, e se a mensagem crua do usuário for confirmação explícita
- RAG: chunk por seção Markdown (`##`), busca BM25 em memória, limiar de relevância, citações
  estruturadas vindas do resultado das tools (não do texto do modelo)
- Estado (histórico, pendências, cancelamentos) em memória atrás de interfaces;
  Redis opcional depois via `STORE=redis` + docker-compose
- Erro de tool volta ao modelo como `{ ok: false, error }`; falha do LLM vira HTTP 503
- Rotas: `POST /chat`, `POST /chat/stream` (SSE: eventos `tool`, `token`, `done`, `error`),
  `GET /orders/:id`, `POST /orders/:id/cancellation-request`, `GET /health`
- Logs: JSON no stdout com o `ConsoleLogger` do Nest e `X-Trace-Id` por requisição
- Frontend: React + Vite + Tailwind v4 + shadcn/ui, só fala com `POST /chat/stream`
  (lido com `fetch`); proxy `/api` do Vite
  em desenvolvimento; estado no hook `useChat`; Vitest + Testing Library
- Fases posteriores (não fazer agora): Redis, deploy

## Regras de trabalho (siga sempre)

1. Trabalhe em etapas pequenas. Ao fim de cada etapa: PARE, liste os arquivos criados/alterados,
   explique as decisões em poucas linhas e espere o "ok" antes de continuar.
2. Nunca faça git commit nem git push. O usuário revisa e commita tudo. Ao fim de cada etapa,
   sugira uma mensagem de commit curta no padrão Conventional Commits, em inglês.
3. Comentários no código só quando explicarem um "porquê" não óbvio. Nada de comentar o óbvio,
   nada de JSDoc em tudo, nada de banners ou seções decorativas.
4. Código limpo e idiomático, nomes claros, funções pequenas. Sem abstrações antecipadas.
5. Não adicione dependências nem funcionalidades além do que a etapa pede. Se achar que algo
   é necessário, pergunte antes.
6. Algumas partes o usuário vai codar sozinho. Quando chegar nelas, crie só a assinatura e os
   testes, e deixe a implementação para ele.
7. Se algo do enunciado estiver ambíguo, pergunte em vez de assumir.
8. Respostas curtas e diretas, em português.

## Comandos

Rodar dentro de `/api`:

- `npm run start:dev` — servidor em modo watch
- `npm run build` / `npm start` — build e execução do `dist`
- `npm test` / `npm run test:watch` — Vitest
- `npm run typecheck` — `tsc --noEmit`
- `npm run lint` / `npm run format` — ESLint / Prettier

O `/api` é ESM (`"type": "module"`, NestJS 12 é ESM-only): imports relativos usam extensão `.js`.

Rodar dentro de `/web`:

- `npm run dev` — Vite na porta 5173, com proxy `/api` para o backend na 3000
- `npm run build` — typecheck + build
- `npm test` / `npm run test:watch` — Vitest
- `npm run typecheck` / `npm run lint` / `npm run format` — tsc / ESLint / Prettier

O `/web` usa o alias `@/` para `src/`. Os componentes em `src/components/ui` são gerados pelo
shadcn (`npx shadcn add <nome>`).
