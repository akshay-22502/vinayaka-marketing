import { Film } from "@/components/site/Film";
import { Markdown } from "@/components/site/Markdown";
import { Presence } from "@/components/site/home/Presence";
import { PageHead } from "@/components/site/PageHead";
import { QuoteCta } from "@/components/site/QuoteCta";
import { getSiteSettings } from "@/lib/content/queries";
import { APPLICATION_FOOTAGE } from "@/lib/footage";
import { pageMetadata } from "@/lib/seo";

export const revalidate = 3600;

export const metadata = pageMetadata({
  title: "About",
  description:
    "TerraTechBharat supplies geogrids, geomembranes, geotextiles and geocells for projects in India and the UAE.",
  path: "/about",
});

const ABOUT_FOOTAGE = APPLICATION_FOOTAGE["slopes-and-retaining-walls"];

export default async function AboutPage() {
  const settings = await getSiteSettings();

  return (
    <>
      <PageHead title="About TerraTechBharat" lead={settings.tagline || undefined} />
      {ABOUT_FOOTAGE ? (
        <div className="relative h-64 bg-navy-deep sm:h-[28rem]">
          <Film footage={ABOUT_FOOTAGE} sizes="100vw" priority />
        </div>
      ) : null}
      {settings.aboutMd.trim() !== "" ? (
        <div className="container-page py-16 lg:py-28">
          <div className="min-w-0 max-w-[68ch] text-lg">
            <Markdown topHeading={2}>{settings.aboutMd}</Markdown>
          </div>
        </div>
      ) : null}
      <Presence settings={settings} />
      <QuoteCta
        heading="Tell us about your project"
        text="Send your product needs, quantities and delivery location. We reply with recommendations and a quotation."
      />
    </>
  );
}
