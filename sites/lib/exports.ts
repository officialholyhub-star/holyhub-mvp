import { Zip, ZipPassThrough } from "fflate";
import { bindings, db } from "./data";

// This fixed list is also the restore order. Never accept a table name from a request.
export const backupTables = ["hh_members", "hh_businesses", "hh_products", "hh_photos", "hh_events", "hh_notifications", "hh_audit", "hh_limits"] as const;
export type BackupDatabase = Record<(typeof backupTables)[number], Record<string, unknown>[]>;
const encoder = new TextEncoder();
const hash = async (bytes: Uint8Array) => Array.from(new Uint8Array(await crypto.subtle.digest("SHA-256", bytes as BufferSource)), byte => byte.toString(16).padStart(2, "0")).join("");

export async function databaseSnapshot(): Promise<BackupDatabase> {
  // D1 batch executes transactionally: database tables belong to one snapshot.
  const result = await db().batch(backupTables.map(table => db().prepare(`SELECT * FROM ${table} LIMIT 25001`)));
  if (result.some(table => !table.success || table.results.length > 25000)) throw new Error("Use a provider-managed export for this database size.");
  return Object.fromEntries(backupTables.map((table, index) => [table, result[index].results])) as BackupDatabase;
}

export function backupStream(snapshot: BackupDatabase) {
  let cancelled = false;
  let resume: (() => void) | undefined;
  let zip: Zip;
  return new ReadableStream<Uint8Array>({
    start(controller) {
      // Do not return the producer promise: pull() must run while export is active.
      void (async () => {
      const demand = async () => {
        while (!cancelled && (controller.desiredSize ?? 0) <= 0) await new Promise<void>(resolve => { resume = resolve; });
        if (cancelled) throw new Error("Download cancelled.");
      };
      try {
        zip = new Zip((error, bytes, final) => {
          if (cancelled) return;
          if (error) { cancelled = true; controller.error(error); return; }
          if (bytes.length) controller.enqueue(bytes);
          if (final) controller.close();
        });
        const files: { path: string; size: number; sha256: string }[] = [];
        const add = async (path: string, bytes: Uint8Array) => {
          await demand();
          files.push({ path, size: bytes.length, sha256: await hash(bytes) });
          const entry = new ZipPassThrough(path);
          zip.add(entry);
          entry.push(bytes, true);
        };
        await add("database.json", encoder.encode(JSON.stringify(snapshot)));
        for (const photo of snapshot.hh_photos) {
          if (typeof photo.id !== "string" || !/^[a-f0-9-]{36}$/.test(photo.id) || typeof photo.object_key !== "string") throw new Error("Invalid photo record.");
          await demand();
          const object = await bindings().BUCKET.get(photo.object_key);
          // An export with a missing object must fail, rather than silently omitting it.
          if (!object || object.size > 4_000_000) throw new Error("A photo was unavailable during backup. Retry during a quiet period.");
          await add(`photos/${photo.id}.png`, new Uint8Array(await object.arrayBuffer()));
        }
        await demand();
        const manifest = new ZipPassThrough("manifest.json");
        zip.add(manifest);
        manifest.push(encoder.encode(JSON.stringify({ format: "holyhub-backup", version: 1, projectId: "appgprj_6a8d1bb958ec8191bcc942bec6c48a65", createdAt: new Date().toISOString(), files })), true);
        zip.end();
      } catch (error) {
        zip?.terminate();
        if (!cancelled) controller.error(error);
      }
      })();
    },
    pull() { resume?.(); resume = undefined; },
    cancel() { cancelled = true; resume?.(); zip?.terminate(); },
  }, new ByteLengthQueuingStrategy({ highWaterMark: 262144 }));
}
