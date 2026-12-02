export const API_BASE_URL = '/api';
export const MAX_MESSAGE_LENGTH = 2000;

export interface Citation {
  source: string;
  title: string;
  section: string;
}

export interface ChatReply {
  answer: string;
  citations: Citation[];
  traceId: string | null;
}

export type ChatErrorKind = 'unavailable' | 'unauthorized' | 'invalid' | 'server' | 'network';

const ERROR_MESSAGES: Record<Exclude<ChatErrorKind, 'unavailable'>, string> = {
  unauthorized: 'Sua sessão não foi reconhecida. Recarregue a página e tente de novo.',
  invalid: 'Não foi possível enviar essa mensagem. Revise o texto e tente de novo.',
  server: 'Algo deu errado do nosso lado. Tente de novo em instantes.',
  network: 'Não foi possível falar com o servidor. Verifique sua conexão.',
};

export class ChatError extends Error {
  readonly kind: ChatErrorKind;
  readonly traceId: string | null;

  constructor(kind: ChatErrorKind, message: string, traceId: string | null = null) {
    super(message);
    this.name = 'ChatError';
    this.kind = kind;
    this.traceId = traceId;
  }

  get retryable(): boolean {
    return this.kind === 'unavailable' || this.kind === 'server' || this.kind === 'network';
  }
}

// Progress of an answer being written: a tool event means the text so far was not the answer.
export type StreamEvent = { type: 'tool'; name: string } | { type: 'token'; text: string };

interface SendMessageInput {
  token: string;
  sessionId: string;
  message: string;
  onEvent?: (event: StreamEvent) => void;
}

export async function sendMessage({ token, sessionId, message, onEvent }: SendMessageInput) {
  let response: Response;
  try {
    response = await fetch(`${API_BASE_URL}/chat/stream`, {
      method: 'POST',
      headers: { Authorization: `Bearer ${token}`, 'Content-Type': 'application/json' },
      body: JSON.stringify({ sessionId, message }),
    });
  } catch {
    throw new ChatError('network', ERROR_MESSAGES.network);
  }

  const traceId = response.headers.get('X-Trace-Id');
  if (!response.ok) {
    throw toChatError(response.status, await messageFrom(response), traceId);
  }
  if (!response.body) throw new ChatError('network', ERROR_MESSAGES.network, traceId);

  try {
    for await (const { event, data } of readEvents(response.body)) {
      if (event === 'tool') onEvent?.({ type: 'tool', name: String(data.name) });
      if (event === 'token') onEvent?.({ type: 'token', text: String(data.text) });
      if (event === 'error') {
        throw toChatError(Number(data.statusCode), String(data.message), traceId);
      }
      if (event === 'done') {
        const { answer, citations } = data as { answer: string; citations: Citation[] };
        return { answer, citations, traceId } satisfies ChatReply;
      }
    }
  } catch (error) {
    if (error instanceof ChatError) throw error;
  }
  // The connection dropped before the answer was complete.
  throw new ChatError('network', ERROR_MESSAGES.network, traceId);
}

async function* readEvents(body: ReadableStream<Uint8Array>) {
  const reader = body.getReader();
  const decoder = new TextDecoder();
  let buffer = '';
  for (;;) {
    const { done, value } = await reader.read();
    if (done) return;
    // An event, or a multi-byte character, can arrive split across chunks: only complete blocks
    // (ending in a blank line) are parsed.
    const blocks = (buffer + decoder.decode(value, { stream: true })).split('\n\n');
    buffer = blocks.pop() ?? '';
    for (const block of blocks) yield parseEvent(block);
  }
}

function parseEvent(block: string) {
  const fields = new Map(
    block.split('\n').map((line) => {
      const separator = line.indexOf(': ');
      return [line.slice(0, separator), line.slice(separator + 2)] as const;
    }),
  );
  return {
    event: fields.get('event') ?? '',
    data: JSON.parse(fields.get('data') ?? '{}') as Record<string, unknown>,
  };
}

function toChatError(status: number, message: string, traceId: string | null): ChatError {
  // The backend's 503 message is written for the customer, so it is shown as is.
  if (status === 503) return new ChatError('unavailable', message, traceId);
  if (status === 401) return new ChatError('unauthorized', ERROR_MESSAGES.unauthorized, traceId);
  if (status === 400) return new ChatError('invalid', ERROR_MESSAGES.invalid, traceId);
  // A gateway (the dev proxy, a load balancer) answers these when the API itself is unreachable.
  if (status === 502 || status === 504) {
    return new ChatError('network', ERROR_MESSAGES.network, traceId);
  }
  return new ChatError('server', ERROR_MESSAGES.server, traceId);
}

async function messageFrom(response: Response): Promise<string> {
  try {
    const body = (await response.json()) as { message?: unknown };
    if (typeof body.message === 'string') return body.message;
  } catch {
    // Not JSON: fall through to the generic text.
  }
  return ERROR_MESSAGES.server;
}
