// The trace id ties an answer to the server logs; the short form is enough to search them.
export function TraceCode({ traceId }: { traceId: string | null }) {
  if (!traceId) return null;

  return (
    <span className="text-xs text-muted-foreground" title={traceId}>
      Código de atendimento {traceId.slice(0, 8)}
    </span>
  );
}
