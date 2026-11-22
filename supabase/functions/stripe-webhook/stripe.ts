// Stripe webhook helpers, kept free of Deno APIs so they can be unit-tested
// (src/lib/__tests__/payments.test.ts).

export const TOLERANCE_SECONDS = 300;

/**
 * Checks a `Stripe-Signature` header (`t=<unix seconds>,v1=<hex HMAC-SHA256 of "t.payload">`, with
 * several v1 entries while a secret rolls over) against the endpoint secret, and that it was made
 * within the last few minutes, so a captured request can't be replayed later.
 */
export async function verifyStripeSignature(payload: string, header: string, secret: string, nowSeconds = Date.now() / 1000): Promise<boolean> {
  const parts = Object.fromEntries(header.split(',').map((kv) => kv.split('=') as [string, string]));
  const t = Number(parts.t);
  const sig = header.split(',').filter((kv) => kv.startsWith('v1=')).map((kv) => kv.slice(3));
  if (!t || !sig.length || Math.abs(nowSeconds - t) > TOLERANCE_SECONDS) return false;
  const expected = await hmacHex(secret, `${t}.${payload}`);
  return sig.some((s) => timingSafeEqual(s, expected));
}

export async function hmacHex(secret: string, message: string): Promise<string> {
  const key = await crypto.subtle.importKey('raw', new TextEncoder().encode(secret), { name: 'HMAC', hash: 'SHA-256' }, false, ['sign']);
  const mac = await crypto.subtle.sign('HMAC', key, new TextEncoder().encode(message));
  return [...new Uint8Array(mac)].map((b) => b.toString(16).padStart(2, '0')).join('');
}

export function timingSafeEqual(a: string, b: string): boolean {
  if (a.length !== b.length) return false;
  let diff = 0;
  for (let i = 0; i < a.length; i++) diff |= a.charCodeAt(i) ^ b.charCodeAt(i);
  return diff === 0;
}

/** How to settle an order: paid or not, and whether it was a delayed payment (the buyer is told in the app). */
export interface Settlement {
  session: string;
  paid: boolean;
  /** A delayed payment method (e.g. a bank debit) finished later: succeeded or failed. */
  delayed?: true;
}

/**
 * What an event means for its order: paid, gave up, or nothing to do (null). A completed
 * session that hasn't actually been paid (a delayed payment method) settles nothing yet;
 * Stripe follows it with checkout.session.async_payment_succeeded or ..._failed.
 */
export function settlementFor(event: unknown): Settlement | null {
  const e = event as { type?: string; data?: { object?: { id?: unknown; payment_status?: unknown } } } | null;
  const session = e?.data?.object;
  if (!session || typeof session.id !== 'string' || !session.id) return null;
  if (e?.type === 'checkout.session.completed' && session.payment_status === 'paid') return { session: session.id, paid: true };
  if (e?.type === 'checkout.session.expired') return { session: session.id, paid: false };
  if (e?.type === 'checkout.session.async_payment_succeeded') return { session: session.id, paid: true, delayed: true };
  if (e?.type === 'checkout.session.async_payment_failed') return { session: session.id, paid: false, delayed: true };
  return null;
}

type RpcResult = { error: { message: string } | null };
export type SettleRpc = (fn: 'settle_order' | 'settle_delayed_payment', args: { sid: string; paid: boolean }) => Promise<RpcResult>;

/**
 * The webhook itself, without Deno APIs (index.ts wires in the secret and a
 * service-role client): checks Stripe's signature, then settles the order.
 * settle_order() settles the whole order (every purchase in a bundle, or a
 * gift) and gives back the coupon use when it didn't go through;
 * settle_delayed_payment() does the same for delayed payments and also tells
 * the buyer in the app.
 */
export async function handleStripeWebhook(
  body: string,
  signature: string,
  deps: { secret?: string; rpc: SettleRpc; nowSeconds?: number },
): Promise<{ status: number; body: Record<string, unknown> }> {
  if (!deps.secret) return { status: 503, body: { error: 'Webhook not configured' } };
  if (!(await verifyStripeSignature(body, signature, deps.secret, deps.nowSeconds))) return { status: 400, body: { error: 'Bad signature' } };
  let event: unknown;
  try {
    event = JSON.parse(body);
  } catch {
    return { status: 400, body: { error: 'Bad request' } };
  }
  const settle = settlementFor(event);
  if (settle) {
    const { error } = await deps.rpc(settle.delayed ? 'settle_delayed_payment' : 'settle_order', { sid: settle.session, paid: settle.paid });
    if (error) return { status: 500, body: { error: error.message } };
  }
  return { status: 200, body: { received: true } };
}
