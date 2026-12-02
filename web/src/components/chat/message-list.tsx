import { useEffect, useRef } from 'react';
import type { ChatDraft, ChatMessage } from '@/hooks/use-chat';
import { CitationList } from './citation-list';
import { MarkdownText } from './markdown-text';
import { ShortCode } from './short-code';

interface MessageListProps {
  messages: ChatMessage[];
  pending: boolean;
  draft?: ChatDraft | null;
}

const TOOL_STATUS: Record<string, string> = {
  get_order: 'Consultando o pedido…',
  search_knowledge: 'Buscando nas políticas…',
  request_cancellation: 'Verificando o cancelamento…',
};

function statusOf(draft: ChatDraft | null | undefined): string {
  const tool = draft?.tools.at(-1);
  return (tool && TOOL_STATUS[tool]) ?? 'Consultando…';
}

export function MessageList({ messages, pending, draft }: MessageListProps) {
  const endRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    endRef.current?.scrollIntoView({ block: 'end' });
  }, [messages.length, pending, draft?.text]);

  return (
    // Busy while an answer is written, so screen readers announce it once, whole.
    <div
      role="log"
      aria-live="polite"
      aria-busy={pending}
      aria-label="Conversa"
      className="flex flex-col gap-6"
    >
      {messages.map((message) =>
        message.role === 'user' ? (
          <p
            key={message.id}
            className="max-w-[85%] self-end rounded-2xl rounded-br-sm bg-primary px-4 py-2.5 whitespace-pre-wrap text-primary-foreground"
          >
            {message.text}
          </p>
        ) : (
          <div key={message.id} className="max-w-[65ch]">
            <MarkdownText>{message.text}</MarkdownText>
            <CitationList citations={message.citations} />
            <div className="mt-2">
              <ShortCode label="Código da resposta" id={message.traceId} />
            </div>
          </div>
        ),
      )}
      {pending &&
        (draft?.text ? (
          <div className="max-w-[65ch]">
            <MarkdownText>{draft.text}</MarkdownText>
          </div>
        ) : (
          <p className="text-sm text-muted-foreground motion-safe:animate-pulse">
            {statusOf(draft)}
          </p>
        ))}
      <div ref={endRef} />
    </div>
  );
}
