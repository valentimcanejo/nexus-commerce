interface SuggestionsProps {
  items: string[];
  onPick: (text: string) => void;
}

export function Suggestions({ items, onPick }: SuggestionsProps) {
  return (
    <ul aria-label="Sugestões de perguntas" className="flex flex-col border-t border-border">
      {items.map((item) => (
        <li key={item} className="border-b border-border">
          <button
            type="button"
            onClick={() => {
              onPick(item);
            }}
            className="w-full py-3 text-left transition-colors hover:text-primary focus-visible:text-primary focus-visible:ring-3 focus-visible:ring-ring/50 focus-visible:outline-none"
          >
            {item}
          </button>
        </li>
      ))}
    </ul>
  );
}
