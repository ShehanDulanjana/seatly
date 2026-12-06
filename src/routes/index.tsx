import { createFileRoute } from "@tanstack/react-router";
import { UpcomingEvents } from "@/features/seatly/upcoming-events";
import { upcomingEventsOptions, pageHead, imageFor } from "@/features/seatly/data";

export const Route = createFileRoute("/")({
  loader: ({ context }) => context.queryClient.ensureQueryData(upcomingEventsOptions()),
  head: () =>
    pageHead(
      "Seatly · Your seat, your experience",
      "Discover upcoming events, choose your exact seats and confirm a free booking with Seatly.",
      imageFor("jazz"),
    ),
  component: Index,
});

function Index() {
  return (
    <main className="page-width py-12">
      <UpcomingEvents />
    </main>
  );
}
