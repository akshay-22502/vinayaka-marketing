import Image from "next/image";
import Link from "next/link";

/** The frame of the portal sign-in pages: navy bar with the logo, and a card. */
export function PortalAuthFrame({
  title,
  intro,
  children,
  portalName = "Buyer portal",
}: {
  title: string;
  intro: string;
  children: React.ReactNode;
  /** Shown at the right of the bar. */
  portalName?: string;
}) {
  return (
    <div className="flex min-h-screen flex-col bg-slate-50">
      <header className="bg-navy text-white">
        <div className="container-page flex h-16 items-center gap-3">
          <Link href="/" className="flex items-center gap-3">
            <Image src="/brand/emblem.svg" alt="" width={136} height={148} unoptimized className="h-10 w-auto shrink-0" />
            <span className="text-lg font-bold tracking-tight">TerraTechBharat</span>
          </Link>
          <span className="ml-auto text-sm text-white/80">{portalName}</span>
        </div>
      </header>
      <main className="flex flex-1 items-start justify-center px-4 py-10 sm:py-16">
        <div className="w-full max-w-md rounded-lg border border-slate-200 bg-white p-6 shadow-sm sm:p-8">
          <h1 className="text-2xl font-bold tracking-tight text-navy">{title}</h1>
          <p className="mt-1 text-sm text-slate-600">{intro}</p>
          <div className="mt-6">{children}</div>
        </div>
      </main>
    </div>
  );
}
