import { NextResponse } from "next/server";
import { createClient } from "@/lib/supabase/server";
import { parsePrivateImageReference } from "@/lib/private-images";
export const dynamic = "force-dynamic";
// Never use service_role: request session and storage.objects RLS gate every request.
export async function GET(_request: Request, context: { params: Promise<{ bucket: string; owner: string; filename: string }> }) {
  const { bucket, owner, filename } = await context.params;
  const image = parsePrivateImageReference("/api/private-images/" + bucket + "/" + owner + "/" + filename);
  if (!image) return new NextResponse(null, { status: 404 });
  const supabase = await createClient();
  const { data, error } = await supabase.storage.from(image.bucket).download(image.path);
  if (error || !data) return new NextResponse(null, { status: 404, headers: { "Cache-Control": "no-store" } });
  const type = ["image/jpeg", "image/png", "image/webp", "image/avif"].includes(data.type) ? data.type : "application/octet-stream";
  return new NextResponse(data, { headers: {
    "Content-Type": type, "Cache-Control": "private, no-store, max-age=0", "X-Content-Type-Options": "nosniff",
  } });
}
