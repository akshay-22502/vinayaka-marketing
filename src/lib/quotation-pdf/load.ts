import "server-only";
import type { SupabaseClient } from "@supabase/supabase-js";
import { QUOTATION_COLUMNS, QUOTATION_ITEM_COLUMNS, type QuotationItemRow, type QuotationRow } from "@/lib/admin/quotations";
import type { QuotationPdfData, QuotationPdfProduct } from "./QuotationDocument";

// Everything the quotation PDF shows, read with the admin's own client: the quotation and its
// product lines; for each product on it, the description, features, category, the specification
// values of the quoted grades and the applications; and our contact details from Settings.

const WEBSITE = "www.terratechbharat.com";

type ProductRow = {
  id: string;
  name: string;
  summary: string;
  overview: string;
  features: string[] | null;
  categories: { name: string } | null;
};
type SpecRow = {
  product_id: string;
  name: string;
  unit: string;
  test_method: string;
  sort_order: number;
  spec_values: { value: string; model_id: string }[] | null;
};
type AppRow = { product_id: string; applications: { name: string; summary: string; sort_order: number } | null };
type SettingsRow = { india_address: string; india_phone: string; india_email: string; uae_phone: string; uae_email: string };

function check(result: { error: { message: string } | null }, what: string): void {
  if (result.error) throw new Error(`Could not load ${what}: ${result.error.message}`);
}

/** The PDF's data, or null when there is no such quotation. Throws when the database cannot be read. */
export async function loadQuotationPdfData(supabase: SupabaseClient, id: string): Promise<QuotationPdfData | null> {
  const [found, itemsResult, settingsResult] = await Promise.all([
    supabase.from("sales_quotations").select(QUOTATION_COLUMNS).eq("id", id).maybeSingle(),
    supabase.from("sales_quotation_items").select(QUOTATION_ITEM_COLUMNS).eq("quotation_id", id).order("sort_order"),
    supabase.from("site_settings").select("india_address, india_phone, india_email, uae_phone, uae_email").eq("id", 1).maybeSingle(),
  ]);
  check(found, "the quotation");
  check(itemsResult, "the quotation's products");
  check(settingsResult, "the contact details");
  if (!found.data) return null;
  const quote = found.data as unknown as QuotationRow;
  const items = (itemsResult.data ?? []) as unknown as QuotationItemRow[];

  // Products in the order they first appear on the quotation.
  const productIds = [...new Set(items.map((item) => item.product_id).filter((value): value is string => value !== null))];
  let productRows: ProductRow[] = [];
  let specRows: SpecRow[] = [];
  let appRows: AppRow[] = [];
  if (productIds.length > 0) {
    const [products, specs, apps] = await Promise.all([
      supabase.from("products").select("id, name, summary, overview, features, categories(name)").in("id", productIds),
      supabase.from("spec_properties").select("product_id, name, unit, test_method, sort_order, spec_values(value, model_id)").in("product_id", productIds).order("sort_order"),
      supabase.from("product_applications").select("product_id, applications(name, summary, sort_order)").in("product_id", productIds),
    ]);
    check(products, "the products");
    check(specs, "the specifications");
    check(apps, "the applications");
    productRows = (products.data ?? []) as unknown as ProductRow[];
    specRows = (specs.data ?? []) as unknown as SpecRow[];
    appRows = (apps.data ?? []) as unknown as AppRow[];
  }

  const products: QuotationPdfProduct[] = [];
  for (const productId of productIds) {
    const row = productRows.find((product) => product.id === productId);
    if (!row) continue;
    // The grades quoted for this product, each once, in line order.
    const grades: { modelId: string; code: string }[] = [];
    for (const item of items) {
      if (item.product_id === productId && item.spec_model_id && !grades.some((grade) => grade.modelId === item.spec_model_id)) {
        grades.push({ modelId: item.spec_model_id, code: item.grade });
      }
    }
    const specs = specRows
      .filter((spec) => spec.product_id === productId)
      .sort((a, b) => a.sort_order - b.sort_order)
      .map((spec) => ({
        name: spec.name,
        unit: spec.unit,
        test_method: spec.test_method,
        values: grades.map((grade) => spec.spec_values?.find((value) => value.model_id === grade.modelId)?.value ?? ""),
      }))
      .filter((spec) => spec.values.some((value) => value.trim() !== ""));
    const applications = appRows
      .filter((app) => app.product_id === productId && app.applications !== null)
      .map((app) => app.applications!)
      .sort((a, b) => a.sort_order - b.sort_order || a.name.localeCompare(b.name))
      .map(({ name, summary }) => ({ name, summary }));
    products.push({
      id: productId,
      name: row.name,
      category: row.categories?.name ?? "",
      summary: row.summary,
      overview: row.overview,
      features: row.features ?? [],
      grades: grades.map((grade) => grade.code),
      specs,
      applications,
    });
  }

  const settings = (settingsResult.data ?? null) as SettingsRow | null;
  return {
    quote,
    items,
    products,
    company: {
      name: "TERRA TECH BHARAT INFRA PVT LTD",
      address: settings?.india_address ?? "",
      indiaPhone: settings?.india_phone ?? "",
      uaePhone: settings?.uae_phone ?? "",
      email: settings?.india_email || settings?.uae_email || "",
      website: WEBSITE,
    },
  };
}
