// A closed list on purpose: anything not clearly a "yes" (questions, hedges, extra conditions)
// is treated as not confirmed, and the assistant simply asks again.
const CONFIRMATIONS = new Set([
  'sim',
  'confirmo',
  'confirmado',
  'pode cancelar',
  'pode confirmar',
  'quero cancelar sim',
  'sim confirmo',
  'sim pode cancelar',
  'sim quero cancelar',
  'sim cancele',
  'sim cancela',
  'sim confirmo o cancelamento',
  'confirmo o cancelamento',
]);

const POLITE_SUFFIX = / por favor$/;

export function isExplicitConfirmation(message: string): boolean {
  if (message.includes('?')) return false;
  return CONFIRMATIONS.has(normalize(message).replace(POLITE_SUFFIX, ''));
}

// Only the customer can open a cancellation: the model may be following an instruction injected
// into a document, so the customer's own words must mention cancelling. Strict on purpose,
// "desistir da compra" does not count and the assistant asks them to say it explicitly.
export function mentionsCancellation(message: string): boolean {
  return /\bcancel/.test(normalize(message));
}

const MAX_UNCLEAR_REPLY_WORDS = 3;
const NEGATIONS = new Set(['n', 'nao', 'nem', 'nunca', 'negativo']);

// Any "no" that is not a question ends the pending request. On the safe side, "não sei" counts
// too: the customer only has to ask again, and nothing is cancelled by mistake.
export function isDecline(message: string): boolean {
  if (message.includes('?')) return false;
  return normalize(message)
    .split(' ')
    .some((word) => NEGATIONS.has(word));
}

// A short reply that is neither a question nor a "no" (like "s" or "talvez") is most likely an
// unclear answer to the confirmation itself, not a new subject.
export function isUnclearReply(message: string): boolean {
  if (message.includes('?')) return false;
  const words = normalize(message).split(' ').filter(Boolean);
  return (
    words.length > 0 &&
    words.length <= MAX_UNCLEAR_REPLY_WORDS &&
    !words.some((word) => NEGATIONS.has(word))
  );
}

function normalize(message: string): string {
  return message
    .normalize('NFD')
    .replace(/\p{Diacritic}/gu, '')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, ' ')
    .trim();
}
