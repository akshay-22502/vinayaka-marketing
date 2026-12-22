import Image from "next/image";
import { PageHead } from "@/components/site/PageHead";
import { allFootage } from "@/lib/footage";
import { pageMetadata } from "@/lib/seo";

export const metadata = pageMetadata({
  title: "Photo and film credits",
  description: "Who made the site photos and films on this website, and the licences they are shared under.",
  path: "/credits",
});

export default function CreditsPage() {
  return (
    <>
      <PageHead
        title="Photo and film credits"
        lead="The site pictures on this website show how these materials are used. They are not TerraTechBharat projects. Some are cropped, and films are shortened."
      />
      <ul className="container-page grid gap-x-8 gap-y-10 pb-24 sm:grid-cols-2 lg:grid-cols-3">
        {allFootage().map((item) => (
          <li key={item.image}>
            <div className="relative aspect-[3/2] bg-tint">
              <Image src={item.image} alt="" fill sizes="(min-width: 1024px) 33vw, 100vw" className="object-cover" />
            </div>
            <p className="mt-3 font-semibold text-navy">{item.alt}</p>
            <p className="mt-1 text-mute">
              {item.author},{" "}
              {item.licenceUrl ? (
                <a href={item.licenceUrl} className="underline" target="_blank" rel="noopener noreferrer">
                  {item.licence}
                </a>
              ) : (
                item.licence
              )}
            </p>
            <a href={item.source} className="link-site mt-1 inline-block" target="_blank" rel="noopener noreferrer">
              Original
            </a>
          </li>
        ))}
      </ul>
    </>
  );
}
