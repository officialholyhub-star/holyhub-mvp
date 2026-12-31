"use client";

import { useState } from "react";
import { clearTabDrafts } from "@/lib/form-drafts";
import { createClient } from "@/lib/supabase/client";

export function LogoutButton() {
  const [pending, setPending] = useState(false);
  const [error, setError] = useState("");

  async function handleLogout() {
    setPending(true);
    setError("");

    try {
      const supabase = createClient();
      const { error: signOutError } = await supabase.auth.signOut();
      if (signOutError) throw signOutError;

      clearTabDrafts();
      window.location.replace("/");
    } catch {
      setError("Unable to log out. Please try again.");
      setPending(false);
    }
  }

  return (
    <>
      <button type="button" onClick={handleLogout} disabled={pending}>
        {pending ? "Logging out..." : "Log out"}
      </button>
      {error && <span role="alert">{error}</span>}
    </>
  );
}
