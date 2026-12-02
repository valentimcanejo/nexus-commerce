interface ShortCodeProps {
  label: string;
  id: string | null;
}

// Ids tie the screen to the server logs; the first characters are enough to search them.
export function ShortCode({ label, id }: ShortCodeProps) {
  if (!id) return null;

  return (
    <span className="text-xs text-muted-foreground tabular-nums" title={id}>
      {label} {id.slice(0, 8)}
    </span>
  );
}
