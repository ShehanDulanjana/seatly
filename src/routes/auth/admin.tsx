import { createFileRoute } from "@tanstack/react-router";
import { pageHead } from "@/features/seatly/data";
import { LoginPage } from "@/features/seatly/login-page";
import { loginOptions, loginSearch } from "@/features/seatly/login-options";

export const Route = createFileRoute("/auth/admin")({
  validateSearch: loginSearch,
  head: () => pageHead(loginOptions.admin.label + " · Seatly", "Sign in to your Seatly account."),
  component: Page,
});

function Page() {
  const search = Route.useSearch();
  return <LoginPage kind="admin" {...search} />;
}
