import Image from "next/image";
import Link from "next/link";

/**
 * The emblem and the TerraTechBharat wordmark, linking home. "light" for white backgrounds (navy
 * wordmark), "dark" for navy ones (white wordmark). The emblem is orange line art on transparent,
 * so it sits on either.
 */
export function Logo({ priority = false, tone = "light" }: { priority?: boolean; tone?: "light" | "dark" }) {
  return (
    <Link href="/" className="flex min-w-0 items-center gap-2.5 rounded-md">
      <Image
        src="/brand/emblem.svg"
        alt=""
        width={136}
        height={148}
        priority={priority}
        unoptimized
        className="h-8 w-auto shrink-0 sm:h-9"
      />
      <span
        className={`truncate text-[17px] font-extrabold tracking-[-0.02em] sm:text-[19px] ${tone === "dark" ? "text-white" : "text-navy"}`}
      >
        TerraTechBharat
      </span>
    </Link>
  );
}
