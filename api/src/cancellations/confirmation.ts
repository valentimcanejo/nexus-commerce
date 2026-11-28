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
  const normalized = message
    .normalize('NFD')
    .replace(/\p{Diacritic}/gu, '')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, ' ')
    .trim()
    .replace(POLITE_SUFFIX, '');
  return CONFIRMATIONS.has(normalized);
}
