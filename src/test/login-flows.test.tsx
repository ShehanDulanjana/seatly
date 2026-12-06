import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { LoginPage } from "@/features/seatly/login-page";
import { loginOptions } from "@/features/seatly/login-options";

const mocks = vi.hoisted(() => ({
  navigate: vi.fn(),
  rpc: vi.fn(),
  signIn: vi.fn(),
  signOut: vi.fn(),
}));
vi.mock("@tanstack/react-router", () => ({
  useNavigate: () => mocks.navigate,
  Link: ({ to, children }: { to: string; children: React.ReactNode }) => (
    <a href={to}>{children}</a>
  ),
}));
vi.mock("@/integrations/supabase/client", () => ({
  supabase: {
    rpc: mocks.rpc,
    auth: { signInWithPassword: mocks.signIn, signOut: mocks.signOut },
  },
}));

beforeEach(() => {
  vi.resetAllMocks();
  mocks.signIn.mockResolvedValue({ error: null });
  mocks.signOut.mockResolvedValue({ error: null });
});

function signIn() {
  fireEvent.change(screen.getByLabelText("Email address"), {
    target: { value: "test@example.com" },
  });
  fireEvent.change(screen.getByLabelText("Password"), { target: { value: "test-password" } });
  fireEvent.click(screen.getByRole("button", { name: "Sign in" }));
}

describe("Role-specific login", () => {
  it.each([
    { kind: "user", role: "attendee", to: "/" },
    { kind: "organizer", role: "organizer", to: "/organizer" },
    { kind: "admin", role: "admin", to: "/organizer" },
  ] as const)("accepts a $role on $kind login", async ({ kind, role, to }) => {
    mocks.rpc.mockResolvedValue({ data: role, error: null });
    render(<LoginPage kind={kind} />);
    expect(screen.getByRole("heading", { name: loginOptions[kind].label })).toBeVisible();
    expect(screen.getByRole("button", { name: "Forgot password?" })).toBeVisible();
    expect(!!screen.queryByRole("button", { name: "Create account" })).toBe(kind === "user");
    signIn();
    await waitFor(() => expect(mocks.navigate).toHaveBeenCalledWith({ to }));
    expect(mocks.rpc).toHaveBeenCalledWith("seatly_my_role");
    expect(mocks.signOut).not.toHaveBeenCalled();
  });

  it.each([
    { kind: "organizer", role: "attendee", correct: "user" },
    { kind: "user", role: "organizer", correct: "organizer" },
  ] as const)("clears a $role session from $kind login", async ({ kind, role, correct }) => {
    mocks.rpc.mockResolvedValue({ data: role, error: null });
    render(<LoginPage kind={kind} />);
    signIn();
    const { label, path } = loginOptions[correct];
    expect(await screen.findByRole("alert")).toHaveTextContent(`This account uses ${label}.`);
    expect(screen.getByRole("link", { name: label })).toHaveAttribute("href", path);
    expect(mocks.signOut).toHaveBeenCalledWith({ scope: "local" });
    expect(mocks.navigate).not.toHaveBeenCalled();
  });

  it("returns a user logging in at checkout to their event", async () => {
    const eventId = "11111111-1111-4111-8111-111111111111";
    mocks.rpc.mockResolvedValue({ data: "attendee", error: null });
    render(<LoginPage kind="user" next={`/events/${eventId}`} />);
    signIn();
    await waitFor(() =>
      expect(mocks.navigate).toHaveBeenCalledWith({
        to: "/events/$eventId",
        params: { eventId },
      }),
    );
  });

  it("shows a generic error for invalid credentials without checking the role", async () => {
    mocks.signIn.mockResolvedValue({ error: { message: "Invalid login credentials" } });
    render(<LoginPage kind="organizer" />);
    signIn();
    expect(await screen.findByRole("alert")).toHaveTextContent(
      "Unable to sign in with those credentials.",
    );
    expect(mocks.rpc).not.toHaveBeenCalled();
    expect(mocks.navigate).not.toHaveBeenCalled();
  });
});
