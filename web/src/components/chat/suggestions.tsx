interface SuggestionsProps {
  items: string[];
  onPick: (text: string) => void;
}

export function Suggestions({ items, onPick }: SuggestionsProps) {
  return (
    <ul aria-label="Sugestões de perguntas" className="flex flex-col items-start gap-2">
      {items.map((item) => (
        <li key={item}>
          <button
            type="button"
            onClick={() => {
              onPick(item);
            }}
            className="rounded-lg border border-border px-3 py-2 text-left text-sm transition-colors hover:border-primary/40 hover:bg-primary/5 focus-visible:ring-3 focus-visible:ring-ring/50 focus-visible:outline-none"
          >
            {item}
          </button>
        </li>
      ))}
    </ul>
  );
}
