import { createFileRoute, notFound } from "@tanstack/react-router";
import { z } from "zod";
import { coverPhotoUrl } from "@/features/seatly/cover-photos";
import { SeatBooking } from "@/features/seatly/seat-booking";
import {
  eventPageOptions,
  pageHead,
  imageFor,
  upcomingEventsOptions,
} from "@/features/seatly/data";

export const Route = createFileRoute("/events/$eventId")({
  loader: async ({ context, params }) => {
    if (!z.uuid().safeParse(params.eventId).success) throw notFound();
    const [data] = await Promise.all([
      context.queryClient.fetchQuery(eventPageOptions(params.eventId)),
      context.queryClient.ensureQueryData(upcomingEventsOptions()),
    ]);
    if (!data.event) throw notFound();
    return data.event;
  },
  head: ({ loaderData: event }) =>
    pageHead(
      event ? `${event.title} · Seatly` : "Event unavailable · Seatly",
      event?.description ?? "Browse upcoming Seatly events.",
      event?.cover_path
        ? coverPhotoUrl(event.cover_path)
        : event
          ? imageFor(event.image_key)
          : undefined,
    ),
  component: EventPage,
});

function EventPage() {
  const { eventId } = Route.useParams();
  return <SeatBooking eventId={eventId} />;
}
