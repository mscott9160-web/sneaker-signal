// Checks the live site the way a visitor's browser uses it. Exits 1 with the reasons if it fails.
// It needs no secrets: the project address and public key are read from the site's own code.
//
//   node scripts/check-site.mjs [https://other-address]
import { releaseColumns } from "../src/release-columns.ts";

const site = (process.argv[2] ?? "https://sneaker-signal.vercel.app").replace(/\/$/, "");

async function get(url, headers = {}) {
  const response = await fetch(url, { headers, signal: AbortSignal.timeout(20_000) });
  if (!response.ok) throw new Error(`${new URL(url).pathname} returned ${response.status}`);
  return response;
}

async function check() {
  for (const path of ["/editor", "/settings/notifications", "/unsubscribe", "/privacy", "/terms"]) await get(site + path);

  const home = await get(`${site}/`);
  for (const header of ["content-security-policy", "strict-transport-security"])
    if (!home.headers.has(header)) throw new Error(`The ${header} header is missing`);

  const script = /\/assets\/index-[\w-]+\.js/.exec(await home.text())?.[0];
  if (!script) throw new Error("The home page does not load the app");
  const code = await (await get(site + script)).text();
  const api = /https:\/\/[a-z]{20}\.supabase\.co/.exec(code)?.[0];
  const key = /sb_publishable_[\w-]+/.exec(code)?.[0];
  if (!api || !key) throw new Error("The app is not connected to the live database");

  // A browser refuses any address the site's own policy leaves out, but this script would not.
  const policy = home.headers.get("content-security-policy");
  const connect = policy.split(";").find((rule) => rule.trim().startsWith("connect-src")) ?? "";
  if (!connect.split(/\s+/).includes(api))
    throw new Error("The security policy blocks the live database");

  const select = encodeURIComponent(releaseColumns.replaceAll(" ", ""));
  const query = `select=${select}&editorial_status=eq.published&region=eq.US`;
  const releases = await (await get(`${api}/rest/v1/releases?${query}`, { apikey: key })).json();
  if (!Array.isArray(releases)) throw new Error("The live catalog could not be read");
  await get(`${api}/auth/v1/health`, { apikey: key });
  return releases.length;
}

// One retry, so a brief network problem does not raise an alert.
let failure;
for (let attempt = 1; attempt <= 2; attempt++) {
  try {
    console.log(`OK: ${site} is up with ${await check()} published releases.`);
    process.exit(0);
  } catch (error) {
    failure = error;
    console.error(`Attempt ${attempt} failed: ${error.message}`);
    if (attempt === 1) await new Promise((resolve) => setTimeout(resolve, 30_000));
  }
}
console.error(`DOWN: ${failure.message}`);
process.exit(1);
