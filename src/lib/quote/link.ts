/** Link to the quote form with a product, and optionally one of its grades, already filled in. */
export function quoteHref(product: string, grade?: string): string {
  const query = new URLSearchParams({ product });
  if (grade) query.set("grade", grade);
  return `/quote?${query}`;
}

/** The first line of the message for a quote that starts from a product page. */
export function quoteOpening(productName: string, grade?: string): string {
  return grade ? `${productName}, grade ${grade}\n` : "";
}
