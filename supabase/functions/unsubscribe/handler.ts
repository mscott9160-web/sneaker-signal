// One-click unsubscribe (RFC 8058). Mail apps such as Gmail send
//   POST <List-Unsubscribe URL>   body: List-Unsubscribe=One-Click
// GET is refused on purpose: link scanners open every address in an email, and opening a link
// must never unsubscribe anyone. The link in the email text goes to the /unsubscribe page.

const uuidPattern = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export const isUnsubscribeToken = (value: string | null): value is string =>
  value !== null && uuidPattern.test(value);

export type UnsubscribeFn = (token: string) => Promise<{ error: unknown }>;

const plain = (body: string, status: number, extra: Record<string, string> = {}) =>
  new Response(body, {
    status,
    headers: { "Content-Type": "text/plain; charset=utf-8", "Cache-Control": "no-store", ...extra },
  });

export async function handleUnsubscribe(request: Request, unsubscribe: UnsubscribeFn) {
  if (request.method !== "POST") return plain("Method not allowed", 405, { Allow: "POST" });
  const token = new URL(request.url).searchParams.get("token");
  if (!isUnsubscribeToken(token)) return plain("Invalid unsubscribe link", 400);
  const { error } = await unsubscribe(token);
  if (error) {
    // Never log the token: anyone reading the log could reuse it.
    console.error("unsubscribe failed", { category: "database" });
    return plain("Unsubscribe is not available right now. Please try again.", 503);
  }
  // The same answer for unknown tokens, so this never reveals which ones exist.
  return plain("You will no longer get Sneaker Signal reminder emails.", 200);
}
