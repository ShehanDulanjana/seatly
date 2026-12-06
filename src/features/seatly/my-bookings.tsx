import { Link } from "@tanstack/react-router";
import { useSuspenseQuery, useQueryClient } from "@tanstack/react-query";
import { useState } from "react";
import { CalendarDays, MapPin, Armchair, ArrowRight, Ticket, X } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogTitle, DialogDescription } from "@/components/ui/dialog";
import { supabase } from "@/integrations/supabase/client";
import { dateFor, timeFor, myBookingsOptions } from "./data";
import { EventCover } from "./event-cover";
import { ChangeSeatsDialog } from "./change-seats-dialog";

export function MyBookings({ userId }: { userId: string }) {
  const { data } = useSuspenseQuery(myBookingsOptions(userId));
  const [changing, setChanging] = useState<string | null>(null);
  const booking = data.find((item) => item.id === changing);
  const [cancelling, setCancelling] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const queryClient = useQueryClient();
  async function cancel() {
    if (!cancelling) return;
    setBusy(true);
    try {
      const { error } = await supabase.rpc("cancel_booking", { p_booking_id: cancelling });
      if (error) throw new Error(error.message);
      setCancelling(null);
      toast.success("Booking cancelled. Your seats are available again.");
      const eventId = data.find((item) => item.id === cancelling)?.event_id;
      await Promise.all([
        queryClient.invalidateQueries({ queryKey: ["my-bookings", userId] }),
        queryClient.invalidateQueries({ queryKey: ["managed-events"] }),
        queryClient.invalidateQueries({ queryKey: ["seat-availability", eventId] }),
      ]);
    } catch (error) {
      toast.error(error instanceof Error ? error.message : "Unable to cancel this booking.");
    } finally {
      setBusy(false);
    }
  }
  return (
    <main className="page-width py-12">
      <p className="eyebrow mb-3">Your next great moments</p>
      <h1 className="page-title">My bookings</h1>
      <p className="mt-3 mb-9 text-muted-foreground">
        A place for every experience you’re looking forward to.
      </p>
      {data.length ? (
        <div className="grid gap-6 md:grid-cols-2">
          {data.map((b) => {
            const event = b.events;
            const upcoming = !!event && new Date(event.starts_at) > new Date();
            return (
              <article className="event-card" key={b.id}>
                {event && <EventCover event={event} className="event-card-image" />}
                <div className="event-card-content">
                  <div className="flex justify-between gap-2">
                    <p className="eyebrow">
                      {b.status === "cancelled"
                        ? "Cancelled"
                        : upcoming
                          ? "Confirmed"
                          : "Past event"}
                    </p>
                    <span className="font-mono text-xs text-muted-foreground">{b.reference}</span>
                  </div>
                  <h2 className="event-card-title">{event?.title ?? "Event"}</h2>
                  {event && (
                    <div className="space-y-2">
                      <p className="event-meta">
                        <CalendarDays />
                        {dateFor(event.starts_at)} · {timeFor(event.starts_at)} SLST
                      </p>
                      <p className="event-meta">
                        <MapPin />
                        {event.venue}, {event.city}
                      </p>
                    </div>
                  )}
                  <div className="mt-5 flex flex-wrap gap-2">
                    {b.seat_labels.map((s) => (
                      <span key={s} className="seat-chip">
                        <Armchair className="size-3" />
                        {s}
                      </span>
                    ))}
                  </div>
                  <div className="event-card-footer flex-wrap gap-2">
                    <span className="text-xs text-muted-foreground">Free admission</span>
                    {b.status === "confirmed" && upcoming ? (
                      <div className="flex flex-wrap gap-1">
                        <Button variant="outline" size="sm" onClick={() => setChanging(b.id)}>
                          Change seats
                        </Button>
                        <Button variant="ghost" size="sm" onClick={() => setCancelling(b.id)}>
                          <X /> Cancel booking
                        </Button>
                      </div>
                    ) : (
                      <span className="text-xs text-muted-foreground">
                        {b.status === "cancelled" ? "Seats released" : "Thank you for joining us"}
                      </span>
                    )}
                  </div>
                </div>
              </article>
            );
          })}
        </div>
      ) : (
        <div className="py-20 text-center">
          <Ticket className="mx-auto mb-5 size-12 text-primary" />
          <h2 className="section-title">Your next experience is out there</h2>
          <p className="my-4 text-muted-foreground">You haven’t made any bookings yet.</p>
          <Button asChild>
            <Link to="/">
              Explore events
              <ArrowRight />
            </Link>
          </Button>
        </div>
      )}
      {booking?.events && (
        <ChangeSeatsDialog
          key={booking.id}
          booking={booking}
          title={booking.events.title}
          onClose={() => setChanging(null)}
        />
      )}
      <Dialog
        open={!!cancelling}
        onOpenChange={(open) => {
          if (!busy && !open) setCancelling(null);
        }}
      >
        <DialogContent className="max-w-sm">
          <DialogTitle>Cancel this booking?</DialogTitle>
          <DialogDescription>
            Your seats will be released for someone else to enjoy. You can book again if they’re
            still available.
          </DialogDescription>
          <div className="mt-3 flex justify-end gap-3">
            <Button variant="outline" disabled={busy} onClick={() => setCancelling(null)}>
              Keep booking
            </Button>
            <Button variant="destructive" disabled={busy} onClick={cancel}>
              {busy ? "Cancelling…" : "Cancel booking"}
            </Button>
          </div>
        </DialogContent>
      </Dialog>
    </main>
  );
}
