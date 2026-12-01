import Markdown, { type Components } from 'react-markdown';

// react-markdown never renders raw HTML from the text, so a model answer cannot inject markup.
const components: Components = {
  p: ({ children }) => <p className="leading-relaxed not-first:mt-3">{children}</p>,
  ul: ({ children }) => <ul className="mt-3 list-disc space-y-1 pl-5">{children}</ul>,
  ol: ({ children }) => <ol className="mt-3 list-decimal space-y-1 pl-5">{children}</ol>,
  li: ({ children }) => <li className="leading-relaxed">{children}</li>,
  strong: ({ children }) => <strong className="font-semibold">{children}</strong>,
  a: ({ children, href }) => (
    <a
      href={href}
      target="_blank"
      rel="noopener noreferrer"
      className="text-primary underline underline-offset-2"
    >
      {children}
    </a>
  ),
};

export function MarkdownText({ children }: { children: string }) {
  return <Markdown components={components}>{children}</Markdown>;
}
