# Editnex Order Management — setup

## Files
- `orders.html`: customer service catalogue, order form and private-token tracking.
- `orders-admin.html`: admin sign-in, order list and status/payment management.
- `supabase/orders-schema.sql`: private order tables and indexes.
- `supabase/functions/order-create/index.ts`: server-side fixed-price order creation.
- `supabase/functions/order-track/index.ts`: Order ID + private token tracking.
- `supabase/functions/order-admin/index.ts`: admin-only order management.

## 1. Database
Run `supabase/orders-schema.sql` in the Supabase SQL Editor.

## 2. Deploy Edge Functions
Deploy the three folders under `supabase/functions` as Supabase Edge Functions:
- `order-create`
- `order-track`
- `order-admin`

The functions use the Supabase-provided `SUPABASE_URL`, `SUPABASE_ANON_KEY` and `SUPABASE_SERVICE_ROLE_KEY` environment variables. Never place the service-role key in website HTML or GitHub.

## 3. Admin access
Create an admin account using the existing Supabase Auth sign-up flow. Then set the Edge Function secret `ADMIN_EMAILS` to a comma-separated list of the exact authorized admin email addresses. Only those addresses can call the admin function. Do not expose the service-role key.

## 4. Prices
The current fixed prices are set in both the customer catalogue and the server-side allowlist. Server-side prices are authoritative:
- YouTube Thumbnail: ₹199
- Logo Design: ₹499
- Social Media Poster: ₹299
- YouTube Banner: ₹399
- Business Branding: ₹999
- Website Development: ₹2,999

To change a price, update the server catalogue in `order-create/index.ts` and the display catalogue in `orders.html` together.

## 5. Payments
Manual payment orders can be created now and are marked `awaiting_verification`. Admin must verify the payment independently before marking it paid.

Online checkout is intentionally not enabled in this first code pass. Before accepting real online payments, the business owner/guardian should set up an authorized merchant account and complete the payment-gateway onboarding. Then add server-only gateway secrets, implement order creation + signed webhook verification, and test with gateway sandbox credentials. Never mark an order paid from a browser-only callback.

## 6. Customer tracking
The create function returns an Order ID and a random private tracking token. The database stores only the token's SHA-256 hash. The customer must save both values; the token is displayed once and is not recoverable by the admin.

## 7. Go-live checklist
- Run the SQL migration.
- Deploy all three Edge Functions.
- Set `ADMIN_EMAILS`.
- Test order creation and tracking using a non-production test order.
- Test unauthorized admin access is rejected.
- Configure online payment gateway separately before enabling that option.
- Check mobile and desktop layouts.
