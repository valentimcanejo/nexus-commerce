import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, expect, it, vi } from 'vitest';
import { App } from './App';
import { sendMessage } from '@/lib/chat-api';

vi.mock('@/lib/chat-api', async (importOriginal) => ({
  ...(await importOriginal<typeof import('@/lib/chat-api')>()),
  sendMessage: vi.fn(),
}));

afterEach(() => {
  vi.mocked(sendMessage).mockReset();
});

it('sends a question and shows the grounded answer with its sources', async () => {
  vi.mocked(sendMessage).mockResolvedValue({
    answer: 'Eletrônicos podem ser devolvidos em até 7 dias.',
    citations: [
      { source: 'devolucoes.md', title: 'Política de Devoluções', section: 'Eletrônicos' },
    ],
    traceId: 'trace-1',
  });
  render(<App />);

  await userEvent.type(
    screen.getByRole('textbox', { name: 'Mensagem' }),
    'Qual é a política de devolução de eletrônicos?{Enter}',
  );

  expect(await screen.findByText('Eletrônicos podem ser devolvidos em até 7 dias.')).toBeDefined();
  expect(screen.getByText('Qual é a política de devolução de eletrônicos?')).toBeDefined();
  expect(screen.getByRole('list', { name: 'Fontes consultadas' }).textContent).toContain(
    'Política de Devoluções',
  );
});
