export const addressFields = [
  ["line1", "Address line 1", 150],
  ["line2", "Address line 2 (optional)", 150],
  ["city", "Town or city", 100],
  ["postcode", "Postcode", 20],
  ["country", "Country", 80],
] as const;

export function returnsAddress(form: FormData) {
  const choice = form.get("destination");
  if (choice !== "business" && choice !== "separate") return null;
  const address = { line1: null, line2: null, city: null, postcode: null, country: null } as
    Record<typeof addressFields[number][0], string | null>;
  if (choice === "separate") {
    for (const [key, , limit] of addressFields) {
      const raw = form.get(key) ?? "";
      if (typeof raw !== "string" || /[\r\n\0]/.test(raw)) return null;
      const value = raw.trim();
      if ((!value && key !== "line2") || value.length > limit) return null;
      address[key] = value || null;
    }
  }
  return { use_business: choice === "business", ...address };
}
