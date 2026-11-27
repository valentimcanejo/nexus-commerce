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
