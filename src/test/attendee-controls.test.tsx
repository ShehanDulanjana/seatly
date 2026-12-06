import { Suspense } from "react";
import { act, fireEvent, render, screen, within } from "@testing-library/react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import type { AuthChangeEvent, Session } from "@supabase/supabase-js";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { SeatBooking } from "@/features/seatly/seat-booking";
import { ResetPasswordForm } from "@/features/seatly/reset-password-form";
import { SessionProvider } from "@/features/seatly/session";
import { eventPageOptions, upcomingEventsOptions } from "@/features/seatly/data";
import { UpcomingEvents } from "@/features/seatly/upcoming-events";
import { ChangeSeatsDialog } from "@/features/seatly/change-seats-dialog";

type AuthListener = (event: AuthChangeEvent, session: Session | null) => void;
const mocks = vi.hoisted(() => ({
  listener: undefined as AuthListener | undefined,
  router: { invalidate: vi.fn() },
  navigate: vi.fn(),
  rpc: vi.fn(),
  updateUser: vi.fn(),
}));
vi.mock("@tanstack/react-router", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@tanstack/react-router")>()),
  Link: ({ children }: { children: React.ReactNode }) => <a href="/">{children}</a>,
  useNavigate: () => mocks.navigate,
  useRouter: () => mocks.router,
}));
vi.mock("@/integrations/supabase/client", () => ({
  supabase: {
    rpc: mocks.rpc,
    auth: {
      updateUser: mocks.updateUser,
      onAuthStateChange: (listener: AuthListener) => {
        mocks.listener = listener;
        listener("INITIAL_SESSION", null);
        return { data: { subscription: { unsubscribe: vi.fn() } } };
      },
    },
  },
}));

const eventId = "11111111-1111-4111-8111-111111111111";
const event = {
  id: eventId,
  title: "Small show",
  description: "A six-seat show",
  category: "Live music",
  starts_at: "2099-05-01T10:00:00Z",
  venue: "Hall",
  city: "Colombo",
  image_key: "default",
  cover_path: null,
};
const seats = ["A1", "A2", "A3", "B1", "B2", "B3"].map((label) => ({ label, booked: false }));

function renderPage(page: React.ReactNode, upcoming = [event]) {
  const queryClient = new QueryClient({
    defaultOptions: { queries: { staleTime: Infinity, retry: false } },
  });
  queryClient.setQueryData(upcomingEventsOptions().queryKey, upcoming);
  queryClient.setQueryData(eventPageOptions(eventId).queryKey, { event, seats });
  return render(
    <QueryClientProvider client={queryClient}>
      <SessionProvider>
        <Suspense fallback="Loading…">{page}</Suspense>
      </SessionProvider>
    </QueryClientProvider>,
  );
}

beforeEach(() => {
  sessionStorage.clear();
  vi.clearAllMocks();
  history.replaceState(null, "", "/");
});

it("shows the event-list empty state without loading a sample event", () => {
  renderPage(<UpcomingEvents />, []);
  expect(screen.getByText(/There are no upcoming events right now/)).toBeVisible();
  expect(mocks.rpc).not.toHaveBeenCalled();
});

describe("Attendee seat controls", () => {
  it("renders exactly six selectable seats and clears a restored draft without an RPC", async () => {
    const draftKey = `seatly-selection-${eventId}`;
    sessionStorage.setItem(draftKey, JSON.stringify(["A1", "B2"]));
    const view = renderPage(<SeatBooking eventId={eventId} />);
    const map = within(await screen.findByRole("region", { name: "Seat map" }));
    const seatButtons = map.getAllByRole("button", { name: /^[AB][1-3],/ });
    expect(seatButtons).toHaveLength(6);
    for (const seat of seatButtons) expect(seat).toBeEnabled();
    expect(map.getAllByRole("button", { pressed: true })).toHaveLength(2);

    fireEvent.click(map.getByRole("button", { name: "Clear selection" }));
    expect(map.queryAllByRole("button", { pressed: true })).toHaveLength(0);
    expect(sessionStorage.getItem(draftKey)).toBeNull();
    expect(mocks.rpc).not.toHaveBeenCalled();

    view.unmount();
    renderPage(<SeatBooking eventId={eventId} />);
    expect(screen.queryAllByRole("button", { pressed: true })).toHaveLength(0);
  });

  it("carries a booking into login and restores the selected seat when the event reopens", async () => {
    const view = renderPage(<SeatBooking eventId={eventId} />);
    fireEvent.click(await screen.findByRole("button", { name: "B3, available" }));
    fireEvent.click(screen.getAllByRole("button", { name: "Confirm booking" })[0]!);
    expect(mocks.navigate).toHaveBeenCalledWith({
      to: "/auth",
      search: { next: `/events/${eventId}` },
    });
    view.unmount();

    renderPage(<SeatBooking eventId={eventId} />);
    act(() => mocks.listener?.("SIGNED_IN", { user: { id: "test-attendee" } } as Session));
    expect(screen.getByRole("button", { name: "B3, selected" })).toBePressed();
  });

  it("shows a seat conflict while preserving the current booking in the dialog", async () => {
    const booking = {
      id: "aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa",
      reference: "ST-123",
      event_id: eventId,
      user_id: "attendee",
      status: "confirmed",
      created_at: "2026-01-01T00:00:00Z",
      seat_labels: ["A1"],
    };
    mocks.rpc.mockImplementation(async (name) =>
      name === "seatly_change_booking_seats"
        ? { data: { ok: false, conflicts: ["A2"] }, error: null }
        : { data: seats.map((seat) => ({ ...seat, booked: seat.label === "A1" })), error: null },
    );
    const onClose = vi.fn();
    renderPage(<ChangeSeatsDialog booking={booking} title={event.title} onClose={onClose} />);
    fireEvent.click(await screen.findByRole("button", { name: "A2, available" }));
    fireEvent.click(screen.getByRole("button", { name: "Save seat change" }));

    expect(await screen.findByRole("alert")).toHaveTextContent(
      "A2 was booked by someone else. Your original reservation is still confirmed.",
    );
    expect(screen.getByRole("button", { name: "A1, selected" })).toBePressed();
    expect(onClose).not.toHaveBeenCalled();
    expect(mocks.rpc).toHaveBeenCalledWith("seatly_change_booking_seats", {
      p_booking_id: booking.id,
      p_seats: ["A1", "A2"],
    });
  });
});

describe("Password recovery", () => {
  it("requires a Supabase recovery event even when the URL says recovery or the user signs in normally", () => {
    history.replaceState(null, "", "/reset-password#type=recovery");
    renderPage(<ResetPasswordForm />);
    expect(screen.getByText(/Request a password reset email/)).toBeVisible();
    expect(screen.queryByLabelText("New password")).not.toBeInTheDocument();

    const session = { user: { id: "test-account" }, access_token: "test-session" } as Session;
    act(() => mocks.listener?.("SIGNED_IN", session));
    expect(screen.queryByLabelText("New password")).not.toBeInTheDocument();

    act(() => mocks.listener?.("PASSWORD_RECOVERY", session));
    expect(screen.getByLabelText("New password")).toBeVisible();

    act(() => mocks.listener?.("SIGNED_OUT", null));
    expect(screen.queryByLabelText("New password")).not.toBeInTheDocument();
    expect(mocks.updateUser).not.toHaveBeenCalled();
  });
});
