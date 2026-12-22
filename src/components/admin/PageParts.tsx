/** The parts of a long page as links to each, kept at the top of the screen while you scroll. */
export function PageParts({ parts }: { parts: readonly { id: string; label: string }[] }) {
  return (
    <nav aria-label="On this page" className="page-parts">
      {parts.map((part) => (
        <a key={part.id} href={`#${part.id}`}>
          {part.label}
        </a>
      ))}
    </nav>
  );
}
