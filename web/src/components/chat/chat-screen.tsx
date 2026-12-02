import { SquarePen } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { useChat } from '@/hooks/use-chat';
import type { Customer } from '@/lib/customers';
import { ChatErrorAlert } from './chat-error-alert';
import { Composer } from './composer';
import { CustomerSelect } from './customer-select';
import { MessageList } from './message-list';
import { ShortCode } from './short-code';
import { Suggestions } from './suggestions';

interface ChatScreenProps {
  customer: Customer;
  onCustomerChange: (customer: Customer) => void;
}

export function ChatScreen({ customer, onCustomerChange }: ChatScreenProps) {
  const chat = useChat(customer.token);
  const isEmpty = chat.messages.length === 0 && !chat.pending;

  return (
    <div className="flex h-dvh flex-col bg-background text-foreground">
      <header className="border-b border-border">
        <div className="mx-auto flex max-w-3xl flex-wrap items-center gap-3 px-4 py-3">
          <h1 className="mr-auto text-lg font-semibold tracking-tight font-stretch-condensed">
            Nexus Commerce <span className="font-normal text-muted-foreground">Atendimento</span>
          </h1>
          <CustomerSelect customer={customer} onChange={onCustomerChange} />
          <Button variant="outline" onClick={chat.reset} disabled={isEmpty}>
            <SquarePen aria-hidden />
            Nova conversa
          </Button>
        </div>
      </header>

      <main className="flex-1 overflow-y-auto">
        <div className="mx-auto max-w-3xl px-4 py-8">
          {isEmpty ? (
            <div className="flex flex-col gap-8 pt-6 sm:pt-12">
              <div className="flex flex-col gap-3">
                <h2 className="text-5xl leading-none font-semibold tracking-tight font-stretch-extra-condensed sm:text-7xl">
                  Olá, {customer.name.split(' ')[0]}.
                </h2>
                <p className="max-w-[52ch] text-muted-foreground">
                  Pergunte sobre o status de um pedido, prazos de entrega, trocas, devoluções ou
                  cancelamentos. {customer.orders} na sua conta.
                </p>
              </div>
              <Suggestions items={customer.suggestions} onPick={chat.send} />
            </div>
          ) : (
            <div className="flex flex-col gap-6">
              {/* Same id as the backend session: one conversation, many answers. */}
              <ShortCode label="Código do atendimento" id={chat.sessionId} />
              <MessageList messages={chat.messages} pending={chat.pending} draft={chat.draft} />
            </div>
          )}
        </div>
      </main>

      <footer className="border-t border-border bg-card">
        <div className="mx-auto flex max-w-3xl flex-col gap-3 px-4 py-3">
          {chat.error && <ChatErrorAlert error={chat.error} onRetry={chat.retry} />}
          <Composer disabled={chat.pending} onSend={chat.send} />
        </div>
      </footer>
    </div>
  );
}
