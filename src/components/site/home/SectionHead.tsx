/** A home section's heading on the left and its short lead (and an optional link) on the right. */
export function SectionHead({
  id,
  title,
  lead,
  children,
}: {
  id: string;
  title: string;
  lead?: string;
  children?: React.ReactNode;
}) {
  return (
    <div className="grid gap-5 lg:grid-cols-[minmax(0,0.9fr)_minmax(0,1.3fr)] lg:items-end lg:gap-[72px]">
      <h2 id={id} className="t-h2">
        {title}
      </h2>
      {lead || children ? (
        <div className="flex flex-col items-start gap-4">
          {lead ? <p className="t-lead">{lead}</p> : null}
          {children}
        </div>
      ) : null}
    </div>
  );
}
