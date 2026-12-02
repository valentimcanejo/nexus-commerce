import { afterEach, describe, expect, it, vi } from 'vitest';
import { ChatError, sendMessage, type StreamEvent } from './chat-api';

const input = { token: 'tok_ana', sessionId: 's1', message: 'Qual o status do pedido 12345?' };

function mockFetch(response: Response | Error) {
  const fetchMock = vi.fn(() =>
    response instanceof Error ? Promise.reject(response) : Promise.resolve(response),
  );
  vi.stubGlobal('fetch', fetchMock);
  return fetchMock;
}

function jsonResponse(status: number, body: unknown, traceId = 'trace-1') {
  return new Response(JSON.stringify(body), {
    status,
    headers: { 'Content-Type': 'application/json', 'X-Trace-Id': traceId },
  });
}

function sseEvent(event: string, data: unknown) {
  return `event: ${event}
data: ${JSON.stringify(data)}

`;
}

// Each chunk arrives separately, like packets on the wire.
function streamResponse(chunks: string[], traceId = 'trace-1') {
  const encoder = new TextEncoder();
  const body = new ReadableStream<Uint8Array>({
    start(controller) {
      for (const chunk of chunks) controller.enqueue(encoder.encode(chunk));
      controller.close();
    },
  });
  return new Response(body, {
    status: 200,
    headers: { 'Content-Type': 'text/event-stream', 'X-Trace-Id': traceId },
  });
}

function doneEvent(answer: string, citations: unknown[] = []) {
  return sseEvent('done', { sessionId: 's1', answer, citations });
}

async function errorOf(promise: Promise<unknown>): Promise<ChatError> {
  const error = await promise.then(
    () => undefined,
    (reason: unknown) => reason,
  );
  expect(error).toBeInstanceOf(ChatError);
  return error as ChatError;
}

describe('sendMessage', () => {
  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it('posts the session and message with the bearer token, never a user id', async () => {
    const fetchMock = mockFetch(streamResponse([doneEvent('Oi')]));

    await sendMessage(input);

    expect(fetchMock).toHaveBeenCalledWith('/api/chat/stream', {
      method: 'POST',
      headers: { Authorization: 'Bearer tok_ana', 'Content-Type': 'application/json' },
      body: JSON.stringify({ sessionId: 's1', message: input.message }),
    });
  });

  it('returns the answer, the citations and the trace id', async () => {
    const citations = [{ source: 'entregas.md', title: 'Entregas', section: 'Atrasos' }];
    mockFetch(streamResponse([doneEvent('Aguarde 2 dias.', citations)]));

    await expect(sendMessage(input)).resolves.toEqual({
      answer: 'Aguarde 2 dias.',
      citations,
      traceId: 'trace-1',
    });
  });

  it('reports the tools used and the answer as it is written, even split across chunks', async () => {
    const stream = [
      sseEvent('tool', { name: 'get_order' }),
      sseEvent('token', { text: 'Está ' }),
      sseEvent('token', { text: 'atrasado, ' }),
      sseEvent('token', { text: 'à espera.' }),
      doneEvent('Está atrasado, à espera.'),
    ].join('');
    const bytes = new TextEncoder().encode(stream);
    // Cut inside events and inside the two bytes of "à", every 7 bytes.
    const chunks = Array.from({ length: Math.ceil(bytes.length / 7) }, (_, index) =>
      bytes.slice(index * 7, index * 7 + 7),
    );
    const body = new ReadableStream<Uint8Array>({
      start(controller) {
        for (const chunk of chunks) controller.enqueue(chunk);
        controller.close();
      },
    });
    mockFetch(new Response(body, { status: 200, headers: { 'X-Trace-Id': 'trace-1' } }));
    const events: StreamEvent[] = [];

    const reply = await sendMessage({ ...input, onEvent: (event) => events.push(event) });

    expect(events).toEqual([
      { type: 'tool', name: 'get_order' },
      { type: 'token', text: 'Está ' },
      { type: 'token', text: 'atrasado, ' },
      { type: 'token', text: 'à espera.' },
    ]);
    expect(reply.answer).toBe('Está atrasado, à espera.');
  });

  it("shows the backend's own message when the stream ends with the assistant unavailable", async () => {
    mockFetch(
      streamResponse([
        sseEvent('error', { statusCode: 503, message: 'O assistente está indisponível.' }),
      ]),
    );

    const error = await errorOf(sendMessage(input));

    expect(error).toMatchObject({
      kind: 'unavailable',
      message: 'O assistente está indisponível.',
      traceId: 'trace-1',
    });
  });

  it('hides internal details when the stream ends with a server error', async () => {
    mockFetch(
      streamResponse([sseEvent('error', { statusCode: 500, message: 'Internal server error' })]),
    );

    const error = await errorOf(sendMessage(input));

    expect(error.kind).toBe('server');
    expect(error.message).not.toContain('Internal');
  });

  it('reports a network error when the stream stops before the answer is complete', async () => {
    mockFetch(streamResponse([sseEvent('token', { text: 'Está ' })]));

    const error = await errorOf(sendMessage(input));

    expect(error).toMatchObject({ kind: 'network', traceId: 'trace-1' });
  });

  it("shows the backend's own message when the assistant is unavailable", async () => {
    mockFetch(jsonResponse(503, { message: 'O assistente está indisponível.', statusCode: 503 }));

    const error = await errorOf(sendMessage(input));

    expect(error).toMatchObject({
      kind: 'unavailable',
      message: 'O assistente está indisponível.',
      traceId: 'trace-1',
    });
    expect(error.retryable).toBe(true);
  });

  it('hides internal details of a server error', async () => {
    mockFetch(jsonResponse(500, { message: 'Internal server error: stack...', statusCode: 500 }));

    const error = await errorOf(sendMessage(input));

    expect(error.kind).toBe('server');
    expect(error.message).not.toContain('stack');
    expect(error.retryable).toBe(true);
  });

  it.each([
    [401, 'unauthorized'],
    [400, 'invalid'],
  ])('maps status %i to a non-retryable %s error', async (status, kind) => {
    mockFetch(jsonResponse(status, { message: 'Unauthorized', statusCode: status }));

    const error = await errorOf(sendMessage(input));

    expect(error.kind).toBe(kind);
    expect(error.retryable).toBe(false);
  });

  it.each([502, 504])(
    'treats a %i from a gateway as the server being unreachable',
    async (status) => {
      mockFetch(new Response('Bad Gateway', { status }));

      const error = await errorOf(sendMessage(input));

      expect(error.kind).toBe('network');
      expect(error.retryable).toBe(true);
    },
  );

  it('reports a network error when the request never reaches the server', async () => {
    mockFetch(new TypeError('Failed to fetch'));

    const error = await errorOf(sendMessage(input));

    expect(error).toMatchObject({ kind: 'network', traceId: null });
    expect(error.retryable).toBe(true);
  });
});
