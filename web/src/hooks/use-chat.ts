import { useCallback, useRef, useState } from 'react';
import { ChatError, type Citation, sendMessage } from '@/lib/chat-api';

export interface ChatMessage {
  id: string;
  role: 'user' | 'assistant';
  text: string;
  citations: Citation[];
  traceId: string | null;
}

interface FailedSend {
  error: ChatError;
  text: string;
}

function userMessage(text: string): ChatMessage {
  return { id: crypto.randomUUID(), role: 'user', text, citations: [], traceId: null };
}

export function useChat(token: string) {
  const [sessionId, setSessionId] = useState(() => crypto.randomUUID());
  const [messages, setMessages] = useState<ChatMessage[]>([]);
  const [pending, setPending] = useState(false);
  const [failed, setFailed] = useState<FailedSend | null>(null);
  // A reply that arrives after "nova conversa" belongs to the old session and must be dropped.
  const currentSession = useRef(sessionId);

  const request = useCallback(
    async (text: string) => {
      const requestSession = currentSession.current;
      setPending(true);
      setFailed(null);
      try {
        const reply = await sendMessage({ token, sessionId: requestSession, message: text });
        if (requestSession !== currentSession.current) return;
        setMessages((current) => [
          ...current,
          {
            id: crypto.randomUUID(),
            role: 'assistant',
            text: reply.answer,
            citations: reply.citations,
            traceId: reply.traceId,
          },
        ]);
      } catch (error) {
        if (requestSession !== currentSession.current) return;
        const chatError =
          error instanceof ChatError ? error : new ChatError('server', 'Algo deu errado.');
        setFailed({ error: chatError, text });
      } finally {
        if (requestSession === currentSession.current) setPending(false);
      }
    },
    [token],
  );

  const send = useCallback(
    (input: string) => {
      const text = input.trim();
      if (!text || pending) return;
      setMessages((current) => [...current, userMessage(text)]);
      void request(text);
    },
    [pending, request],
  );

  // The failed message is already on screen, so retrying sends it again without repeating it.
  const retry = useCallback(() => {
    if (!failed || pending) return;
    void request(failed.text);
  }, [failed, pending, request]);

  const reset = useCallback(() => {
    const next = crypto.randomUUID();
    currentSession.current = next;
    setSessionId(next);
    setMessages([]);
    setPending(false);
    setFailed(null);
  }, []);

  return { sessionId, messages, pending, error: failed?.error ?? null, send, retry, reset };
}
