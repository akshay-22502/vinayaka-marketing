import Link from "next/link";
import { APPLICATION_BUILD_UPS } from "@/lib/build-ups";
import type { Application } from "@/lib/content/types";
import { APPLICATION_FOOTAGE } from "@/lib/footage";
import { applicationPlaceholder, mediaOr } from "@/lib/media";
import { CoverImage } from "./CoverImage";
import { GroundStrip } from "./GroundCut";

type Props = {
  application: Application;
  /** 2 on pages where the cards are the main content, 3 under a section heading. */
  headingLevel?: 2 | 3;
};

/** An application in a listing: the site above, its ground cut open below, then name and summary. The whole card is one link. */
export function ApplicationCard({ application, headingLevel = 3 }: Props) {
  const Heading = headingLevel === 2 ? "h2" : "h3";
  const layers = APPLICATION_BUILD_UPS[application.slug];
  const src = mediaOr(
    application.imagePath,
    APPLICATION_FOOTAGE[application.slug]?.image ?? applicationPlaceholder(application.slug),
  );
  return (
    <article className="group relative">
      <div className="relative h-60 overflow-hidden bg-tint sm:h-72">
        <CoverImage src={src} alt="" sizes="(min-width: 640px) 50vw, 100vw" />
      </div>
      {layers ? <GroundStrip layers={layers} /> : null}
      <Heading className="t-h3 mt-5 decoration-copper decoration-[3px] underline-offset-[7px] group-hover:underline">
        <Link href={`/applications/${application.slug}`} className="after:absolute after:inset-0">
          {application.name}
        </Link>
      </Heading>
      <p className="mt-2.5 line-clamp-3 max-w-[58ch] leading-relaxed text-mute">{application.summary}</p>
    </article>
  );
}
