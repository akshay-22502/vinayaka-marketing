"use client";

import { LEVEL_LABELS, SECTION_GROUPS, SECTION_LABELS, type AdminSection, type SectionLevel } from "@/lib/admin/access";
import { USE_ROLE, sectionFieldName } from "@/lib/admin/team";
import { useFormErrors } from "../EntityForm";

type Props = {
  /** The levels saved now (a role's, or a person's own). */
  levels: Partial<Record<AdminSection, SectionLevel>>;
  /**
   * For a person: their role's levels, shown as the first choice ("As role: View"). Without it the
   * field is for a role, and a section left Hidden is not given.
   */
  roleLevels?: Partial<Record<AdminSection, SectionLevel>> | null;
};

const selectClass =
  "block min-h-11 w-full rounded-md border border-slate-300 bg-white px-2 py-2 text-base text-slate-900 aria-[invalid=true]:border-red-600 sm:w-44";

/**
 * One select per admin section: Hidden, View, or Edit (view and change). For a person there is a
 * first choice that follows their role, so changing the role later changes them too.
 */
export function SectionLevelsField({ levels, roleLevels }: Props) {
  const errors = useFormErrors();
  const forPerson = roleLevels !== undefined;

  return (
    <fieldset className="min-w-0">
      <legend className="text-sm font-semibold text-slate-800">What they can open</legend>
      <p className="mt-0.5 text-sm text-slate-600">
        {forPerson
          ? "Leave a section on “As role” to follow the role, or choose a level just for this person."
          : "Hidden: not in their menu and refused by the database. View: can open and read. Edit: can also add, change and delete."}
      </p>
      <div className="mt-3 space-y-5">
        {SECTION_GROUPS.map((group) => (
          <div key={group.title}>
            <p className="text-[13px] font-semibold tracking-wide text-slate-500 uppercase">{group.title}</p>
            <ul className="mt-1 divide-y divide-slate-200 rounded-md border border-slate-300 bg-white">
              {group.sections.map((section) => {
                const name = sectionFieldName(section);
                const id = `level-${section}`;
                const error = errors[name];
                const own = levels[section];
                const fromRole = roleLevels?.[section] ?? 0;
                const value = forPerson ? (own === undefined ? USE_ROLE : String(own)) : String(own ?? 0);
                return (
                  <li key={section} className="flex flex-wrap items-center justify-between gap-x-3 gap-y-1 px-3 py-2">
                    <label htmlFor={id} className="min-w-0 text-sm font-medium text-slate-800">
                      {SECTION_LABELS[section]}
                    </label>
                    <select
                      id={id}
                      name={name}
                      defaultValue={value}
                      className={selectClass}
                      aria-invalid={error ? true : undefined}
                      aria-describedby={error ? `${id}-error` : undefined}
                    >
                      {forPerson ? <option value={USE_ROLE}>As role: {LEVEL_LABELS[fromRole]}</option> : null}
                      {([0, 1, 2] as const).map((level) => (
                        <option key={level} value={String(level)}>
                          {LEVEL_LABELS[level]}
                        </option>
                      ))}
                    </select>
                    {error ? (
                      <p id={`${id}-error`} className="w-full text-sm font-medium text-red-700">
                        {error}
                      </p>
                    ) : null}
                  </li>
                );
              })}
            </ul>
          </div>
        ))}
      </div>
    </fieldset>
  );
}
