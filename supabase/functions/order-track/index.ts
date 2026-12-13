import { createClient } from "https://esm.sh/@supabase/supabase-js@2";

const cors = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type",
  "Access-Control-Allow-Methods": "POST, OPTIONS",
};
const json = (data: unknown, status = 200) =>
  new Response(JSON.stringify(data), { status, headers: { ...cors, "Content-Type": "application/json" } });

async function sha256(value: string) {
  const digest = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(value));
  return [...new Uint8Array(digest)].map((b) => b.toString(16).padStart(2, "0")).join("");
}

Deno.serve(async (req) => {
  if (req.method === "OPTIONS") return new Response("ok", { headers: cors });
  if (req.method !== "POST") return json({ error: "Method not allowed" }, 405);

  try {
    const { orderCode, trackingToken } = await req.json();
    if (typeof orderCode !== "string" || typeof trackingToken !== "string" ||
        orderCode.length > 40 || trackingToken.length < 32 || trackingToken.length > 128) {
      return json({ error: "Enter a valid Order ID and tracking token." }, 400);
    }

    const supabase = createClient(Deno.env.get("SUPABASE_URL")!, Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!);
    const { data: order, error } = await supabase.from("editnex_orders")
      .select("id,order_code,service_name,amount_paise,status,payment_method,payment_status,created_at,updated_at,tracking_token_hash")
      .eq("order_code", orderCode.trim().toUpperCase()).maybeSingle();

    if (error || !order || order.tracking_token_hash !== await sha256(trackingToken)) {
      return json({ error: "Order not found. Check your Order ID and private tracking token." }, 404);
    }

    const { data: updates } = await supabase.from("editnex_order_updates")
      .select("status,note,created_at").eq("order_id", order.id).order("created_at", { ascending: true });

    const { tracking_token_hash: _secret, id: _id, ...safeOrder } = order;
    return json({ order: safeOrder, updates: updates ?? [] });
  } catch (error) {
    console.error("order-track:", error);
    return json({ error: "Unable to track this order right now." }, 500);
  }
});
