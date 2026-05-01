/**
 * Utility functions for list operations (search, filter, sort)
 */

export function normalize(s: string): string {
  return (s || "").toLowerCase().trim();
}

export function searchInFields(
  query: string,
  fields: (string | null | undefined)[]
): boolean {
  if (!query) return true;
  
  const normalizedQuery = normalize(query);
  const haystack = fields
    .filter(Boolean)
    .map((x) => normalize(String(x)))
    .join(" ");
  
  return haystack.includes(normalizedQuery);
}
