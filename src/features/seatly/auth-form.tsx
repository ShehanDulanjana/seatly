import { useState, type FormEvent } from "react";
import { Link } from "@tanstack/react-router";
import { ArrowRight, Mail, LockKeyhole, CheckCircle2 } from "lucide-react";
import { z } from "zod";

import { Button } from "@/components/ui/button";
import { loginOptions, type LoginKind } from "./login-options";
import { supabase } from "@/integrations/supabase/client";

type AuthMode = "login" | "signup" | "forgot";

export function AuthForm({
  kind,
  next,
  initialMode = "login",
  onSuccess,
}: {
  kind: LoginKind;
  next?: string | undefined;
  initialMode?: AuthMode | undefined;
  onSuccess: () => Promise<LoginKind | undefined>;
}) {
  const [mode, setMode] = useState<AuthMode>(initialMode);
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [wrongLogin, setWrongLogin] = useState<LoginKind>();
  const [sent, setSent] = useState(false);

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (busy) return;
    setError("");
    setWrongLogin(undefined);

    const parsed = z.string().trim().email().max(255).safeParse(email);

    if (!parsed.success) {
      setError("Enter a valid email address.");
      return;
    }

    if (mode === "signup" && password.length < 8) {
      setError("Use a password with at least 8 characters.");
      return;
    }

    const appUrl = new URL(import.meta.env.BASE_URL, window.location.origin);
    setBusy(true);

    try {
      if (mode === "forgot") {
        const result = await supabase.auth.resetPasswordForEmail(parsed.data, {
          redirectTo: new URL("reset-password", appUrl).href,
        });

        if (result.error) throw result.error;
        setSent(true);
      } else if (mode === "signup") {
        const result = await supabase.auth.signUp({
          email: parsed.data,
          password,
          options: { emailRedirectTo: appUrl.href },
        });

        if (result.error) throw result.error;

        if (result.data.session) {
          setWrongLogin(await onSuccess());
        } else {
          setSent(true);
        }
      } else {
        const result = await supabase.auth.signInWithPassword({
          email: parsed.data,
          password,
        });

        if (result.error) throw new Error("Unable to sign in with those credentials.");
        setWrongLogin(await onSuccess());
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : "Unable to sign in. Please try again.");
    } finally {
      setBusy(false);
    }
  }

  if (sent) {
    return (
      <div className="space-y-5 text-center">
        <CheckCircle2 className="mx-auto size-10 text-primary" />
        <h3 className="text-xl font-semibold">Check your inbox</h3>
        <p className="text-sm leading-6 text-muted-foreground">
          {mode === "forgot"
            ? "Follow the email link to set a new password."
            : "Confirm your email address to finish setting up your account."}
        </p>
        <Button
          variant="outline"
          onClick={() => {
            setSent(false);
            setMode("login");
          }}
        >
          Back to sign in
        </Button>
      </div>
    );
  }

  return (
    <form onSubmit={submit} className="space-y-5">
      <div>
        <h1 className="text-2xl font-bold">
          {mode === "signup"
            ? "Make yourself at home"
            : mode === "forgot"
              ? "Reset your password"
              : loginOptions[kind].label}
        </h1>
        <p className="mt-2 text-sm text-muted-foreground">
          {mode === "signup"
            ? "A few details, a whole world of experiences."
            : mode === "forgot"
              ? "We’ll send a reset link to your email."
              : "Sign in for your next great moment."}
        </p>
      </div>

      <div>
        <label className="form-label" htmlFor="auth-email">
          Email address
        </label>
        <div className="relative">
          <Mail className="absolute left-3 top-3.5 size-4 text-muted-foreground" />
          <input
            id="auth-email"
            className="form-input pl-10"
            type="email"
            autoComplete="email"
            value={email}
            onChange={(event) => setEmail(event.target.value)}
            required
            maxLength={255}
            placeholder="you@example.com"
          />
        </div>
      </div>

      {mode !== "forgot" && (
        <div>
          <div className="flex items-center justify-between">
            <label className="form-label" htmlFor="auth-password">
              Password
            </label>
            {mode === "login" && (
              <Button
                type="button"
                variant="link"
                size="sm"
                className="h-auto p-0 pb-2 text-xs"
                onClick={() => {
                  setMode("forgot");
                  setWrongLogin(undefined);
                  setError("");
                }}
              >
                Forgot password?
              </Button>
            )}
          </div>
          <div className="relative">
            <LockKeyhole className="absolute left-3 top-3.5 size-4 text-muted-foreground" />
            <input
              id="auth-password"
              className="form-input pl-10"
              type="password"
              autoComplete={mode === "signup" ? "new-password" : "current-password"}
              value={password}
              onChange={(event) => setPassword(event.target.value)}
              required
              minLength={mode === "signup" ? 8 : undefined}
              maxLength={128}
              placeholder={mode === "signup" ? "At least 8 characters" : undefined}
            />
          </div>
        </div>
      )}

      {error && (
        <p className="form-error" role="alert">
          {error}
        </p>
      )}

      <Button className="primary-action" type="submit" disabled={busy}>
        {busy
          ? "Please wait…"
          : mode === "signup"
            ? "Create account"
            : mode === "forgot"
              ? "Send reset link"
              : "Sign in"}
        <ArrowRight />
      </Button>

      {wrongLogin && (
        <div className="space-y-2 text-center">
          <p className="form-error" role="alert">
            This account uses {loginOptions[wrongLogin].label}.
          </p>
          <Button asChild variant="outline">
            <Link to={loginOptions[wrongLogin].path} search={{ next }}>
              {loginOptions[wrongLogin].label}
            </Link>
          </Button>
        </div>
      )}
      {((mode === "login" && kind === "user") || mode !== "login") && (
        <div className="flex items-center justify-center gap-1 text-xs text-muted-foreground">
          <Button
            variant="link"
            type="button"
            size="sm"
            disabled={busy}
            onClick={() => {
              setMode(mode === "login" ? "signup" : "login");
              setWrongLogin(undefined);
              setError("");
            }}
          >
            {mode === "login" ? "Create account" : "Back to sign in"}
          </Button>
        </div>
      )}
    </form>
  );
}
