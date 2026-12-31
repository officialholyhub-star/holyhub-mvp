"use server";
import { shopDraft, shopVersion } from "@/lib/shop-setup";
import { cookies } from "next/headers";
import { redirect } from "next/navigation";
import { requireRole } from "@/lib/auth/require-user";
import { onboardingCookie, onboardingStep } from "@/lib/lister-onboarding";
export async function syncShop(formData: FormData) {
  const { user, supabase } = await requireRole("lister");
  const version = shopVersion(formData);
  if (!version) return null;
  const fields = shopDraft(Object.fromEntries(formData), user.id);
  const result = await supabase.rpc("save_shop", {
    ...version, p_fields: fields, p_final: false, p_onboarding: true,
  });
  return result.error || result.data !== version.p_revision + 1 ? null : { revision: result.data };
}

export async function advanceOnboarding(formData: FormData) {
  const { user, supabase } = await requireRole("lister");
  const jar = await cookies();
  const step = onboardingStep(String(formData.get("step") ?? formData.get("resume_step")));
  if (step === 2 && formData.get("later") === "1" && formData.has("resume_step")) {
    if (!await syncShop(formData))
      redirect("/lister?error=Shop%20draft%20could%20not%20sync.%20Check%20your%20saved%20progress%20before%20retrying.");
    redirect("/lister?message=Shop%20draft%20saved.");
  }
  const { error } = await supabase.from("lister_progress").upsert({ user_id: user.id, step });
  if (error) redirect("/lister?error=Could%20not%20save%20progress");
  try { jar.set(onboardingCookie(user.id), `${step}:later`, { httpOnly: true, sameSite: "lax", secure: process.env.NODE_ENV === "production", path: "/", maxAge: 31536000 }); } catch { redirect("/lister?error=We%20couldn%E2%80%99t%20save%20your%20setup%20progress.%20Open%20shop%20setup%20to%20continue."); }
  redirect(formData.get("later") ? "/lister" : step === 6 && formData.get("open_product") === "1" ? "/lister/products/new?onboarding=1" : "/lister/onboarding");
}
