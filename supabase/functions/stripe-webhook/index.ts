// Stripe → Freerange: marks orders (purchases or gifts) paid, or cancelled, when Checkout finishes,
// including delayed payment methods (e.g. bank debits) that succeed or fail later, when the buyer
// is also told in the app. Verifies Stripe's signature, so it must be deployed with JWT
// verification off (see supabase/config.toml) and STRIPE_WEBHOOK_SECRET set. In the Stripe
// dashboard, send checkout.session.completed, checkout.session.expired,
// checkout.session.async_payment_succeeded and checkout.session.async_payment_failed.
import { createClient } from 'npm:@supabase/supabase-js@2';

import { json } from '../_shared/http.ts';
import { handleStripeWebhook } from './stripe.ts';

Deno.serve(async (req) => {
  const admin = createClient(Deno.env.get('SUPABASE_URL')!, Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!, { auth: { persistSession: false } });
  const res = await handleStripeWebhook(await req.text(), req.headers.get('stripe-signature') ?? '', {
    secret: Deno.env.get('STRIPE_WEBHOOK_SECRET'),
    rpc: async (fn, args) => {
      const { error } = await admin.rpc(fn, args);
      return { error };
    },
  });
  return json(res.body, res.status);
});
