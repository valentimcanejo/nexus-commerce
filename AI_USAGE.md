# Declaração de uso de IA

Este projeto foi desenvolvido com o **Claude Code** (agente de programação da Anthropic) como
par de programação. A IA escreveu a maior parte do código, dos testes e da documentação. As
decisões de arquitetura e de produto, a revisão de cada etapa e todos os commits foram meus.

O assistente da Nexus Commerce usa outro modelo, a OpenAI (`gpt-4.1-mini` por padrão). Isso faz
parte do produto e está descrito no README.

## Como o trabalho foi organizado

- **Contexto escrito antes do código.** O `CLAUDE.md` traz o resumo do desafio, as decisões já
  tomadas (stack, identidade só pelo token, cancelamento em duas fases, RAG com BM25…) e as regras
  de trabalho. Toda sessão começa por ele, então a IA não precisa adivinhar o que já foi decidido.
- **Etapas pequenas com parada para revisão.** Ao fim de cada etapa, a IA lista os arquivos
  alterados, explica as decisões e para. Eu reviso, peço ajustes e commito. No começo, a IA fez
  coisa demais de uma vez (dependências, ~15 arquivos e a troca para ESM sem parar), e eu passei a
  exigir passos menores. O histórico de commits reflete esse ritmo.
- **Desvio do plano = pergunta.** Quando algo mudava o combinado ou o enunciado era ambíguo, a IA
  perguntava em vez de assumir. Exemplos: NestJS 12 ser só ESM, pedido atrasado poder ou não ser
  cancelado, o que fazer com os "materiais fornecidos" que não recebi.
- **Memória entre sessões.** A IA mantinha anotações do progresso, das decisões e de uma linha do
  tempo das etapas, o que permitiu retomar o trabalho em dias diferentes sem perder contexto.

## Regras garantidas por código, não por prompt

A mesma ideia do produto (a identidade é garantida pelo guard, não pelo LLM) valeu para o
processo:

- **Hooks do Claude Code** (`.claude/settings.json` e `.claude/hooks/`):
  - um hook bloqueia qualquer `git commit` ou `git push` vindo da IA, então só eu commito;
  - outro roda o Prettier em todo arquivo que a IA edita dentro de `api/` ou `web/`.
- **CI no GitHub Actions**: formatação, lint, typecheck, testes e build no Node 22 e 24, a cada
  push e PR, num job para o backend e outro para o front.

## Decisões que foram minhas

A IA propunha opções com prós e contras, e eu escolhia. Entre as decisões que mudaram o projeto:

- `userId` fora do corpo do `POST /chat`, com a identidade só pelo token, diferente da interface
  sugerida no enunciado.
- Pedido atrasado pode ser cancelado (o exemplo do enunciado mostra `canCancel: true`).
- Confirmação de cancelamento estrita: "s" e erros de digitação como "sin" não confirmam, porque
  cancelar por engano não tem volta.
- Só a mensagem do próprio cliente abre um cancelamento ("desistir da compra" não conta).
- Rota REST de cancelamento com as duas fases, para o avaliador testar sem o LLM.
- Limite de passos do agente responde com uma mensagem fixa e status 200, em vez de erro.
- Fazer os logs antes do teste com o LLM real, para enxergar quais tools o modelo chamava.
- Documentar, em vez de esconder, que o modo demo mostra o texto injetado do documento malicioso.
- Renderizar as respostas como Markdown no front, com uma biblioteca que não interpreta HTML.
- Separar, no front, o "Código do atendimento" (a conversa) do "Código da resposta" (cada turno).
  Notei que um código só, mudando a cada mensagem, confundia.
- Escolher, entre os diferenciais opcionais, o tracing e a suíte de avaliação, e deixar para
  depois a decisão de guardar os logs fora do terminal.
- Fazer o streaming só depois de fechar a entrega obrigatória, numa rota nova (`POST /chat/stream`)
  para não mexer no `POST /chat`, e com a falha no meio do stream virando um evento de erro.
- Pausar a persistência no Redis. Comecei a implementar, mas não consegui validar contra um Redis
  real na minha máquina, e um store de Redis não acrescentava ao que o desafio avalia. O trabalho
  ficou na branch `feat/redis`, e a `main` não tem código que não foi testado.
- Enxugar o README. Ele tinha passado de 650 linhas e a instalação ficava depois das decisões. O
  README ficou com o essencial, e o detalhe das decisões, dos exemplos e dos testes foi para `docs/`.

## Revisões automáticas

Com o backend pronto, rodei o `/code-review` do Claude Code e uma revisão de segurança feita por
um agente separado, só de leitura. Conferi cada achado no código antes de decidir. Os principais
foram corrigidos em commits próprios:

1. Um "sim" dado turnos depois, em resposta a outra pergunta, ainda confirmava um cancelamento
   pendente. Com a injeção de prompt, o modelo podia abrir a pendência sozinho e aproveitar esse
   "sim". **Correção:** a pendência vale só no turno seguinte e só o cliente abre um cancelamento.
2. Um pedido já cancelado continuava aparecendo como cancelável na tool `get_order`.
3. Qualquer erro do LLM virava 503, inclusive chave inválida. **Correção:** só falhas transitórias
   viram 503, e o resto vira 500.
4. Se o LLM caísse depois que uma tool já tinha cancelado, o turno sumia do histórico.
5. `orderId` numérico (em vez de texto) era rejeitado pela tool.
6. Tools em paralelo no mesmo turno podiam apagar a pendência uma da outra.
7. Erros de tool não eram logados.

Itens sem correção, como a falta de rate limit e o risco de o modelo repetir uma afirmação falsa de
um documento, estão nas Limitações do README.

## O que eu peguei e corrigi da IA

- **Simulação de API fora do ar.** A primeira versão usava uma taxa de falha probabilística, que
  achei confusa para demonstrar. Virou uma chave liga/desliga (`ORDERS_API_DOWN=true`).
- **PDF ignorado.** O enunciado pede políticas em TXT, Markdown ou PDF, mas os PDFs eram ignorados
  em silêncio. Pedi a leitura de PDF, e uma das políticas passou a ser um PDF.
- **Modo demo que não funcionava.** O modo `fake` existia só para os testes, embora o combinado
  fosse servir também para demonstração. Pedi um modo demo utilizável sem chave.
- **Cancelamento que quebrava com o pedido repetido.** Testando na mão pelo Postman, repeti
  "Quero cancelar o pedido 12345" de propósito e depois respondi "sim, confirmo", e nada foi
  cancelado. O LLM real só repetiu a pergunta no segundo pedido, sem chamar a tool, e a regra do
  item 1 acima descartou a pendência. Os mais de 250 testes automatizados não pegaram isso porque o
  modelo roteirizado dos testes sempre chamava a tool. Escolhi a correção (renovar a pendência
  quando o cliente repete o pedido), que ganhou um teste e2e que falha sem ela.
- **O mesmo problema com uma resposta ambígua.** Testando pelo front, respondi "s" ao pedido de
  confirmação. O modelo só pediu de novo, sem chamar a tool, a pendência foi descartada, e o "sim"
  seguinte já não cancelava. Ampliei a correção: uma resposta curta e ambígua (até três palavras,
  sem pergunta e sem "não") também mantém a pendência para o turno seguinte.
- **Um "não" que acabava cancelando.** Ao revisar essa correção, apareceu outro caso, e pedi para
  investigar e corrigir: se o cliente respondia "não", a pendência continuava valendo, e um "sim"
  no turno seguinte cancelava o pedido. Agora uma negativa descarta a pendência na hora, com teste
  e2e que falha sem a correção.

## Testes com o LLM real

A lição mais importante do projeto: os testes automatizados com modelo roteirizado provam que o
backend segura mesmo se o LLM errar, mas não dizem o quanto o LLM real acerta. Neles, o roteiro
sempre chama a tool certa. Todos os bugs de conversa acima passaram por mais de 250 desses testes
e só apareceram com o modelo real, primeiro nos meus testes manuais (Postman e front).

Por isso, fiz uma suíte de avaliação (`npm run eval`, em `api/eval/`) com 18 conversas contra o
LLM real, incluindo casos difíceis. A primeira rodada deu 16 de 18 e achou mais dois problemas:
diante de "Meu pedido está atrasado. O que posso fazer?", o modelo pedia o número do pedido em vez
de buscar a política; e, ao receber "sim", às vezes decidia sozinho que não bastava e nem chamava
a tool, porque copiava o exemplo "sim, confirmo" das mensagens da própria tool. Corrigi os dois no
system prompt com regras gerais, e as rodadas seguintes deram 18 de 18. Numa delas, a falha foi da
própria checagem, não do modelo: a suíte também precisa ser revisada.

## O que verifiquei

- Li e revisei cada etapa antes de commitar.
- Os testes automatizados (Vitest, unitários e e2e) rodam sem rede e sem chave, com um modelo
  roteirizado que, no caso da injeção de prompt, _obedece_ o documento malicioso para provar que o
  backend bloqueia.
- Rodei os cenários do enunciado e os casos avaliados com o LLM real, pela collection do Postman em
  `postman/` e pelo front, conferindo nos logs quais tools o modelo chamou.
- A suíte de avaliação roda os mesmos cenários e os casos difíceis contra o LLM real, com um
  comando.
- A IA conferiu cada etapa do front no navegador (pela extensão Claude in Chrome), com o backend em
  modo demo, inclusive o alerta de erro com o backend desligado. No streaming, com o LLM real, a IA
  mediu no navegador que o texto aparece aos poucos e não fica preso no proxy do Vite.

## Conteúdo gerado com IA

Além do código, a IA redigiu com a minha revisão:

- os dados sintéticos (`api/data/orders.json`);
- as políticas em `api/knowledge/`, incluindo a seção com injeção de prompt, que é proposital;
- o system prompt;
- o front (`web/`) e os casos da suíte de avaliação;
- o README, os documentos em `docs/` e esta declaração.
