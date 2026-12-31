import { SHOP_FIELDS, shopRequirements, shopDefaults, shopDraft } from "@/lib/shop-setup";
import { getListerApplication } from "@/lib/lister-applications";
import { ErrorRecovery } from "@/components/error-recovery";
import { requireRole } from "@/lib/auth/require-user";
import { saveStorefront } from "@/app/lister/storefront/actions";
import { StorefrontForm } from "@/components/storefront-form";

export const dynamic = "force-dynamic";

export default async function StorefrontPage({ searchParams }: { searchParams: Promise<{ onboarding?: string }> }) {
  const params = await searchParams;
  const { supabase, user } = await requireRole("lister");
  const { data: storefront, error } = await supabase.from("lister_storefronts").select(SHOP_FIELDS).eq("user_id", user.id).maybeSingle();

  const progress = await supabase.from("lister_progress").select("shop_revision,shop_base,shop_draft").eq("user_id", user.id).maybeSingle();
  if (error || progress.error) return <ErrorRecovery title="We couldn’t load these details" message="Please refresh before editing or continuing. Your saved details could not be checked." href="/lister" label="Return to dashboard" />;
  const prefill = shopRequirements(storefront).length ? await getListerApplication(supabase, user.id) : null;
  return (
    <section className="auth-wrap">
      <div className="card">
        <div className="card-header">
          <p className="eyebrow">Your storefront</p>
          <h2>{storefront ? "Storefront details" : "Set up your shop"}</h2>
          <p>{storefront ? "This information is shown with your published products." : "Add your shop name, description and delivery details before listing your first product."}</p>
        </div>
        {prefill?.error && <p role="alert">We couldn’t load your application. Refresh to try again.</p>}
        <StorefrontForm key={JSON.stringify([user.id, progress.data?.shop_revision, storefront?.updated_at])} staleDraft={Boolean(progress.data?.shop_draft && progress.data.shop_base !== (storefront?.updated_at ?? null))} action={saveStorefront} userId={user.id}
          revision={progress.data?.shop_revision ?? 0} updatedAt={storefront?.updated_at ?? null}
          savedDraft={progress.data?.shop_draft ? shopDraft(progress.data.shop_draft, user.id, storefront?.logo_url) : undefined}
          storefront={shopDefaults(storefront, prefill?.application)} onboarding={params.onboarding === "1"} />
      </div>
    </section>
  );
}