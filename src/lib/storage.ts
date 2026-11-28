const PUBLIC_BUCKET = "public-media";

/**
 * Marks a media path as a file shipped with the site (under public/) instead of one in the bucket,
 * e.g. "site:/datasheets/woven-geotextile-datasheet.pdf". An upload in the admin replaces it.
 */
export const SITE_FILE_PREFIX = "site:";

/**
 * Public URL of a file in the `public-media` bucket, or null when there is no file.
 * A "site:" path is a file shipped with the site and maps to its own address.
 * Safe to call from server and client components.
 */
export function publicMediaUrl(path: string | null): string | null {
  if (!path) return null;
  if (path.startsWith(SITE_FILE_PREFIX)) return `/${path.slice(SITE_FILE_PREFIX.length).replace(/^\/+/, "")}`;

  // Written out in full (not process.env[name]) so Next can inline it for client components.
  const base = process.env.NEXT_PUBLIC_SUPABASE_URL;
  if (!base) throw new Error("Missing NEXT_PUBLIC_SUPABASE_URL. See .env.example.");

  const key = path
    .replace(/^\/+/, "")
    .split("/")
    .map(encodeURIComponent)
    .join("/");
  return `${base.replace(/\/+$/, "")}/storage/v1/object/public/${PUBLIC_BUCKET}/${key}`;
}
