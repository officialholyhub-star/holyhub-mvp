"use server";

import { requireUser } from "@/lib/auth/require-user";

export async function requestClosure(_previous: string, form: FormData) {
  const { supabase } = await requireUser({ allowUnconfirmed: true });
  if (form.get("confirmation") !== "DELETE" || form.get("acknowledged") !== "yes") {
    return "Type DELETE and confirm that you understand the consequences.";
  }
  const { data, error } = await supabase.rpc("request_account_closure");
  if (error || !data) return "We could not confirm your request. Please try again.";
  return `Request recorded. Your reference is ${data}. Your account remains active pending review.`;
}
