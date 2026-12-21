/** What the site asks for about each release. `scripts/check-site.mjs` asks for exactly the same. */
export const releaseColumns =
  "id, release_at, launch_time_known, release_timezone, retail_price, currency, launch_type, status, last_verified_at, " +
  "published_at, products(name, colorway, image_url, brands(name)), retailer_launches(launch_url, " +
  "launch_at, launch_type, availability_status, last_checked_at, retailers(name)), release_sources(" +
  "field_coverage, verification_status, sources(source_type, publisher, url, reliability_tier, captured_at))";
