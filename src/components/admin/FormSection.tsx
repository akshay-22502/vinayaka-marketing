import type { ReactNode } from "react";

/**
 * One part of a longer form: its name (and a note) on the left, its fields on the right, two short
 * fields to a line. On a narrow form the name sits above the fields. Goes inside FormSections.
 */
export function FormSection({ title, note, id, children }: { title: string; note?: ReactNode; id?: string; children: ReactNode }) {
  return (
    <div id={id} className="form-section">
      <div>
        <h3 className="form-section-title">{title}</h3>
        {note ? <p className="mt-1 text-sm text-mute">{note}</p> : null}
      </div>
      <div className="form-fields">{children}</div>
    </div>
  );
}

export function FormSections({ children }: { children: ReactNode }) {
  return <div className="form-sections">{children}</div>;
}
