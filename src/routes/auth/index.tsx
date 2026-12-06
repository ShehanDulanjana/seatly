import { createFileRoute, Link } from "@tanstack/react-router";
import { Button } from "@/components/ui/button";
import { pageHead } from "@/features/seatly/data";
import { loginOptions, loginSearch } from "@/features/seatly/login-options";

export const Route = createFileRoute("/auth/")({
  validateSearch: loginSearch,
  head: () => pageHead("Sign in · Seatly", "Choose how to sign in to Seatly."),
  component: AuthChoices,
});

function AuthChoices() {
  const search = Route.useSearch();
  return (
    <main className="page-width flex min-h-[70vh] items-center justify-center py-16">
      <div className="w-full max-w-sm space-y-4">
        <h1 className="page-title">
          {search.mode === "forgot" ? "Reset your password" : "Sign in"}
        </h1>
        <Button asChild className="primary-action">
          <Link to={loginOptions.user.path} search={search}>
            User Login
          </Link>
        </Button>
        <Button asChild variant="outline" className="primary-action">
          <Link to={loginOptions.organizer.path} search={search}>
            Organizer Login
          </Link>
        </Button>
        <Button asChild variant="link" size="sm">
          <Link to={loginOptions.admin.path} search={search}>
            Admin Login
          </Link>
        </Button>
      </div>
    </main>
  );
}
