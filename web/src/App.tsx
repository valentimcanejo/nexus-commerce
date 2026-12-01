import { Composer } from '@/components/chat/composer';
import { MessageList } from '@/components/chat/message-list';
import { useChat } from '@/hooks/use-chat';

// Fixed customer until the selector arrives in the next step.
const TOKEN = 'tok_ana';

export function App() {
  const chat = useChat(TOKEN);

  return (
    <div className="flex h-dvh flex-col bg-background text-foreground">
      <header className="border-b border-border">
        <div className="mx-auto flex max-w-3xl items-center px-4 py-3">
          <h1 className="text-base font-semibold">
            Nexus Commerce <span className="font-normal text-muted-foreground">Atendimento</span>
          </h1>
        </div>
      </header>

      <main className="flex-1 overflow-y-auto">
        <div className="mx-auto max-w-3xl px-4 py-6">
          {chat.messages.length === 0 && !chat.pending ? (
            <p className="text-muted-foreground">
              Pergunte sobre o status de um pedido, prazos de entrega, trocas, devoluções ou
              cancelamentos.
            </p>
          ) : (
            <MessageList messages={chat.messages} pending={chat.pending} />
          )}
        </div>
      </main>

      <footer className="border-t border-border bg-muted/30">
        <div className="mx-auto max-w-3xl px-4 py-3">
          <Composer disabled={chat.pending} onSend={chat.send} />
        </div>
      </footer>
    </div>
  );
}
