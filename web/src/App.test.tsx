import { render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { App } from './App';
import { ChatError, sendMessage } from '@/lib/chat-api';

vi.mock('@/lib/chat-api', async (importOriginal) => ({
  ...(await importOriginal<typeof import('@/lib/chat-api')>()),
  sendMessage: vi.fn(),
}));

const sendMessageMock = vi.mocked(sendMessage);

function lastCall() {
  const call = sendMessageMock.mock.calls.at(-1);
  if (!call) throw new Error('sendMessage was not called');
  return call[0];
}

async function ask(text: string) {
  await userEvent.type(screen.getByRole('textbox', { name: 'Mensagem' }), `${text}{Enter}`);
  await screen.findByText(`Resposta para: ${text}`);
}

describe('App', () => {
  beforeEach(() => {
    sendMessageMock.mockImplementation(({ message }) =>
      Promise.resolve({ answer: `Resposta para: ${message}`, citations: [], traceId: 'trace-1' }),
    );
  });

  afterEach(() => {
    sendMessageMock.mockReset();
  });

  it('sends a question and shows the grounded answer with its sources', async () => {
    sendMessageMock.mockResolvedValueOnce({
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

    expect(
      await screen.findByText('Eletrônicos podem ser devolvidos em até 7 dias.'),
    ).toBeDefined();
    expect(screen.getByRole('list', { name: 'Fontes consultadas' }).textContent).toContain(
      'Política de Devoluções',
    );
  });

  it('shows why an answer failed and gets it on retry, without repeating the question', async () => {
    sendMessageMock.mockRejectedValueOnce(
      new ChatError('unavailable', 'O assistente está indisponível.', 'trace-err'),
    );
    render(<App />);

    await userEvent.type(
      screen.getByRole('textbox', { name: 'Mensagem' }),
      'Qual o status do pedido 12345?{Enter}',
    );
    expect((await screen.findByRole('alert')).textContent).toContain(
      'O assistente está indisponível.',
    );

    await userEvent.click(screen.getByRole('button', { name: 'Tentar de novo' }));

    expect(await screen.findByText('Resposta para: Qual o status do pedido 12345?')).toBeDefined();
    expect(screen.queryByRole('alert')).toBeNull();
    expect(screen.getAllByText('Qual o status do pedido 12345?')).toHaveLength(1);
  });

  it('sends a suggested question with one click', async () => {
    render(<App />);
    const suggestions = screen.getByRole('list', { name: 'Sugestões de perguntas' });

    await userEvent.click(within(suggestions).getByText('Qual o status do pedido 12345?'));

    expect(await screen.findByText('Resposta para: Qual o status do pedido 12345?')).toBeDefined();
    expect(screen.queryByRole('list', { name: 'Sugestões de perguntas' })).toBeNull();
  });

  it('switching customer uses the other token and starts a new conversation', async () => {
    render(<App />);
    await ask('Qual o status do pedido 12345?');
    const anaSession = lastCall().sessionId;

    await userEvent.click(screen.getByRole('combobox', { name: 'Cliente simulado' }));
    await userEvent.click(screen.getByRole('option', { name: /Bruno Lima/ }));

    expect(screen.queryByText('Resposta para: Qual o status do pedido 12345?')).toBeNull();
    await ask('Qual o status do pedido 54321?');
    expect(lastCall().token).toBe('tok_bruno');
    expect(lastCall().sessionId).not.toBe(anaSession);
  });

  it('shows one conversation code that only changes with a new conversation', async () => {
    render(<App />);

    await ask('Qual o status do pedido 12345?');
    const session = lastCall().sessionId;
    await ask('E qual a previsão de entrega dele?');

    expect(screen.getByText(`Código do atendimento ${session.slice(0, 8)}`)).toBeDefined();
    expect(lastCall().sessionId).toBe(session);

    await userEvent.click(screen.getByRole('button', { name: 'Nova conversa' }));
    await ask('Qual o status do pedido 12346?');

    expect(screen.queryByText(`Código do atendimento ${session.slice(0, 8)}`)).toBeNull();
    expect(
      screen.getByText(`Código do atendimento ${lastCall().sessionId.slice(0, 8)}`),
    ).toBeDefined();
  });

  it('starts a new conversation on demand', async () => {
    render(<App />);
    const newConversation = screen.getByRole('button', { name: 'Nova conversa' });
    expect((newConversation as HTMLButtonElement).disabled).toBe(true);

    await ask('Qual o status do pedido 12345?');
    const firstSession = lastCall().sessionId;
    await userEvent.click(newConversation);

    expect(screen.getByRole('list', { name: 'Sugestões de perguntas' })).toBeDefined();
    await ask('E qual a previsão de entrega dele?');
    expect(lastCall().sessionId).not.toBe(firstSession);
  });
});
