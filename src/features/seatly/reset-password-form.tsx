import { Link, useNavigate } from "@tanstack/react-router";
import { useState, type FormEvent } from "react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { supabase } from "@/integrations/supabase/client";
import { useSession } from "./session";

export function ResetPasswordForm() {
  const { ready, recovering } = useSession();
  const [password, setPassword] = useState("");
  const [repeat, setRepeat] = useState("");
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const navigate = useNavigate();

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!recovering || busy) return;
    if (password.length < 8 || password !== repeat) {
      setError("Use at least 8 characters and make sure both passwords match.");
      return;
    }
    setBusy(true);
    setError("");
    try {
      const result = await supabase.auth.updateUser({ password });
      if (result.error) throw result.error;
      const signOut = await supabase.auth.signOut({ scope: "local" });
      if (signOut.error) throw signOut.error;
      toast.success("Password updated. Sign in with your new password.");
      await navigate({ to: "/auth", replace: true });
    } catch (err) {
      setError(
        err instanceof Error ? err.message : "Unable to update your password. Please try again.",
      );
    } finally {
      setBusy(false);
    }
  }

  return (
    <main className="page-width flex min-h-[70vh] items-center justify-center">
      {!ready ? (
        <p role="status">Checking your recovery link…</p>
      ) : !recovering && !busy ? (
        <div className="w-full max-w-sm space-y-5">
          <h1 className="text-2xl font-bold">Reset your password</h1>
          <p className="text-muted-foreground">
            Request a password reset email, then open the link from your inbox.
          </p>
          <Button asChild>
            <Link to="/auth" search={{ mode: "forgot" }}>
              Request a reset link
            </Link>
          </Button>
        </div>
      ) : (
        <form onSubmit={submit} className="w-full max-w-sm space-y-5">
          <h1 className="text-2xl font-bold">Set a new password</h1>
          <label className="form-label">
            New password
            <input
              className="form-input mt-2"
              type="password"
              autoComplete="new-password"
              minLength={8}
              maxLength={128}
              required
              value={password}
              onChange={(e) => setPassword(e.target.value)}
            />
          </label>
          <label className="form-label">
            Confirm password
            <input
              className="form-input mt-2"
              type="password"
              autoComplete="new-password"
              minLength={8}
              maxLength={128}
              required
              value={repeat}
              onChange={(e) => setRepeat(e.target.value)}
            />
          </label>
          {error && (
            <p className="form-error" role="alert">
              {error}
            </p>
          )}
          <Button type="submit" className="primary-action" disabled={busy}>
            {busy ? "Updating…" : "Update password"}
          </Button>
        </form>
      )}
    </main>
  );
}
