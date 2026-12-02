import { render, screen, within } from '@testing-library/react';
import { describe, expect, it } from 'vitest';
import type { ChatMessage } from '@/hooks/use-chat';
import { MessageList } from './message-list';

const messages: ChatMessage[] = [
  {
    id: '1',
    role: 'user',
    text: 'Meu pedido está atrasado.',
    citations: [],
    tools: [],
    traceId: null,
  },
  {
    id: '2',
    role: 'assistant',
    text: 'Aguarde 2 dias úteis e abra uma reclamação.',
    citations: [
      { source: 'entregas.md', title: 'Política de Entregas', section: 'Atrasos na entrega' },
    ],
    tools: ['search_knowledge'],
    traceId: 'trace-1',
  },
];

describe('MessageList', () => {
  it('shows both sides of the conversation', () => {
    render(<MessageList messages={messages} pending={false} />);

    expect(screen.getByText('Meu pedido está atrasado.')).toBeDefined();
    expect(screen.getByText('Aguarde 2 dias úteis e abra uma reclamação.')).toBeDefined();
  });

  it('lists the policy and section each answer came from', () => {
    render(<MessageList messages={messages} pending={false} />);

    const sources = screen.getByRole('list', { name: 'Fontes consultadas' });
    const [item] = within(sources).getAllByRole('listitem');
    expect(item?.textContent).toBe('Política de Entregas, Atrasos na entrega');
    expect(item?.getAttribute('title')).toBe('entregas.md');
  });

  it('shows the trace code of each answer to match it with the server logs', () => {
    render(<MessageList messages={messages} pending={false} />);

    expect(screen.getByText('Código da resposta trace-1')).toBeDefined();
  });

  it('shows no sources block when the answer has no citations', () => {
    render(<MessageList messages={messages.slice(0, 1)} pending={false} />);

    expect(screen.queryByRole('list', { name: 'Fontes consultadas' })).toBeNull();
  });

  it('shows that the assistant is working on an answer', () => {
    render(<MessageList messages={messages.slice(0, 1)} pending />);

    expect(screen.getByText('Consultando…')).toBeDefined();
  });

  it('says which tool the assistant is waiting on', () => {
    render(
      <MessageList
        messages={messages.slice(0, 1)}
        pending
        draft={{ text: '', tools: ['get_order'] }}
      />,
    );

    expect(screen.getByText('Consultando o pedido…')).toBeDefined();
  });

  it('shows the answer while it is written, without sources or code yet', () => {
    render(
      <MessageList
        messages={messages.slice(0, 1)}
        pending
        draft={{ text: 'Seu pedido está', tools: ['get_order'] }}
      />,
    );

    expect(screen.getByText('Seu pedido está')).toBeDefined();
    expect(screen.queryByText('Consultando o pedido…')).toBeNull();
    expect(screen.queryByText(/Código da resposta/)).toBeNull();
    expect(screen.getByRole('log').getAttribute('aria-busy')).toBe('true');
  });
});
