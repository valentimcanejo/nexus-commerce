import { useCallback, useRef, useState } from 'react';
import { ChatError, type Citation, sendMessage, type StreamEvent } from '@/lib/chat-api';

export interface ChatMessage {
  id: string;
  role: 'user' | 'assistant';
  text: string;
  citations: Citation[];
  // Tools the assistant used to write this answer, in the order it called them.
  tools: string[];
  traceId: string | null;
}

// The answer while it is being written, and the tools called so far; the last one may still run.
export interface ChatDraft {
  text: string;
  tools: string[];
}

interface FailedSend {
  error: ChatError;
  text: string;
}

// A tool event means the text so far was the model talking before acting, not the answer.
function nextDraft(draft: ChatDraft | null, event: StreamEvent): ChatDraft {
  const tools = draft?.tools ?? [];
  if (event.type === 'tool') return { text: '', tools: [...tools, event.name] };
  return { text: (draft?.text ?? '') + event.text, tools };
}

function userMessage(text: string): ChatMessage {
  return { id: crypto.randomUUID(), role: 'user', text, citations: [], tools: [], traceId: null };
}

export function useChat(token: string) {
  const [sessionId, setSessionId] = useState(() => crypto.randomUUID());
  const [messages, setMessages] = useState<ChatMessage[]>([]);
  const [pending, setPending] = useState(false);
  const [draft, setDraft] = useState<ChatDraft | null>(null);
  const [failed, setFailed] = useState<FailedSend | null>(null);
  // A reply that arrives after "nova conversa" belongs to the old session and must be dropped.
  const currentSession = useRef(sessionId);

  const request = useCallback(
    async (text: string) => {
      const requestSession = currentSession.current;
      setPending(true);
      setFailed(null);
      const tools: string[] = [];
      try {
        const reply = await sendMessage({
          token,
          sessionId: requestSession,
          message: text,
          onEvent: (event) => {
            if (requestSession !== currentSession.current) return;
            if (event.type === 'tool') tools.push(event.name);
            setDraft((current) => nextDraft(current, event));
          },
        });
        if (requestSession !== currentSession.current) return;
        setMessages((current) => [
          ...current,
          {
            id: crypto.randomUUID(),
            role: 'assistant',
            text: reply.answer,
            citations: reply.citations,
            tools,
            traceId: reply.traceId,
          },
        ]);
      } catch (error) {
        if (requestSession !== currentSession.current) return;
        const chatError =
          error instanceof ChatError ? error : new ChatError('server', 'Algo deu errado.');
        setFailed({ error: chatError, text });
      } finally {
        if (requestSession === currentSession.current) {
          setPending(false);
          setDraft(null);
        }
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
    setDraft(null);
    setFailed(null);
  }, []);

  return { sessionId, messages, pending, draft, error: failed?.error ?? null, send, retry, reset };
}
