// Includes conversational filler ("quero", "posso") so it doesn't outweigh domain terms.
const STOPWORDS = new Set(
  words(`
    a ao aos as com como da das de do dos e ela ele em esta este eu isso meu minha na nas no nos
    o os ou para pela pelo por qual quais que se sem seu sua um uma
    quero gostaria posso pode preciso saber fazer sobre ser tem ter existe voce ola
  `),
);

// Ordered longest-first so "devoluções" and "devolução" collapse to the same stem.
const SUFFIXES = words(`
  amento imento mente coes ados adas idos idas cao oes aes ado ada ido ida os as es ar er ir
  o a e s
`);

const MIN_STEM_LENGTH = 3;

export function tokenize(text: string): string[] {
  return text
    .normalize('NFD')
    .replace(/\p{Diacritic}/gu, '')
    .toLowerCase()
    .split(/[^a-z0-9]+/)
    .filter((word) => word.length > 1 && !STOPWORDS.has(word))
    .map(stem);
}

function stem(word: string): string {
  const suffix = SUFFIXES.find(
    (candidate) => word.endsWith(candidate) && word.length - candidate.length >= MIN_STEM_LENGTH,
  );
  return suffix ? word.slice(0, -suffix.length) : word;
}

function words(list: string): string[] {
  return list.trim().split(/\s+/);
}
