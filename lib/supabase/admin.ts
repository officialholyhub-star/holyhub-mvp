import { stagingConfig, stageRef } from "@/lib/pilot-access";
import { createClient } from "@supabase/supabase-js";

export function createAdminClient() {
  const { url } = stagingConfig();
  const serviceRoleKey = process.env.PILOT_SERVICE_ROLE_KEY;
  if (!url || !serviceRoleKey) throw new Error("Supabase server credentials are not configured.");

  // Only a project-bound staging JWT. Supabase verifies its signature.
  const claims = JSON.parse(Buffer.from(serviceRoleKey.split(".")[1], "base64url").toString());
  if (claims.ref !== stageRef || claims.role !== "service_role") throw new Error("Wrong pilot credentials");
  return createClient(url, serviceRoleKey, {
    auth: { autoRefreshToken: false, persistSession: false },
  });
}