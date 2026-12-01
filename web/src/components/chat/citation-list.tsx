import { FileText } from 'lucide-react';
import type { Citation } from '@/lib/chat-api';

export function CitationList({ citations }: { citations: Citation[] }) {
  if (citations.length === 0) return null;

  return (
    <ul aria-label="Fontes consultadas" className="mt-3 flex flex-wrap gap-2">
      {citations.map((citation) => (
        <li
          key={`${citation.source}#${citation.section}`}
          title={citation.source}
          className="flex max-w-full items-start gap-1.5 rounded-md border border-border bg-muted/50 px-2 py-1 text-xs leading-snug"
        >
          <FileText aria-hidden className="mt-px size-3.5 shrink-0 text-primary" />
          <span>
            <span className="font-medium text-foreground">{citation.title}</span>
            <span className="text-muted-foreground">, {citation.section}</span>
          </span>
        </li>
      ))}
    </ul>
  );
}
