import { createContext, useContext, useEffect, useState, type ReactNode } from "react";
import type { Session } from "@supabase/supabase-js";
import { useQueryClient } from "@tanstack/react-query";
import { useRouter } from "@tanstack/react-router";
import { supabase } from "@/integrations/supabase/client";

const SessionContext = createContext({
  session: null as Session | null,
  ready: false,
  recovering: false,
});

export function SessionProvider({ children }: { children: ReactNode }) {
  const [session, setSession] = useState<Session | null>(null);
  const [ready, setReady] = useState(false);
  const [recoverySession, setRecoverySession] = useState<Session | null>(null);
  const router = useRouter();
  const queryClient = useQueryClient();

  useEffect(() => {
    let previousUserId: string | undefined;
    let refresh: ReturnType<typeof setTimeout> | undefined;
    const {
      data: { subscription },
    } = supabase.auth.onAuthStateChange((event, next) => {
      setSession(next);
      setReady(true);
      setRecoverySession((current) => {
        if (event === "PASSWORD_RECOVERY") return next;
        if (!next || next.user.id !== current?.user.id || event === "USER_UPDATED") return null;
        if (event === "TOKEN_REFRESHED") return next;
        return current.access_token === next.access_token ? current : null;
      });

      const userId = next?.user.id;
      const signedOutUserId = previousUserId;
      if (signedOutUserId && userId !== signedOutUserId) {
        // The Supabase callback holds an auth lock. Run auth-dependent loaders after it returns.
        clearTimeout(refresh);
        refresh = setTimeout(() => {
          queryClient.removeQueries({ queryKey: ["my-bookings", signedOutUserId] });
          queryClient.removeQueries({ queryKey: ["managed-events", signedOutUserId] });
          queryClient.removeQueries({ queryKey: ["account-role", signedOutUserId] });
          void router.invalidate();
        }, 0);
      }
      previousUserId = userId;
    });

    return () => {
      clearTimeout(refresh);
      subscription.unsubscribe();
    };
  }, [router, queryClient]);

  return (
    <SessionContext.Provider
      value={{
        session,
        ready,
        recovering: !!recoverySession && session?.access_token === recoverySession.access_token,
      }}
    >
      {children}
    </SessionContext.Provider>
  );
}

export function useSession() {
  const { session, ready, recovering } = useContext(SessionContext);
  return { user: session?.user ?? null, ready, recovering };
}
