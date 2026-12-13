// Write only on production or in local development. A hosted review build
// must remain read-only even if system environment variables are unavailable.
export function contactImportIsPreview() {
  return process.env.VERCEL_ENV !== "production"
    && (Boolean(process.env.VERCEL_ENV) || process.env.NODE_ENV === "production");
}
