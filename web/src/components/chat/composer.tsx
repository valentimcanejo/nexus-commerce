import { SendHorizontal } from 'lucide-react';
import { type KeyboardEvent, type SubmitEvent, useState } from 'react';
import { Button } from '@/components/ui/button';
import { Textarea } from '@/components/ui/textarea';
import { MAX_MESSAGE_LENGTH } from '@/lib/chat-api';

interface ComposerProps {
  disabled: boolean;
  onSend: (message: string) => void;
}

export function Composer({ disabled, onSend }: ComposerProps) {
  const [text, setText] = useState('');
  const canSend = !disabled && text.trim().length > 0;

  function submit(event?: SubmitEvent) {
    event?.preventDefault();
    if (!canSend) return;
    onSend(text);
    setText('');
  }

  // Enter sends, Shift+Enter breaks the line, as in most chat apps.
  function handleKeyDown(event: KeyboardEvent<HTMLTextAreaElement>) {
    if (event.key === 'Enter' && !event.shiftKey && !event.nativeEvent.isComposing) {
      event.preventDefault();
      submit();
    }
  }

  return (
    <form onSubmit={submit} className="flex items-end gap-2">
      <Textarea
        aria-label="Mensagem"
        placeholder="Escreva sua dúvida sobre pedidos, entregas, trocas ou cancelamentos"
        value={text}
        maxLength={MAX_MESSAGE_LENGTH}
        rows={1}
        onChange={(event) => {
          setText(event.target.value);
        }}
        onKeyDown={handleKeyDown}
        className="max-h-40 min-h-11 resize-none bg-background"
      />
      <Button
        type="submit"
        size="icon-lg"
        className="size-11"
        disabled={!canSend}
        aria-label="Enviar"
      >
        <SendHorizontal aria-hidden />
      </Button>
    </form>
  );
}
