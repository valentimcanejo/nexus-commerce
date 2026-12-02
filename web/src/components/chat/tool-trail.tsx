import { cn } from '@/lib/utils';

interface ToolTrailProps {
  tools: string[];
  // While the answer is pending and has no text yet, the last tool is still running.
  running?: boolean;
}

const STEPS: Record<string, { running: string; done: string }> = {
  get_order: { running: 'Consultando o pedido…', done: 'Consultou o pedido' },
  search_knowledge: { running: 'Buscando nas políticas…', done: 'Buscou nas políticas' },
  request_cancellation: {
    running: 'Verificando o cancelamento…',
    done: 'Verificou o cancelamento',
  },
};

function stepLabel(tool: string, running: boolean): string {
  const step = STEPS[tool];
  if (step) return running ? step.running : step.done;
  return running ? 'Consultando…' : 'Consultou o sistema';
}

// The tools behind an answer, drawn as the events of a parcel tracking history.
export function ToolTrail({ tools, running = false }: ToolTrailProps) {
  const steps = running && tools.length === 0 ? [null] : tools;
  if (steps.length === 0) return null;

  return (
    <ol aria-label="Etapas da resposta" className="flex flex-col">
      {steps.map((tool, index) => {
        const isRunning = running && index === steps.length - 1;
        return (
          <li
            // Tools can repeat in one answer, so the position is part of the key.
            key={`${String(index)}-${tool ?? 'thinking'}`}
            className="relative flex items-center gap-3 pb-2 pl-0.5 last:pb-0"
          >
            {index < steps.length - 1 && (
              <span aria-hidden className="absolute top-3.5 bottom-0 left-[6.5px] w-px bg-border" />
            )}
            <span
              aria-hidden
              className={cn(
                'relative size-2.5 shrink-0 rounded-full',
                isRunning
                  ? 'bg-primary ring-4 ring-primary/20 motion-safe:animate-pulse'
                  : 'bg-muted-foreground/70',
              )}
            />
            <span
              className={cn(
                'text-sm font-medium font-stretch-condensed',
                isRunning ? 'text-foreground' : 'text-muted-foreground',
              )}
            >
              {tool ? stepLabel(tool, isRunning) : 'Consultando…'}
            </span>
          </li>
        );
      })}
    </ol>
  );
}
