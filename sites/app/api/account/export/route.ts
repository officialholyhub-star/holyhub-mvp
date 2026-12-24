import { apiMember, privateHeaders } from "@/lib/api-member";
import { all, one, type Business } from "@/lib/data";

export const dynamic = "force-dynamic";
export async function GET() {
  try {
    const user = await apiMember();
    if (!user) return Response.json({ error: "Sign in with your active HolyHub account." }, { status: 403, headers: privateHeaders });
    const business = await one<Business>("SELECT * FROM hh_businesses WHERE owner_id=?", user.id);
    const products = business ? await all("SELECT * FROM hh_products WHERE business_id=?", business.id) : [];
    const photos = business ? await all("SELECT i.id,i.product_id,i.created_at FROM hh_photos i JOIN hh_products p ON p.id=i.product_id WHERE p.business_id=?", business.id) : [];
    const notifications = await all("SELECT id,message,created_at FROM hh_notifications WHERE user_id=? ORDER BY created_at", user.id);
    return Response.json({ exportedAt: new Date().toISOString(), profile: user, business, products, photos, notifications }, { headers: { ...privateHeaders, "Content-Disposition": "attachment; filename=holyhub-my-information.json" } });
  } catch {
    return Response.json({ error: "Your information could not be exported. Try again or contact HolyHub." }, { status: 503, headers: privateHeaders });
  }
}
