import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it, vi } from 'vitest';
import { Composer } from './composer';

function setup(disabled = false) {
  const onSend = vi.fn();
  render(<Composer disabled={disabled} onSend={onSend} />);
  return {
    onSend,
    textbox: screen.getByRole('textbox', { name: 'Mensagem' }),
    button: screen.getByRole('button', { name: 'Enviar' }),
  };
}

describe('Composer', () => {
  it('sends on Enter and clears the field', async () => {
    const { onSend, textbox } = setup();

    await userEvent.type(textbox, 'Qual o status do pedido 12345?{Enter}');

    expect(onSend).toHaveBeenCalledWith('Qual o status do pedido 12345?');
    expect((textbox as HTMLTextAreaElement).value).toBe('');
  });

  it('breaks the line on Shift+Enter instead of sending', async () => {
    const { onSend, textbox } = setup();

    await userEvent.type(textbox, 'Linha 1{Shift>}{Enter}{/Shift}Linha 2');

    expect(onSend).not.toHaveBeenCalled();
    expect((textbox as HTMLTextAreaElement).value).toBe('Linha 1\nLinha 2');
  });

  it('sends with the button', async () => {
    const { onSend, textbox, button } = setup();

    await userEvent.type(textbox, 'Oi');
    await userEvent.click(button);

    expect(onSend).toHaveBeenCalledWith('Oi');
  });

  it('cannot send an empty message or while waiting for an answer', async () => {
    const empty = setup();
    expect((empty.button as HTMLButtonElement).disabled).toBe(true);
    await userEvent.type(empty.textbox, '   {Enter}');
    expect(empty.onSend).not.toHaveBeenCalled();
  });

  it('is disabled while the assistant answers', () => {
    const { button } = setup(true);

    expect((button as HTMLButtonElement).disabled).toBe(true);
  });
});
