import { useNavigate } from "@tanstack/react-router";
import { z } from "zod";
import { supabase } from "@/integrations/supabase/client";
import { AuthForm } from "./auth-form";
import { fetchAccountRole } from "./seatly.functions";
import { loginOptions, type LoginKind } from "./login-options";

export function LoginPage({
  kind,
  next,
  mode,
}: {
  kind: LoginKind;
  next?: string;
  mode?: "forgot";
}) {
  const navigate = useNavigate();

  async function done(): Promise<LoginKind | undefined> {
    let role;
    try {
      role = await fetchAccountRole();
    } catch {
      await clearAttempt();
      throw new Error("Unable to verify your account. Please try again.");
    }

    if (role !== loginOptions[kind].role) {
      await clearAttempt();
      return role === "attendee" ? "user" : role;
    }

    if (kind !== "organizer") {
      const eventId = next?.match(/^\/events\/([a-f0-9-]+)$/i)?.[1];
      if (eventId && z.uuid().safeParse(eventId).success) {
        await navigate({ to: "/events/$eventId", params: { eventId } });
        return;
      }
      if (kind === "user") {
        await navigate({ to: "/" });
        return;
      }
    }
    await navigate({ to: "/organizer" });
    return undefined;
  }

  return (
    <main className="page-width flex min-h-[70vh] items-center justify-center py-16">
      <div className="w-full max-w-sm">
        <AuthForm
          key={`${kind}-${mode ?? "login"}`}
          kind={kind}
          next={next}
          initialMode={mode}
          onSuccess={done}
        />
      </div>
    </main>
  );
}

async function clearAttempt() {
  const { error } = await supabase.auth.signOut({ scope: "local" });
  if (error) throw new Error("Unable to close this sign-in attempt. Please try again.");
}
