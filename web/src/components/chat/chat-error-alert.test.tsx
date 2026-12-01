import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it, vi } from 'vitest';
import { ChatError } from '@/lib/chat-api';
import { ChatErrorAlert } from './chat-error-alert';

describe('ChatErrorAlert', () => {
  it('explains the failure, shows the trace code and offers a retry', async () => {
    const onRetry = vi.fn();
    const error = new ChatError(
      'unavailable',
      'O assistente está indisponível.',
      '3dd43632-dd9d-44d0-80b3-b6c97ae58e3f',
    );
    render(<ChatErrorAlert error={error} onRetry={onRetry} />);

    const alert = screen.getByRole('alert');
    expect(alert.textContent).toContain('O assistente está indisponível.');
    expect(screen.getByText('Código de atendimento 3dd43632').getAttribute('title')).toBe(
      '3dd43632-dd9d-44d0-80b3-b6c97ae58e3f',
    );

    await userEvent.click(screen.getByRole('button', { name: 'Tentar de novo' }));
    expect(onRetry).toHaveBeenCalledOnce();
  });

  it('offers no retry when sending again would fail the same way', () => {
    render(
      <ChatErrorAlert error={new ChatError('invalid', 'Revise o texto.')} onRetry={vi.fn()} />,
    );

    expect(screen.queryByRole('button', { name: 'Tentar de novo' })).toBeNull();
    expect(screen.queryByText(/Código de atendimento/)).toBeNull();
  });
});
