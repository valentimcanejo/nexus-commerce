import { CircleAlert, RotateCw } from 'lucide-react';
import { Alert, AlertAction, AlertDescription, AlertTitle } from '@/components/ui/alert';
import { Button } from '@/components/ui/button';
import type { ChatError } from '@/lib/chat-api';
import { ShortCode } from './short-code';

interface ChatErrorAlertProps {
  error: ChatError;
  onRetry: () => void;
}

export function ChatErrorAlert({ error, onRetry }: ChatErrorAlertProps) {
  return (
    <Alert variant="destructive">
      <CircleAlert aria-hidden />
      <AlertTitle>Sua última mensagem não foi respondida</AlertTitle>
      <AlertDescription>
        <p>{error.message}</p>
        <ShortCode label="Código da resposta" id={error.traceId} />
      </AlertDescription>
      {error.retryable && (
        <AlertAction>
          <Button size="sm" variant="outline" onClick={onRetry}>
            <RotateCw aria-hidden />
            Tentar de novo
          </Button>
        </AlertAction>
      )}
    </Alert>
  );
}
