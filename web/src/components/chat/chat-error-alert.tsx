import { CircleAlert, RotateCw } from 'lucide-react';
import { Alert, AlertAction, AlertDescription, AlertTitle } from '@/components/ui/alert';
import { Button } from '@/components/ui/button';
import type { ChatError } from '@/lib/chat-api';
import { TraceCode } from './trace-code';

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
        <TraceCode traceId={error.traceId} />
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
