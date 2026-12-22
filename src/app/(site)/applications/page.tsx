import { ApplicationCard } from "@/components/site/ApplicationCard";
import { PageHead } from "@/components/site/PageHead";
import { QuoteCta } from "@/components/site/QuoteCta";
import { getApplications } from "@/lib/content/queries";
import { pageMetadata } from "@/lib/seo";

export const revalidate = 3600;

export const metadata = pageMetadata({
  title: "Applications",
  description:
    "Where geogrids, geomembranes, geotextiles and geocells are used: roads, slopes, landfills, ponds, erosion control and railways.",
  path: "/applications",
});

export default async function ApplicationsPage() {
  const applications = await getApplications();

  return (
    <>
      <PageHead
        title="Applications"
        lead="Where our materials work on site. Each picture stands on its own ground, cut open to show the layers."
      />
      {applications.length > 0 ? (
        <ul className="container-page grid gap-x-6 gap-y-14 sm:grid-cols-2 lg:gap-x-10 lg:gap-y-20">
          {applications.map((application) => (
            <li key={application.slug}>
              <ApplicationCard application={application} headingLevel={2} />
            </li>
          ))}
        </ul>
      ) : (
        <p className="container-page text-mute">Applications are being added. Please check back soon.</p>
      )}
      <div className="mt-20 lg:mt-28">
        <QuoteCta
          heading="Planning a project?"
          text="Tell us about the site and the job. We recommend the right products and send a quotation."
        />
      </div>
    </>
  );
}
