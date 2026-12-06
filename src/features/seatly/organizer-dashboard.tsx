import { Link } from "@tanstack/react-router";
import { useQueryClient, useSuspenseQuery } from "@tanstack/react-query";
import { useState } from "react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import {
  AlertDialog,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from "@/components/ui/alert-dialog";
import { seatly, type AccountRole, type ManagedEvent } from "./database";
import { dateFor, managedEventsOptions, timeFor } from "./data";
import { EventForm } from "./event-form";
import { EditEventDialog } from "./edit-event-dialog";

export function OrganizerDashboard({
  userId,
  role,
}: {
  userId: string;
  role: Exclude<AccountRole, "attendee">;
}) {
  const queryClient = useQueryClient();
  const { data: events } = useSuspenseQuery({
    ...managedEventsOptions(userId),
    refetchInterval: 15_000,
  });
  const [editingId, setEditingId] = useState<string | null>(null);
  const [resetEvent, setResetEvent] = useState<ManagedEvent | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");

  async function reset() {
    if (!resetEvent || busy) return;
    setBusy(true);
    setError("");
    try {
      const { data, error } = await seatly.rpc("seatly_reset_event_bookings", {
        p_event_id: resetEvent.id,
      });
      if (error) throw new Error(error.message);
      setResetEvent(null);
      toast.success(
        `${data} ${data === 1 ? "booking" : "bookings"} cancelled for ${resetEvent.title}.`,
      );
      await Promise.all([
        queryClient.invalidateQueries({ queryKey: ["managed-events", userId] }),
        queryClient.invalidateQueries({ queryKey: ["my-bookings"] }),
        queryClient.invalidateQueries({ queryKey: ["seat-availability", resetEvent.id] }),
      ]);
    } catch (error) {
      setError(
        error instanceof Error ? error.message : "Unable to reset bookings. Please try again.",
      );
    } finally {
      setBusy(false);
    }
  }

  return (
    <main className="page-width space-y-8 py-12">
      <h1 className="page-title">{role === "admin" ? "Admin dashboard" : "Organizer dashboard"}</h1>
      {role === "organizer" && (
        <section className="map-panel p-6">
          <h2 className="section-title mb-5">Create an event</h2>
          <EventForm userId={userId} />
        </section>
      )}
      {editingId && (
        <EditEventDialog
          key={editingId}
          eventId={editingId}
          userId={userId}
          onClose={() => setEditingId(null)}
        />
      )}
      <section className="map-panel p-6">
        <h2 className="section-title mb-4">{role === "admin" ? "All events" : "Your events"}</h2>
        {events.length ? (
          <div className="overflow-x-auto">
            <table className="w-full min-w-[38rem] text-sm">
              <thead className="border-b text-muted-foreground">
                <tr>
                  <th scope="col" className="py-3 text-left">
                    Event
                  </th>
                  <th scope="col" className="px-2 text-center">
                    Total
                  </th>
                  <th scope="col" className="px-2 text-center">
                    Booked
                  </th>
                  <th scope="col" className="px-2 text-center">
                    Available
                  </th>
                  <th scope="col" className="text-right">
                    Actions
                  </th>
                </tr>
              </thead>
              <tbody>
                {events.map((event) => {
                  const upcoming = Date.parse(event.starts_at) > Date.now();
                  return (
                    <tr className="border-b last:border-b-0" key={event.id}>
                      <th scope="row" className="py-3 text-left font-medium">
                        {upcoming ? (
                          <Link
                            className="text-primary hover:underline"
                            to="/events/$eventId"
                            params={{ eventId: event.id }}
                          >
                            {event.title}
                          </Link>
                        ) : (
                          event.title
                        )}
                        <div className="mt-1 text-xs font-normal text-muted-foreground">
                          {dateFor(event.starts_at)} · {timeFor(event.starts_at)} SLST
                        </div>
                      </th>
                      <td className="text-center">{event.total}</td>
                      <td className="text-center">{event.booked}</td>
                      <td className="text-center">{event.available}</td>
                      <td className="text-right">
                        {role === "organizer" && (
                          <Button
                            size="sm"
                            variant="outline"
                            className="m-1"
                            onClick={() => setEditingId(event.id)}
                          >
                            Edit event
                          </Button>
                        )}
                        {upcoming && (
                          <Button
                            size="sm"
                            variant="outline"
                            onClick={() => {
                              setError("");
                              setResetEvent(event);
                            }}
                          >
                            Reset bookings
                          </Button>
                        )}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        ) : (
          <p className="text-muted-foreground">
            {role === "organizer"
              ? "Publish an event to see its seat counts here."
              : "There are no events to manage."}
          </p>
        )}
      </section>
      <AlertDialog
        open={!!resetEvent}
        onOpenChange={(open) => {
          if (!open && !busy) setResetEvent(null);
        }}
      >
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>Reset bookings for {resetEvent?.title}?</AlertDialogTitle>
            <AlertDialogDescription>
              All confirmed bookings for this event will be marked cancelled. Their seats will
              become available again, and attendees will still see the cancelled bookings in their
              history.
            </AlertDialogDescription>
          </AlertDialogHeader>
          {error && (
            <p className="form-error" role="alert">
              {error}
            </p>
          )}
          <AlertDialogFooter>
            <AlertDialogCancel disabled={busy}>Keep bookings</AlertDialogCancel>
            <Button variant="destructive" disabled={busy} onClick={reset}>
              {busy ? "Resetting…" : "Reset bookings"}
            </Button>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </main>
  );
}
