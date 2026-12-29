"use server";

import { PRIVATE_PILOT } from "@/lib/private-pilot";
import { redirect } from "next/navigation";
import { revalidatePath } from "next/cache";
import { requireUser } from "@/lib/auth/require-user";

const MAX_EMAIL_LENGTH = 254;

function clean(value: FormDataEntryValue | null) {
  return typeof value === "string" ? value.trim() : "";
}

function isValidEmail(email: string) {
  return email.length <= MAX_EMAIL_LENGTH && /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email);
}

export async function updateProfile(formData: FormData) {
  const fullName = clean(formData.get("full_name"));
  if (fullName.length > 100) redirect("/account?error=Name%20is%20too%20long.");

  const { supabase, user } = await requireUser();
  const { data: saved, error } = await supabase
    .from("profiles")
    .update({ full_name: fullName || null, updated_at: new Date().toISOString() })
    .eq("id", user.id).select("id").maybeSingle();

  if (error || !saved) redirect("/account?error=We%20couldn%E2%80%99t%20confirm%20your%20profile%20was%20saved.%20Refresh%20and%20check%20before%20trying%20again.");
  revalidatePath("/account");
  redirect("/account?message=Profile%20updated.");
}

export async function updateEmail(formData: FormData) {
  if (PRIVATE_PILOT) redirect("/account");
  const email = clean(formData.get("email")).toLowerCase();
  if (!isValidEmail(email)) redirect("/account?error=Enter%20a%20valid%20email.");

  const { supabase } = await requireUser();
  const { error } = await supabase.auth.updateUser({ email });
  if (error) redirect("/account?error=We%20couldn't%20update%20your%20email.");

  redirect("/account?message=Check%20your%20email%20to%20confirm%20the%20change.");
}
