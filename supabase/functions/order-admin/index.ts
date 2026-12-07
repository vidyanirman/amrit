import { createClient } from "https://esm.sh/@supabase/supabase-js@2";

const cors = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type",
  "Access-Control-Allow-Methods": "GET, PATCH, OPTIONS",
};
const json = (data: unknown, status = 200) =>
  new Response(JSON.stringify(data), { status, headers: { ...cors, "Content-Type": "application/json" } });

Deno.serve(async (req) => {
  if (req.method === "OPTIONS") return new Response("ok", { headers: cors });
  if (!["GET", "PATCH"].includes(req.method)) return json({ error: "Method not allowed" }, 405);

  const authHeader = req.headers.get("Authorization") ?? "";
  const token = authHeader.replace(/^Bearer\s+/i, "");
  if (!token) return json({ error: "Admin sign-in required." }, 401);

  const url = Deno.env.get("SUPABASE_URL")!;
  const anon = Deno.env.get("SUPABASE_ANON_KEY")!;
  const service = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!;
  const authClient = createClient(url, anon);
  const { data: userData, error: authError } = await authClient.auth.getUser(token);
  if (authError || !userData.user) return json({ error: "Invalid admin session." }, 401);

  const allowed = (Deno.env.get("ADMIN_EMAILS") ?? "").split(",").map((v) => v.trim().toLowerCase()).filter(Boolean);
  if (!userData.user.email || !allowed.includes(userData.user.email.toLowerCase())) {
    return json({ error: "This account is not authorized for order administration." }, 403);
  }

  const db = createClient(url, service);
  if (req.method === "GET") {
    const { data, error } = await db.from("editnex_orders")
      .select("order_code,customer_name,customer_phone,customer_email,service_name,amount_paise,status,payment_method,payment_status,created_at")
      .order("created_at", { ascending: false }).limit(200);
    if (error) return json({ error: "Could not load orders." }, 500);
    return json({ orders: data });
  }

  try {
    const { orderCode, status, paymentStatus, note } = await req.json();
    const allowedStatus = ["order_placed","confirmed","processing","work_in_progress","completed","cancelled"];
    const allowedPayment = ["pending","awaiting_verification","paid","failed","refunded"];
    if (typeof orderCode !== "string" ||
        (status && !allowedStatus.includes(status)) ||
        (paymentStatus && !allowedPayment.includes(paymentStatus))) {
      return json({ error: "Invalid order update." }, 400);
    }

    const patch: Record<string, unknown> = { updated_at: new Date().toISOString() };
    if (status) patch.status = status;
    if (paymentStatus) patch.payment_status = paymentStatus;

    const { data: order, error } = await db.from("editnex_orders").update(patch)
      .eq("order_code", orderCode).select("id,order_code,status,payment_status").single();
    if (error || !order) return json({ error: "Order not found or update failed." }, 404);

    await db.from("editnex_order_updates").insert({
      order_id: order.id,
      status: order.status,
      note: String(note ?? "Order updated by admin").slice(0, 500),
    });
    return json({ order });
  } catch {
    return json({ error: "Invalid request body." }, 400);
  }
});
