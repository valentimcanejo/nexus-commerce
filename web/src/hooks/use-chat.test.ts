import { act, renderHook, waitFor } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { ChatError, type ChatReply, sendMessage, type StreamEvent } from '@/lib/chat-api';
import { useChat } from './use-chat';

vi.mock('@/lib/chat-api', async (importOriginal) => ({
  ...(await importOriginal<typeof import('@/lib/chat-api')>()),
  sendMessage: vi.fn(),
}));

const sendMessageMock = vi.mocked(sendMessage);

function reply(answer: string): ChatReply {
  return { answer, citations: [], traceId: 'trace-1' };
}

function deferred<T>() {
  let resolve: (value: T) => void = () => undefined;
  const promise = new Promise<T>((done) => {
    resolve = done;
  });
  return { promise, resolve };
}

// Lets a test push stream events and then finish the reply, as the server would.
function streamingReply() {
  let settle: { resolve: (reply: ChatReply) => void; reject: (error: Error) => void } | undefined;
  const answer = new Promise<ChatReply>((resolve, reject) => {
    settle = { resolve, reject };
  });
  let emit: (event: StreamEvent) => void = () => undefined;
  sendMessageMock.mockImplementation(({ onEvent }) => {
    emit = (event) => onEvent?.(event);
    return answer;
  });
  return {
    emit: (event: StreamEvent) => {
      act(() => {
        emit(event);
      });
    },
    finish: async (reply: ChatReply) => {
      await act(async () => {
        settle?.resolve(reply);
        await answer;
      });
    },
    fail: async (error: Error) => {
      await act(async () => {
        settle?.reject(error);
        await answer.catch(() => undefined);
      });
    },
  };
}

describe('useChat', () => {
  afterEach(() => {
    sendMessageMock.mockReset();
  });

  it('shows the user message right away and the answer when it arrives', async () => {
    const answer = deferred<ChatReply>();
    sendMessageMock.mockReturnValue(answer.promise);
    const { result } = renderHook(() => useChat('tok_ana'));

    act(() => {
      result.current.send('  Qual o status do pedido 12345?  ');
    });

    expect(result.current.pending).toBe(true);
    expect(result.current.messages).toMatchObject([
      { role: 'user', text: 'Qual o status do pedido 12345?' },
    ]);

    await act(async () => {
      answer.resolve({
        answer: 'Está atrasado.',
        citations: [{ source: 'entregas.md', title: 'Entregas', section: 'Atrasos' }],
        traceId: 'trace-1',
      });
      await answer.promise;
    });

    expect(result.current.pending).toBe(false);
    expect(result.current.messages[1]).toMatchObject({
      role: 'assistant',
      text: 'Está atrasado.',
      citations: [{ source: 'entregas.md' }],
      traceId: 'trace-1',
    });
  });

  it('sends the token and keeps the same session across messages', async () => {
    sendMessageMock.mockResolvedValue(reply('Ok'));
    const { result } = renderHook(() => useChat('tok_ana'));

    act(() => {
      result.current.send('Qual o status do pedido 12345?');
    });
    await waitFor(() => {
      expect(result.current.pending).toBe(false);
    });
    act(() => {
      result.current.send('E qual a previsão de entrega dele?');
    });
    await waitFor(() => {
      expect(result.current.pending).toBe(false);
    });

    const sessions = sendMessageMock.mock.calls.map(([input]) => input.sessionId);
    expect(sessions).toEqual([result.current.sessionId, result.current.sessionId]);
    expect(sendMessageMock.mock.calls[0]?.[0].token).toBe('tok_ana');
  });

  it('ignores empty messages and new messages while waiting for an answer', () => {
    sendMessageMock.mockReturnValue(new Promise(() => undefined));
    const { result } = renderHook(() => useChat('tok_ana'));

    act(() => {
      result.current.send('   ');
    });
    act(() => {
      result.current.send('Primeira');
    });
    act(() => {
      result.current.send('Segunda');
    });

    expect(sendMessageMock).toHaveBeenCalledTimes(1);
    expect(result.current.messages).toHaveLength(1);
  });

  it('keeps the message on screen when sending fails and retries it without repeating it', async () => {
    sendMessageMock.mockRejectedValueOnce(
      new ChatError('unavailable', 'O assistente está indisponível.'),
    );
    sendMessageMock.mockResolvedValueOnce(reply('Está atrasado.'));
    const { result } = renderHook(() => useChat('tok_ana'));

    act(() => {
      result.current.send('Qual o status do pedido 12345?');
    });
    await waitFor(() => {
      expect(result.current.error?.kind).toBe('unavailable');
    });
    expect(result.current.messages).toHaveLength(1);

    act(() => {
      result.current.retry();
    });
    await waitFor(() => {
      expect(result.current.messages).toHaveLength(2);
    });

    expect(result.current.error).toBeNull();
    expect(sendMessageMock.mock.calls.map(([input]) => input.message)).toEqual([
      'Qual o status do pedido 12345?',
      'Qual o status do pedido 12345?',
    ]);
  });

  it('starts a new session on reset and drops a late answer from the old one', async () => {
    const late = deferred<ChatReply>();
    sendMessageMock.mockReturnValue(late.promise);
    const { result } = renderHook(() => useChat('tok_ana'));
    const firstSession = result.current.sessionId;

    act(() => {
      result.current.send('Qual o status do pedido 12345?');
    });
    act(() => {
      result.current.reset();
    });
    await act(async () => {
      late.resolve(reply('Resposta antiga'));
      await late.promise;
    });

    expect(result.current.sessionId).not.toBe(firstSession);
    expect(result.current.messages).toEqual([]);
    expect(result.current.pending).toBe(false);
  });

  it('builds the answer as it is written and replaces it with the final reply', async () => {
    const stream = streamingReply();
    const { result } = renderHook(() => useChat('tok_ana'));

    act(() => {
      result.current.send('Qual o status do pedido 12345?');
    });
    expect(result.current.draft).toBeNull();

    stream.emit({ type: 'tool', name: 'get_order' });
    expect(result.current.draft).toEqual({ text: '', tools: ['get_order'] });

    stream.emit({ type: 'token', text: 'Está ' });
    stream.emit({ type: 'token', text: 'atrasado.' });
    expect(result.current.draft?.text).toBe('Está atrasado.');
    expect(result.current.messages).toHaveLength(1);

    await stream.finish(reply('Está atrasado.'));

    expect(result.current.draft).toBeNull();
    expect(result.current.messages[1]).toMatchObject({ role: 'assistant', text: 'Está atrasado.' });
  });

  it('keeps the tools used in each answer, in order, after it arrives', async () => {
    const stream = streamingReply();
    const { result } = renderHook(() => useChat('tok_ana'));

    act(() => {
      result.current.send('Quero cancelar o pedido 12345.');
    });
    stream.emit({ type: 'tool', name: 'get_order' });
    stream.emit({ type: 'tool', name: 'request_cancellation' });
    expect(result.current.draft?.tools).toEqual(['get_order', 'request_cancellation']);

    await stream.finish(reply('Confirma o cancelamento?'));

    expect(result.current.messages[1]?.tools).toEqual(['get_order', 'request_cancellation']);
  });

  it('starts each answer without the tools of the previous one', async () => {
    const first = streamingReply();
    const { result } = renderHook(() => useChat('tok_ana'));
    act(() => {
      result.current.send('Qual o status do pedido 12345?');
    });
    first.emit({ type: 'tool', name: 'get_order' });
    await first.finish(reply('Está atrasado.'));

    sendMessageMock.mockResolvedValueOnce(reply('Olá!'));
    act(() => {
      result.current.send('Oi');
    });
    await waitFor(() => {
      expect(result.current.messages).toHaveLength(4);
    });

    expect(result.current.messages[3]?.tools).toEqual([]);
  });

  it('drops text written before a tool call, since it was not the answer', () => {
    const stream = streamingReply();
    const { result } = renderHook(() => useChat('tok_ana'));

    act(() => {
      result.current.send('Qual o status do pedido 12345?');
    });
    stream.emit({ type: 'token', text: 'Vou consultar.' });
    stream.emit({ type: 'tool', name: 'get_order' });

    expect(result.current.draft).toEqual({ text: '', tools: ['get_order'] });
  });

  it('discards a partial answer when the stream fails', async () => {
    const stream = streamingReply();
    const { result } = renderHook(() => useChat('tok_ana'));

    act(() => {
      result.current.send('Qual o status do pedido 12345?');
    });
    stream.emit({ type: 'token', text: 'Está ' });
    await stream.fail(new ChatError('unavailable', 'O assistente está indisponível.'));

    expect(result.current.error?.kind).toBe('unavailable');
    expect(result.current.draft).toBeNull();
    expect(result.current.messages).toHaveLength(1);
  });

  it('ignores stream events from a session left behind by reset', () => {
    const stream = streamingReply();
    const { result } = renderHook(() => useChat('tok_ana'));

    act(() => {
      result.current.send('Qual o status do pedido 12345?');
    });
    act(() => {
      result.current.reset();
    });
    stream.emit({ type: 'token', text: 'Resposta antiga' });

    expect(result.current.draft).toBeNull();
  });
});
