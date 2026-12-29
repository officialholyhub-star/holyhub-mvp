import { INVITATION_ONLY } from "@/lib/private-pilot";
import { createServerClient } from "@supabase/ssr";
import { cookies } from "next/headers";

import { notFound } from "next/navigation";
import { invited, stagingConfig } from "@/lib/pilot-access";

export async function createClient() {
  const client = await loginClient();
  if (INVITATION_ONLY && !await invited(client)) notFound();
  return client;
}

// Only the standalone sign-in handler may start without an invitation check.
export async function loginClient() {
  const { url, key } = stagingConfig();
  const cookieStore = await cookies();

  return createServerClient(
    url,
    key,
    {
      cookies: {
        getAll() {
          return cookieStore.getAll();
        },
        setAll(cookiesToSet) {
          try {
            cookiesToSet.forEach(({ name, value, options }) =>
              cookieStore.set(name, value, options)
            );
          } catch {
            // Server Components cannot always write cookies. The root proxy refreshes sessions.
          }
        },
      },
    }
  );
}
