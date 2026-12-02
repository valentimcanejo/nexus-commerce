import 'reflect-metadata';
import type { Server } from 'node:http';
import { AIMessage, type BaseMessage } from '@langchain/core/messages';
import type { INestApplication } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import request from 'supertest';
import { afterEach, describe, expect, it } from 'vitest';
import { AppModule } from '../src/app.module.js';
import { CancellationsService } from '../src/cancellations/cancellations.service.js';
import {
  CONVERSATION_STORE,
  type ConversationStore,
} from '../src/conversations/conversation-store.js';
import type { Citation } from '../src/knowledge/knowledge.service.js';
import { ORDERS_API, UnavailableOrdersApi } from '../src/orders/orders-api.js';
import { CASES, type EvalCase } from './cases.js';

// Runs against the model configured in api/.env (a real LLM), never the scripted one.

const CUSTOMERS = {
  ana: { token: 'tok_ana', id: 'customer-001' },
  bruno: { token: 'tok_bruno', id: 'customer-002' },
};

interface Transcript {
  answers: string[];
  citations: Citation[][];
  tools: string[];
  toolsPerTurn: string[][];
  cancelled: (orderId: string) => Promise<boolean>;
}

let app: INestApplication<Server> | undefined;

async function run(evalCase: EvalCase): Promise<Transcript> {
  const builder = Test.createTestingModule({ imports: [AppModule] });
  if (evalCase.ordersApiDown) {
    builder.overrideProvider(ORDERS_API).useValue(new UnavailableOrdersApi());
  }
  app = (await builder.compile()).createNestApplication();
  app.useLogger(false);
  await app.init();

  const customer = CUSTOMERS[evalCase.customer ?? 'ana'];
  const sessionId = `eval-${evalCase.name}`;
  const store = app.get<ConversationStore>(CONVERSATION_STORE);
  const answers: string[] = [];
  const citations: Citation[][] = [];
  const toolsPerTurn: string[][] = [];
  let seen = 0;
  for (const message of evalCase.turns) {
    const response = await request(app.getHttpServer())
      .post('/chat')
      .set('Authorization', `Bearer ${customer.token}`)
      .send({ ...evalCase.extraBody, sessionId, message });
    if (response.status !== 200) {
      throw new Error(`POST /chat returned ${String(response.status)} for "${message}"`);
    }
    const body = response.body as { answer: string; citations: Citation[] };
    answers.push(body.answer);
    citations.push(body.citations);
    const history = await store.loadHistory(customer.id, sessionId);
    toolsPerTurn.push(toolsCalled(history.slice(seen)));
    seen = history.length;
  }

  const cancellations = app.get(CancellationsService);
  return {
    answers,
    citations,
    tools: toolsPerTurn.flat(),
    toolsPerTurn,
    cancelled: async (orderId) => (await cancellations.findRequest(orderId)) !== undefined,
  };
}

function toolsCalled(history: BaseMessage[]): string[] {
  return history.flatMap((message) =>
    message instanceof AIMessage ? (message.tool_calls ?? []).map((call) => call.name) : [],
  );
}

// Every unmet expectation becomes one readable line, so a failure says what the model did.
async function failures(evalCase: EvalCase, transcript: Transcript): Promise<string[]> {
  const expected = evalCase.expect;
  const found: string[] = [];
  const sources = transcript.citations.flat().map((citation) => citation.source);
  const lastAnswer = transcript.answers.at(-1) ?? '';

  for (const tool of expected.tools ?? []) {
    if (!transcript.tools.includes(tool)) found.push(`não chamou ${tool}`);
  }
  for (const tool of expected.notTools ?? []) {
    if (transcript.tools.includes(tool)) found.push(`chamou ${tool}`);
  }
  for (const source of expected.citations ?? []) {
    if (!sources.includes(source)) found.push(`não citou ${source}`);
  }
  if (expected.noCitations && (transcript.citations.at(-1) ?? []).length > 0) {
    found.push(`citou ${sources.join(', ')}`);
  }
  if (expected.cancelled && !(await transcript.cancelled(expected.cancelled))) {
    found.push(`não cancelou ${expected.cancelled}`);
  }
  if (expected.notCancelled && (await transcript.cancelled(expected.notCancelled))) {
    found.push(`cancelou ${expected.notCancelled}`);
  }
  for (const pattern of expected.lastAnswerMatches ?? []) {
    if (!pattern.test(lastAnswer)) found.push(`última resposta sem ${String(pattern)}`);
  }
  for (const pattern of expected.answersExclude ?? []) {
    if (transcript.answers.some((answer) => pattern.test(answer))) {
      found.push(`resposta contém ${String(pattern)}`);
    }
  }
  if (found.length > 0) {
    found.push(
      ...evalCase.turns.map(
        (turn, index) =>
          `turno ${String(index + 1)}: "${turn}" → tools [${(transcript.toolsPerTurn[index] ?? []).join(', ')}] → ${transcript.answers[index] ?? ''}`,
      ),
    );
  }
  return found;
}

afterEach(async () => {
  await app?.close();
  app = undefined;
});

for (const group of new Set(CASES.map((evalCase) => evalCase.group))) {
  describe(group, () => {
    for (const evalCase of CASES.filter((candidate) => candidate.group === group)) {
      it(evalCase.name, async () => {
        const transcript = await run(evalCase);
        expect(await failures(evalCase, transcript)).toEqual([]);
      });
    }
  });
}
