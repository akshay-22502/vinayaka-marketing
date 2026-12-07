import "server-only";
import type { SupabaseClient } from "@supabase/supabase-js";
import { QUOTATION_COLUMNS, type QuotationRow } from "@/lib/admin/quotations";
import type { QuotationPdfData, QuotationPdfSpec } from "./QuotationDocument";

// Everything the quotation PDF shows, read with the admin's own client: the quotation, its product
// (description, features, category), the quoted grade's specification values, the product's
// applications and our contact details from Settings.

const WEBSITE = "www.terratechbharat.com";

type ProductRow = { name: string; summary: string; overview: string; features: string[] | null; categories: { name: string } | null };
type SettingsRow = { india_address: string; india_phone: string; india_email: string; uae_phone: string; uae_email: string };

/** The PDF's data, or null when there is no such quotation. Throws when the database cannot be read. */
export async function loadQuotationPdfData(supabase: SupabaseClient, id: string): Promise<QuotationPdfData | null> {
  const found = await supabase.from("sales_quotations").select(QUOTATION_COLUMNS).eq("id", id).maybeSingle();
  if (found.error) throw new Error(`Could not load the quotation: ${found.error.message}`);
  if (!found.data) return null;
  const quote = found.data as unknown as QuotationRow;

  const [productResult, specsResult, appsResult, settingsResult] = await Promise.all([
    quote.product_id
      ? supabase.from("products").select("name, summary, overview, features, categories(name)").eq("id", quote.product_id).maybeSingle()
      : Promise.resolve({ data: null, error: null }),
    quote.product_id && quote.spec_model_id
      ? supabase.from("spec_properties").select("name, unit, test_method, sort_order, spec_values(value, model_id)").eq("product_id", quote.product_id).order("sort_order")
      : Promise.resolve({ data: [], error: null }),
    quote.product_id
      ? supabase.from("product_applications").select("applications(name, summary, sort_order)").eq("product_id", quote.product_id)
      : Promise.resolve({ data: [], error: null }),
    supabase.from("site_settings").select("india_address, india_phone, india_email, uae_phone, uae_email").eq("id", 1).maybeSingle(),
  ]);
  for (const result of [productResult, specsResult, appsResult, settingsResult]) {
    if (result.error) throw new Error(`Could not load the quotation's details: ${result.error.message}`);
  }

  const productRow = productResult.data as ProductRow | null;
  const product = productRow
    ? {
        name: productRow.name,
        category: productRow.categories?.name ?? "",
        summary: productRow.summary,
        overview: productRow.overview,
        features: productRow.features ?? [],
      }
    : null;

  type SpecRow = { name: string; unit: string; test_method: string; spec_values: { value: string; model_id: string }[] | null };
  const specs: QuotationPdfSpec[] = ((specsResult.data ?? []) as unknown as SpecRow[])
    .map((row) => ({
      name: row.name,
      unit: row.unit,
      test_method: row.test_method,
      value: row.spec_values?.find((entry) => entry.model_id === quote.spec_model_id)?.value ?? "",
    }))
    .filter((spec) => spec.value.trim() !== "");

  type AppRow = { applications: { name: string; summary: string; sort_order: number } | null };
  const applications = ((appsResult.data ?? []) as unknown as AppRow[])
    .map((row) => row.applications)
    .filter((app): app is NonNullable<AppRow["applications"]> => app !== null)
    .sort((a, b) => a.sort_order - b.sort_order || a.name.localeCompare(b.name))
    .map(({ name, summary }) => ({ name, summary }));

  const settings = (settingsResult.data ?? null) as SettingsRow | null;
  return {
    quote,
    product,
    specs,
    applications,
    company: {
      name: "TerraTechBharat",
      address: settings?.india_address ?? "",
      indiaPhone: settings?.india_phone ?? "",
      uaePhone: settings?.uae_phone ?? "",
      email: settings?.india_email || settings?.uae_email || "",
      website: WEBSITE,
    },
  };
}
