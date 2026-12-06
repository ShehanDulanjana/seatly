import { Link, useLocation, useNavigate } from "@tanstack/react-router";
import { Armchair, ArrowUpRight, LogOut, Ticket } from "lucide-react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { Button } from "@/components/ui/button";
import { supabase } from "@/integrations/supabase/client";
import { useSession } from "./session";
import { accountRoleOptions } from "./data";
export function Header() {
  const { user } = useSession();
  const { data: role } = useQuery({ ...accountRoleOptions(user?.id ?? ""), enabled: !!user });
  const navigate = useNavigate();
  const next = useLocation({
    select: (location) =>
      location.pathname.startsWith("/events/") ? location.pathname : undefined,
  });
  const queryClient = useQueryClient();
  async function signOut() {
    await queryClient.cancelQueries();
    queryClient.clear();
    await supabase.auth.signOut();
    await navigate({ to: "/auth", search: {}, replace: true });
  }
  const dashboard = role === "admin" ? "Admin dashboard" : "Organizer dashboard";
  return (
    <header className="app-header">
      <div className="page-width flex h-full items-center justify-between gap-4 max-sm:gap-2">
        <Link to="/" className="wordmark" aria-label="Seatly home">
          <Armchair className="brand-icon" />
          seatly<span className="text-primary">.</span>
        </Link>
        <nav className="flex flex-wrap items-center justify-center gap-x-7 gap-y-1 max-sm:gap-x-3">
          <Link to="/" className="header-link" activeOptions={{ exact: true }}>
            Events
          </Link>
          <Link to="/bookings" className="header-link">
            My bookings
          </Link>
          {user && (role === "organizer" || role === "admin") && (
            <Link to="/organizer" className="header-link">
              {dashboard}
            </Link>
          )}
        </nav>
        <div>
          {user ? (
            <Button
              variant="ghost"
              size="icon"
              onClick={signOut}
              title="Sign out"
              aria-label="Sign out"
            >
              <LogOut />
            </Button>
          ) : (
            <Button asChild variant="outline" className="max-sm:px-3">
              <Link to="/auth" search={{ next }}>
                Sign in <ArrowUpRight className="max-sm:hidden" />
              </Link>
            </Button>
          )}
        </div>
      </div>
    </header>
  );
}
export function Footer() {
  return (
    <footer className="site-footer">
      <div className="page-width flex flex-wrap items-center justify-between gap-4">
        <span>© {new Date().getFullYear()} Seatly. Good moments start with a great seat.</span>
        <span className="flex items-center gap-2">
          <Ticket className="size-3.5" /> Your seat. Your experience.
        </span>
      </div>
    </footer>
  );
}
