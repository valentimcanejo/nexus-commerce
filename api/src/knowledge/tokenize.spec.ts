import { describe, expect, it } from 'vitest';
import { tokenize } from './tokenize.js';

describe('tokenize', () => {
  it('lowercases, strips accents and punctuation', () => {
    expect(tokenize('Eletrônicos!')).toEqual(tokenize('eletronicos'));
  });

  it('drops stopwords and conversational filler', () => {
    expect(tokenize('Quero saber o prazo de entrega')).toEqual(tokenize('prazo entrega'));
  });

  it.each([
    ['devolução', 'devoluções'],
    ['atraso', 'atrasado'],
    ['eletrônico', 'eletrônicos'],
    ['cancelar', 'cancelamento'],
  ])('maps %s and %s to the same stem', (a, b) => {
    expect(tokenize(a)).toEqual(tokenize(b));
  });

  it('keeps short words intact instead of over-stemming', () => {
    expect(tokenize('pix')).toEqual(['pix']);
  });

  it('returns nothing for a query made only of stopwords', () => {
    expect(tokenize('o que é isso?')).toEqual([]);
  });
});
