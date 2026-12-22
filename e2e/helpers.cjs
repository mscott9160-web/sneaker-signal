// Shared setup for the browser tests. LOCAL Supabase stack only: they write test rows and delete them.
// Run them with `bash scripts/test-browser.sh`, which starts the site and checks it is local.
const { execFileSync } = require("child_process");
const fs = require("fs");
const os = require("os");
const path = require("path");
const { chromium } = require("playwright-core");
const { createClient } = require("@supabase/supabase-js");

const U = process.env.LOCAL_SUPABASE_URL;
const A = process.env.LOCAL_SUPABASE_ANON_KEY;
const B = process.env.SITE_URL || "http://127.0.0.1:5317";
const local = /^http:\/\/127\.0\.0\.1:\d+$/;
if (!local.test(U || "") || !local.test(B) || !A) {
  throw Error("Browser tests run only against the local stack. Use scripts/test-browser.sh.");
}
const MAIL = process.env.LOCAL_MAIL_URL || "http://127.0.0.1:54324";
const DB = process.env.LOCAL_DB_CONTAINER || "supabase_db_sneaker-signal";
const SHOTS = process.env.SCREENSHOT_DIR || path.join(os.tmpdir(), "sneaker-signal-screenshots");
fs.mkdirSync(SHOTS, { recursive: true });

/** Runs SQL as the local superuser and returns the first line of the result. */
const sql = (query) =>
  execFileSync("docker", ["exec", "-i", DB, "psql", "-U", "postgres", "-At", "-v", "ON_ERROR_STOP=1"], {
    encoding: "utf8",
    input: query,
  })
    .trim()
    .split("\n")[0];

const ok = (name, passed, detail = "") => {
  console.log(passed ? "PASS" : "FAIL", name, passed ? "" : detail);
  if (!passed) process.exitCode = 1;
};

const shot = (name) => path.join(SHOTS, name);

function chromePath() {
  if (process.env.CHROME_PATH) return process.env.CHROME_PATH;
  if (process.platform === "win32") return "C:/Program Files/Google/Chrome/Application/chrome.exe";
  if (process.platform === "darwin")
    return "/Applications/Google Chrome.app/Contents/MacOS/Google Chrome";
  return "/usr/bin/google-chrome";
}

const launch = () => chromium.launch({ executablePath: chromePath() });

/** Signs in through the real email link, read from the local test inbox. */
async function signIn(email) {
  await fetch(`${U}/auth/v1/otp`, {
    method: "POST",
    headers: { apikey: A, "Content-Type": "application/json" },
    body: JSON.stringify({ email, create_user: true }),
  });
  let message;
  for (let i = 0; i < 20 && !message; i++) {
    await new Promise((r) => setTimeout(r, 500));
    const list = await (await fetch(`${MAIL}/api/v1/search?query=${encodeURIComponent("to:" + email)}`)).json();
    message = list.messages?.[0];
  }
  if (!message) throw Error(`No sign-in email arrived for ${email}`);
  const full = await (await fetch(`${MAIL}/api/v1/message/${message.ID}`)).json();
  const link = full.HTML.match(/href="([^"]*verify[^"]*)"/)[1].replace(/&amp;/g, "&");
  const verified = await fetch(link, { redirect: "manual" });
  const hash = new URLSearchParams(verified.headers.get("location").split("#")[1]);
  const client = createClient(U, A, { auth: { persistSession: false } });
  const { data } = await client.auth.setSession({
    access_token: hash.get("access_token"),
    refresh_token: hash.get("refresh_token"),
  });
  return data.session;
}

/** The key supabase-js uses for the session of a site on 127.0.0.1. */
const sessionKey = "sb-127-auth-token";

/** A browser context that starts signed in as `session`. */
async function signedInContext(browser, session, viewport, { onlyIfEmpty = false } = {}) {
  const context = await browser.newContext({ viewport });
  await context.addInitScript(
    ([key, value, onlyIfEmpty]) => {
      if (!onlyIfEmpty || !localStorage.getItem(key)) localStorage.setItem(key, value);
    },
    [sessionKey, JSON.stringify(session), onlyIfEmpty],
  );
  return context;
}

/** Runs a test body, prints any crash as a failure, and always runs the clean-up. */
function run(body, cleanUp) {
  (async () => {
    try {
      await body();
    } finally {
      await cleanUp();
    }
  })().catch((error) => {
    console.log("FAIL", String(error.message || error).slice(0, 700));
    process.exitCode = 1;
  });
}

module.exports = { U, A, B, sql, ok, shot, launch, signIn, sessionKey, signedInContext, run, createClient };
