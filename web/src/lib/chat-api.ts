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

interface SendMessageInput {
  token: string;
  sessionId: string;
  message: string;
}

export async function sendMessage({ token, sessionId, message }: SendMessageInput) {
  let response: Response;
  try {
    response = await fetch(`${API_BASE_URL}/chat`, {
      method: 'POST',
      headers: { Authorization: `Bearer ${token}`, 'Content-Type': 'application/json' },
      body: JSON.stringify({ sessionId, message }),
    });
  } catch {
    throw new ChatError('network', ERROR_MESSAGES.network);
  }

  const traceId = response.headers.get('X-Trace-Id');
  if (!response.ok) throw await toChatError(response, traceId);

  const body = (await response.json()) as { answer: string; citations: Citation[] };
  return { answer: body.answer, citations: body.citations, traceId } satisfies ChatReply;
}

async function toChatError(response: Response, traceId: string | null): Promise<ChatError> {
  // The backend's 503 message is written for the customer, so it is shown as is.
  if (response.status === 503) {
    return new ChatError('unavailable', await messageFrom(response), traceId);
  }
  if (response.status === 401) {
    return new ChatError('unauthorized', ERROR_MESSAGES.unauthorized, traceId);
  }
  if (response.status === 400) return new ChatError('invalid', ERROR_MESSAGES.invalid, traceId);
  // A gateway (the dev proxy, a load balancer) answers these when the API itself is unreachable.
  if (response.status === 502 || response.status === 504) {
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
