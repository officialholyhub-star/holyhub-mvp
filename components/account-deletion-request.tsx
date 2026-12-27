"use client";

import Link from "next/link";
import { useActionState } from "react";
import { requestClosure } from "@/app/account/delete/actions";

export function AccountDeletionRequest() {
  const [message, action, pending] = useActionState(requestClosure, "");
  return <form className="form" action={action}>
    <h2>Are you sure?</h2>
    <p>This records a request for review and does not delete your account immediately. We will verify your identity and check outstanding obligations before closure.</p>
    <label htmlFor="delete-confirmation">Type DELETE to confirm</label>
    <input id="delete-confirmation" name="confirmation" pattern="DELETE" required autoComplete="off" />
    <label><input type="checkbox" name="acknowledged" value="yes" required /> I understand deletion is permanent and HolyHub may retain records where legitimately required.</label>
    <div className="row-actions">
      <Link className="button button-quiet" href="/account">Cancel</Link>
      <button className="button button-secondary" disabled={pending} type="submit">Request account deletion</button>
    </div>
    <p role="status">{message}</p>
  </form>;
}
