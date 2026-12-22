import { Breadcrumb, type Crumb } from "./Breadcrumb";

type Props = { title: string; lead?: string; crumbs?: Crumb[]; children?: React.ReactNode };

/** The opening of an inner page: where you are, the page's name set large, and one lead line. */
export function PageHead({ title, lead, crumbs, children }: Props) {
  return (
    <div className="container-page pb-10 pt-7 sm:pb-14 sm:pt-10">
      {crumbs ? <Breadcrumb items={crumbs} /> : null}
      <div className="mt-8 grid gap-6 sm:mt-12 lg:grid-cols-[minmax(0,1.1fr)_minmax(0,1fr)] lg:items-end lg:gap-16">
        <h1 className="t-h1">{title}</h1>
        {lead || children ? (
          <div className="flex flex-col items-start gap-5">
            {lead ? <p className="t-lead">{lead}</p> : null}
            {children}
          </div>
        ) : null}
      </div>
    </div>
  );
}
