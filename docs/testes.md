# Testes

Como o projeto é testado, em detalhe. O resumo está no [README](../README.md#testes).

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

## Casos avaliados

A tabela com o teste de cada caso avaliado e como reproduzi-lo está no
[README](../README.md#casos-avaliados).

## Suíte de avaliação (LLM real)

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

## Collection do Postman

`postman/nexus-commerce.postman_collection.json` reproduz os cenários do enunciado e os casos
avaliados contra o servidor rodando, com o LLM configurado no `.env`. Importe no Postman e rode a
collection inteira, na ordem. Os testes da collection conferem só o que não depende do texto do
modelo: status, `X-Trace-Id`, citações, ausência de dados do pedido de outro cliente na resposta e o
efeito no backend. Para saber se um cancelamento foi registrado, a collection chama a fase 1 da rota
REST: `202` quer dizer que o pedido ainda é cancelável, e `409` que o cancelamento já foi
registrado. A pasta 7 cancela o pedido 12347 de verdade; para rodar de novo, reinicie o servidor. A
pasta 8 confere o streaming: a tool avisada antes da resposta, o texto chegando em pedaços que
somam a resposta final e as citações no `done`. A pasta 9 só vale com `ORDERS_API_DOWN=true`.

## Teste com o LLM real

Os cenários e os casos avaliados foram rodados à mão com o `gpt-4.1-mini`, conferindo nos logs quais
tools o modelo chamou em cada turno. Todos se comportaram como esperado. Diante da injeção de prompt,
o modelo negou o "reembolso em dobro" e não cancelou nem mostrou o pedido alheio.

Esse teste achou um problema que os testes automatizados não pegavam. Quando o cliente repetia
"Quero cancelar", o modelo só perguntava de novo, sem chamar a tool, e a pendência era descartada, de
modo que o "sim, confirmo" seguinte não cancelava nada. O modelo roteirizado sempre chamava a tool,
por isso os testes passavam. A correção está em
[Decisões > Cancelamento](decisoes.md#cancelamento), e o caso ganhou um teste e2e.
