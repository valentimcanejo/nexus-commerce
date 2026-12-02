import { FileText } from 'lucide-react';
import type { Citation } from '@/lib/chat-api';

export function CitationList({ citations }: { citations: Citation[] }) {
  if (citations.length === 0) return null;

  return (
    <ul aria-label="Fontes consultadas" className="flex min-w-0 flex-col gap-1">
      {citations.map((citation) => (
        <li
          key={`${citation.source}#${citation.section}`}
          title={citation.source}
          className="flex items-start gap-2 text-sm leading-snug"
        >
          <FileText aria-hidden className="mt-0.5 size-3.5 shrink-0 text-primary" />
          <span>
            <span className="font-medium text-foreground">{citation.title}</span>
            <span className="text-muted-foreground">, {citation.section}</span>
          </span>
        </li>
      ))}
    </ul>
  );
}
