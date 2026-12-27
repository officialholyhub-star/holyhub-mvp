import { NextResponse } from "next/server";
import { requireRole } from "@/lib/auth/require-user";
import { buildCsv, formatDeliveryAddress } from "@/lib/fulfilment";

const UUID_PATTERN = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export async function GET(request: Request) {
  function exportFailure(message: string, status: number) {
    if (request.headers.get("accept")?.includes("text/html")) return NextResponse.redirect(new URL(`/lister/orders?error=${encodeURIComponent(message)}`, request.url));
    return NextResponse.json({ error: message }, { status });
  }
  const { supabase, user } = await requireRole("lister");
  const url = new URL(request.url);
  const scope = url.searchParams.get("scope") ?? "unfulfilled";
  if (scope !== "selected" && scope !== "unfulfilled") {
    return exportFailure("Invalid export scope.", 400);
  }
  const selectedIds = url.searchParams.getAll("ids").flatMap((value) => value.split(",")).filter((id) => UUID_PATTERN.test(id));
  if (scope === "selected" && selectedIds.length === 0) {
    return exportFailure("Select at least one seller order to export.", 400);
  }

  let query = supabase
    .from("seller_fulfilment")
    .select("id, order_id, carrier, carrier_other, created_at, orders")
    .eq("seller_user_id", user.id);
  if (scope === "selected") query = query.in("id", selectedIds);
  query = query.in("fulfilment_status", ["pending", "packed", "dispatched"]);
  const { data: sellerOrders, error: sellerOrderError } = await query.order("created_at", { ascending: false });
  if (sellerOrderError) return exportFailure("Orders could not be exported.", 500);

  const orderIds = (sellerOrders ?? []).map((order) => order.order_id);
  const { data: items, error: itemError } = orderIds.length
    ? await supabase.from("order_items").select("order_id, product_id, product_name, quantity, variant_size").eq("seller_user_id", user.id).in("order_id", orderIds)
    : { data: [], error: null };
  if (itemError) return exportFailure("Order items could not be exported.", 500);

  if ((sellerOrders ?? []).some(order => { const parent = Array.isArray(order.orders) ? order.orders[0] : order.orders; return !parent?.delivery_address_line1 || !(items ?? []).some(item => item.order_id === order.order_id); })) return exportFailure("Order details are incomplete. Refresh or contact HolyHub before exporting.", 500);
  const orderById = new Map((sellerOrders ?? []).map((order) => [order.order_id, order]));
  const rows = (items ?? []).map((item) => {
    const sellerOrder = orderById.get(item.order_id);
    const orderRecord = sellerOrder && (Array.isArray(sellerOrder.orders) ? sellerOrder.orders[0] : sellerOrder.orders);
    const carrier = sellerOrder?.carrier === "Other" ? sellerOrder.carrier_other : sellerOrder?.carrier;
    return [
      item.order_id,
      orderRecord?.delivery_recipient_name ?? "Customer",
      orderRecord ? formatDeliveryAddress(orderRecord) : "",
      item.product_name,
      "",
      item.variant_size ?? "",
      item.quantity,
      "",
      carrier ?? "",
      orderRecord?.created_at ?? sellerOrder?.created_at ?? "",
    ];
  });

  const csv = buildCsv([
    "Order ID",
    "Customer name",
    "Delivery address",
    "Product name",
    "SKU",
    "Variant/size",
    "Quantity",
    "Weight",
    "Shipping/delivery method",
    "Order date",
  ], rows);
  return new NextResponse(csv, {
    headers: {
      "Content-Type": "text/csv; charset=utf-8",
      "Content-Disposition": `attachment; filename="holyhub-orders-${scope}.csv"`,
      "Cache-Control": "no-store",
    },
  });
}
