import { apiMember, privateHeaders } from "@/lib/api-member";
import { backupStream, databaseSnapshot } from "@/lib/exports";

export const dynamic = "force-dynamic";
export async function GET() {
  try {
    if (!await apiMember(true)) return Response.json({ error: "Sign in with an active HolyHub administrator account." }, { status: 403, headers: privateHeaders });
    const snapshot = await databaseSnapshot();
    return new Response(backupStream(snapshot), { headers: { ...privateHeaders, "Content-Type": "application/zip", "Content-Disposition": `attachment; filename="holyhub-backup-${new Date().toISOString().replace(/[:.]/g, "-")}.zip"` } });
  } catch {
    return Response.json({ error: "Backup could not start. Check storage and try again." }, { status: 503, headers: privateHeaders });
  }
}
