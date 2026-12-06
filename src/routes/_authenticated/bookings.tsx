import { createFileRoute } from "@tanstack/react-router";
import { myBookingsOptions, pageHead } from "@/features/seatly/data";
import { MyBookings } from "@/features/seatly/my-bookings";

export const Route = createFileRoute("/_authenticated/bookings")({
  loader: ({ context }) => context.queryClient.ensureQueryData(myBookingsOptions(context.userId)),
  head: () => pageHead("My bookings · Seatly", "View and manage your free Seatly reservations."),
  component: BookingsPage,
});

function BookingsPage() {
  const { userId } = Route.useRouteContext();
  return <MyBookings key={userId} userId={userId} />;
}
