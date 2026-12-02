import { useEffect, useRef } from 'react';
import type { ChatMessage } from '@/hooks/use-chat';
import { CitationList } from './citation-list';
import { MarkdownText } from './markdown-text';
import { ShortCode } from './short-code';

interface MessageListProps {
  messages: ChatMessage[];
  pending: boolean;
}

export function MessageList({ messages, pending }: MessageListProps) {
  const endRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    endRef.current?.scrollIntoView({ block: 'end' });
  }, [messages.length, pending]);

  return (
    <div role="log" aria-live="polite" aria-label="Conversa" className="flex flex-col gap-6">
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
      {pending && (
        <p className="text-sm text-muted-foreground motion-safe:animate-pulse">Consultando…</p>
      )}
      <div ref={endRef} />
    </div>
  );
}
