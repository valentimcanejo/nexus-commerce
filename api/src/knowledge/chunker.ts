export interface Chunk {
  id: string;
  source: string;
  title: string;
  section: string;
  text: string;
}

interface Section {
  heading: string | undefined;
  lines: string[];
}

const TITLE = /^#\s+(.+)$/;
const SECTION = /^##\s+(.+)$/;
// PDFs have no headings to split on, so pages are the natural unit; long pages are split by
// lines to keep chunks focused enough for BM25 and short enough to send to the model.
const MAX_CHUNK_CHARS = 1500;

export function chunkMarkdown(source: string, markdown: string): Chunk[] {
  const lines = markdown.split(/\r?\n/);
  const titleLine = lines.findIndex((line) => TITLE.test(line));
  const title = titleLine >= 0 ? matchHeading(TITLE, lines[titleLine]) : source;
  const body = titleLine >= 0 ? lines.filter((_, index) => index !== titleLine) : lines;

  return splitSections(body)
    .map((section) => ({
      section: section.heading ?? title,
      text: section.lines.join('\n').trim(),
    }))
    .filter((section) => section.text.length > 0)
    .map((section, index) => ({ id: `${source}#${String(index)}`, source, title, ...section }));
}

function splitSections(lines: string[]): Section[] {
  const sections: Section[] = [{ heading: undefined, lines: [] }];
  for (const line of lines) {
    if (SECTION.test(line)) {
      sections.push({ heading: matchHeading(SECTION, line), lines: [] });
    } else {
      sections.at(-1)?.lines.push(line);
    }
  }
  return sections;
}

function matchHeading(pattern: RegExp, line: string | undefined): string {
  return line?.match(pattern)?.[1]?.trim() ?? '';
}

export function chunkPages(source: string, pages: string[]): Chunk[] {
  return pages
    .flatMap((page, pageIndex) => {
      const parts = splitBySize(page.trim());
      const label = `Página ${String(pageIndex + 1)}`;
      return parts.map((text, part) => ({
        section: parts.length > 1 ? `${label}, parte ${String(part + 1)}` : label,
        text,
      }));
    })
    .map((chunk, index) => ({ id: `${source}#${String(index)}`, source, title: source, ...chunk }));
}

function splitBySize(text: string): string[] {
  const parts: string[] = [];
  let current = '';
  for (const line of text.split(/\r?\n/)) {
    if (current && current.length + line.length + 1 > MAX_CHUNK_CHARS) {
      parts.push(current);
      current = '';
    }
    current = current ? `${current}\n${line}` : line;
  }
  if (current.trim()) parts.push(current);
  return parts;
}
