import { useEffect, useRef } from 'react';
import type { ChatDraft, ChatMessage } from '@/hooks/use-chat';
import { CitationList } from './citation-list';
import { MarkdownText } from './markdown-text';
import { ShortCode } from './short-code';
import { ToolTrail } from './tool-trail';

interface MessageListProps {
  messages: ChatMessage[];
  pending: boolean;
  draft?: ChatDraft | null;
}

const LABEL = 'rounded-lg border border-border bg-card shadow-[0_1px_0_var(--border)]';

export function MessageList({ messages, pending, draft }: MessageListProps) {
  const endRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    endRef.current?.scrollIntoView({ block: 'end' });
  }, [messages.length, pending, draft?.text, draft?.tools.length]);

  return (
    // Busy while an answer is written, so screen readers announce it once, whole.
    <div
      role="log"
      aria-live="polite"
      aria-busy={pending}
      aria-label="Conversa"
      className="flex flex-col gap-8"
    >
      {messages.map((message) =>
        message.role === 'user' ? (
          <p
            key={message.id}
            className="max-w-[85%] self-end rounded-lg rounded-br-sm bg-primary px-4 py-2.5 whitespace-pre-wrap text-primary-foreground"
          >
            {message.text}
          </p>
        ) : (
          <div key={message.id} className="flex max-w-[68ch] flex-col gap-3">
            <ToolTrail tools={message.tools} />
            <div className={LABEL}>
              <div className="px-5 py-4">
                <MarkdownText>{message.text}</MarkdownText>
              </div>
              {(message.citations.length > 0 || message.traceId) && (
                <div className="perforation flex flex-wrap items-end justify-between gap-x-6 gap-y-2 px-5 py-3">
                  <CitationList citations={message.citations} />
                  <span className="ml-auto">
                    <ShortCode label="Código da resposta" id={message.traceId} />
                  </span>
                </div>
              )}
            </div>
          </div>
        ),
      )}
      {pending && (
        <div className="flex max-w-[68ch] flex-col gap-3">
          <ToolTrail tools={draft?.tools ?? []} running={!draft?.text} />
          {draft?.text && (
            <div className={LABEL}>
              <div className="px-5 py-4">
                <MarkdownText>{draft.text}</MarkdownText>
              </div>
            </div>
          )}
        </div>
      )}
      <div ref={endRef} />
    </div>
  );
}
