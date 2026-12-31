import { redirect } from "next/navigation";
import { CustomerOnboarding } from "@/components/customer-onboarding";
import { createClient } from "@/lib/supabase/server";

export default async function SignupPage({ searchParams }: { searchParams: Promise<{ error?: string; next?: string }> }) {
  const supabase = await createClient();
  const { data: { user } } = await supabase.auth.getUser();
  const params = await searchParams;
  const basket = params?.next === "/basket";
  if (user) redirect(basket ? "/basket" : "/account");
  return <CustomerOnboarding basket={basket} error={params.error} />;
}
