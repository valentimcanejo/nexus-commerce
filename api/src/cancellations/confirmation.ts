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

function normalize(message: string): string {
  return message
    .normalize('NFD')
    .replace(/\p{Diacritic}/gu, '')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, ' ')
    .trim();
}
