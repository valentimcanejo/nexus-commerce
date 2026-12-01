import { act, renderHook, waitFor } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { ChatError, type ChatReply, sendMessage } from '@/lib/chat-api';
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
});
