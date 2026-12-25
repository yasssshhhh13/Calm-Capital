/**
 * After a confirmed payment (any gateway): grant/extend access, send the
 * purchase email (sent once per payment) and credit the creator code.
 * Safe to call more than once for the same payment (checkout + webhook).
 */
import { grantAccess } from "./subscription.js";
import { sendPurchaseEmail } from "./purchaseEmail.js";
import { recordSale, normCode } from "./creators.js";

export async function fulfilPayment({ uid, email, name, planId, paymentId, orderId, amount, currency, method, creator }) {
  const rec = await grantAccess({ uid, email, planId, paymentId, orderId, amount, currency });
  await sendPurchaseEmail({ email, name, planId, amount, currency, paymentId, orderId, method, until: rec.until })
    .catch((e) => console.error("[fulfil] email", e?.message || e));
  if (creator) {
    await recordSale(normCode(creator), { paymentId, plan: planId, amount, currency, buyerEmail: email, uid })
      .catch((e) => console.error("[fulfil] creator sale", e?.message || e));
  }
  return rec;
}
