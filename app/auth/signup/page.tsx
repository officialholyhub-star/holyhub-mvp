import { redirect } from "next/navigation";
import { CustomerOnboarding } from "@/components/customer-onboarding";
import { createClient } from "@/lib/supabase/server";

export default async function SignupPage({ searchParams }: { searchParams: Promise<{ error?: string }> }) {
  const supabase = await createClient();
  const { data: { user } } = await supabase.auth.getUser();
  if (user) redirect("/account");

  const params = await searchParams;
  return <CustomerOnboarding error={params.error} />;
}
