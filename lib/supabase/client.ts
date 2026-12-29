import { createBrowserClient } from "@supabase/ssr";
import { stagingConfig } from "@/lib/pilot-access";

export function createClient() {
  const { url, key } = stagingConfig();
  return createBrowserClient(url, key);
}
