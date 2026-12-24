import { bindings, db } from "@/lib/data";
import { backupTables } from "@/lib/exports";

export const dynamic = "force-dynamic";
const headers = { "Cache-Control": "no-store" };
export async function GET() {
  try {
    const configured = bindings();
    const administrators = (configured.HOLYHUB_ADMIN_EMAILS ?? "").split(",").map(value => value.trim()).filter(value => /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(value));
    if (!configured.BUCKET || !administrators.length) return Response.json({ ready: false }, { status: 503, headers });
    const tables = await db().batch(backupTables.map(table => db().prepare(`SELECT 1 FROM ${table} LIMIT 1`)));
    if (tables.some(table => !table.success)) throw new Error("Schema unavailable");
    await configured.BUCKET.head("holyhub/health");
    return Response.json({ ready: true, payments: false, identity: "ChatGPT", storage: "Sites" }, { headers });
  } catch {
    return Response.json({ ready: false }, { status: 503, headers });
  }
}
