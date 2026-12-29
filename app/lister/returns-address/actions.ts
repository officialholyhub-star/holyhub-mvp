"use server";

import { redirect } from "next/navigation";
import { requireRole } from "@/lib/auth/require-user";
import { returnsAddress } from "@/lib/returns-address";

export async function saveReturnsAddress(form: FormData) {
  const { supabase, user } = await requireRole("lister");
  const address = returnsAddress(form);
  if (!address) redirect("/lister/returns-address?invalid=1");
  const { error } = await supabase.from("lister_returns_addresses")
    .upsert({ user_id: user.id, ...address }, { onConflict: "user_id" });
  if (error) redirect("/lister/returns-address?failed=1");
  redirect("/lister/returns-address?saved=1");
}
