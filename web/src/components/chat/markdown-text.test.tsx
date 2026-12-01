import { render, screen } from '@testing-library/react';
import { describe, expect, it } from 'vitest';
import { MarkdownText } from './markdown-text';

describe('MarkdownText', () => {
  it('renders lists and bold text instead of showing the symbols', () => {
    render(
      <MarkdownText>{'Você pode:\n\n- **trocar** o produto\n- pedir reembolso'}</MarkdownText>,
    );

    expect(screen.getAllByRole('listitem').map((item) => item.textContent)).toEqual([
      'trocar o produto',
      'pedir reembolso',
    ]);
    expect(screen.getByText('trocar').tagName).toBe('STRONG');
  });

  it('joins hard-wrapped lines into one paragraph', () => {
    const { container } = render(
      <MarkdownText>{'Eletrônicos seguem\nas mesmas regras.'}</MarkdownText>,
    );

    expect(container.querySelectorAll('p')).toHaveLength(1);
  });

  it('shows raw HTML as text instead of rendering it', () => {
    const { container } = render(
      <MarkdownText>{'<img src=x onerror="alert(1)"> texto'}</MarkdownText>,
    );

    expect(container.querySelector('img')).toBeNull();
  });

  it('opens links in a new tab without giving it access to this page', () => {
    render(<MarkdownText>{'[Rastreio](https://example.com)'}</MarkdownText>);

    const link = screen.getByRole('link', { name: 'Rastreio' });
    expect(link.getAttribute('target')).toBe('_blank');
    expect(link.getAttribute('rel')).toBe('noopener noreferrer');
  });
});
