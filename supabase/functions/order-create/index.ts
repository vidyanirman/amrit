import { createClient } from "https://esm.sh/@supabase/supabase-js@2";

const cors = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type",
  "Access-Control-Allow-Methods": "POST, OPTIONS",
};

const catalogue: Record<string, { name: string; price: number }> = {
  thumbnail: { name: "YouTube Thumbnail", price: 19900 },
  logo: { name: "Logo Design", price: 49900 },
  poster: { name: "Social Media Poster", price: 29900 },
  banner: { name: "YouTube Banner", price: 39900 },
  branding: { name: "Business Branding", price: 99900 },
  website: { name: "Website Development", price: 299900 },
};

const json = (data: unknown, status = 200) =>
  new Response(JSON.stringify(data), {
    status,
    headers: { ...cors, "Content-Type": "application/json" },
  });

async function sha256(value: string) {
  const bytes = new TextEncoder().encode(value);
  const digest = await crypto.subtle.digest("SHA-256", bytes);
  return [...new Uint8Array(digest)].map((b) => b.toString(16).padStart(2, "0")).join("");
}

function randomToken(bytes = 32) {
  const data = crypto.getRandomValues(new Uint8Array(bytes));
  return [...data].map((b) => b.toString(16).padStart(2, "0")).join("");
}

Deno.serve(async (req) => {
  if (req.method === "OPTIONS") return new Response("ok", { headers: cors });
  if (req.method !== "POST") return json({ error: "Method not allowed" }, 405);

  try {
    const body = await req.json();
    const name = String(body.name ?? "").trim().slice(0, 80);
    const phone = String(body.phone ?? "").replace(/[^0-9+]/g, "").slice(0, 16);
    const email = String(body.email ?? "").trim().slice(0, 160);
    const serviceCode = String(body.serviceCode ?? "");
    const requirements = String(body.requirements ?? "").trim().slice(0, 2000);
    const paymentMethod = String(body.paymentMethod ?? "");
    const service = catalogue[serviceCode];

    if (name.length < 2 || phone.length < 10 || !service || !["online", "manual"].includes(paymentMethod)) {
      return json({ error: "Please provide valid customer details, service and payment method." }, 400);
    }
    if (email && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
      return json({ error: "Please enter a valid email address." }, 400);
    }

    const supabase = createClient(
      Deno.env.get("SUPABASE_URL")!,
      Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!,
      { auth: { persistSession: false } },
    );

    const trackingToken = randomToken();
    const tokenHash = await sha256(trackingToken);
    const date = new Date();
    const ymd = date.toISOString().slice(0, 10).replaceAll("-", "");
    const suffix = crypto.randomUUID().replaceAll("-", "").slice(0, 6).toUpperCase();
    const orderCode = `EDX-${ymd}-${suffix}`;

    const { data, error } = await supabase.from("editnex_orders").insert({
      order_code: orderCode,
      tracking_token_hash: tokenHash,
      customer_name: name,
      customer_phone: phone,
      customer_email: email || null,
      service_code: serviceCode,
      service_name: service.name,
      amount_paise: service.price,
      requirements,
      payment_method: paymentMethod,
      payment_status: paymentMethod === "manual" ? "awaiting_verification" : "pending",
    }).select("order_code,service_name,amount_paise,status,payment_status,created_at").single();

    if (error) throw error;

    await supabase.from("editnex_order_updates").insert({
      order_id: (await supabase.from("editnex_orders").select("id").eq("order_code", orderCode).single()).data?.id,
      status: "order_placed",
      note: "Your order has been received.",
    });

    return json({
      order: data,
      trackingToken,
      message: "Order created. Save your Order ID and private tracking token.",
      onlinePaymentReady: false,
    }, 201);
  } catch (error) {
    console.error("order-create:", error);
    return json({ error: "Unable to create order right now. Please try again." }, 500);
  }
});
