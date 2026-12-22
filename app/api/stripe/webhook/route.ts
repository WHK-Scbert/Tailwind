// Stripe calls this when a payment or subscription changes. It is public (see proxy.ts):
// the signature on the raw body, checked against STRIPE_WEBHOOK_SECRET, is what proves the sender.
import { getStripe, handleStripeEvent } from "@/lib/billing/stripe";

export const dynamic = "force-dynamic";

export async function POST(req: Request) {
  const secret = process.env.STRIPE_WEBHOOK_SECRET;
  const signature = req.headers.get("stripe-signature");
  if (!secret || !process.env.STRIPE_SECRET_KEY) return Response.json({ error: "Billing is not set up." }, { status: 503 });
  if (!signature) return Response.json({ error: "Missing signature." }, { status: 400 });

  const payload = await req.text();
  let event;
  try {
    event = await getStripe().webhooks.constructEventAsync(payload, signature, secret);
  } catch {
    return Response.json({ error: "Bad signature." }, { status: 400 });
  }
  try {
    await handleStripeEvent(event);
  } catch (e) {
    // A 500 makes Stripe send the event again later.
    console.error(`Stripe webhook ${event.type} failed`, e);
    return Response.json({ error: "Could not process the event." }, { status: 500 });
  }
  return Response.json({ received: true });
}
