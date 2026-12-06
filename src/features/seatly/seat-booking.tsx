import { useCallback, useEffect, useState } from "react";
import { Link, useNavigate } from "@tanstack/react-router";
import { useQuery, useQueryClient, useSuspenseQuery } from "@tanstack/react-query";
import {
  Armchair,
  ArrowLeft,
  ArrowRight,
  CalendarDays,
  Check,
  CheckCircle2,
  Clock3,
  Info,
  MapPin,
  ShieldCheck,
  Ticket,
  X,
  Music2,
} from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogTitle, DialogDescription } from "@/components/ui/dialog";
import { supabase } from "@/integrations/supabase/client";
import { EventCover } from "./event-cover";
import { SeatMap } from "./seat-map";
import { UpcomingEvents } from "./upcoming-events";
import { useSession } from "./session";
import {
  bookingInput,
  bookingResult,
  dateFor,
  timeFor,
  eventPageOptions,
  remainingSelection,
  toggleSeat,
  MAX_SEATS,
  seatAvailabilityOptions,
  type Event,
  type Seat,
} from "./data";
export function SeatBooking({ eventId }: { eventId: string }) {
  const { data } = useSuspenseQuery(eventPageOptions(eventId));
  const event = data.event;
  if (!event)
    return (
      <main className="page-width py-20">
        <h1 className="page-title">This event isn’t available</h1>
        <Button asChild className="mt-6">
          <Link to="/">Browse upcoming events</Link>
        </Button>
      </main>
    );
  return <EventBooking key={eventId} event={event} seats={data.seats} />;
}
function EventBooking({ event, seats }: { event: Event; seats: Seat[] }) {
  const storageKey = `seatly-selection-${event.id}`;
  const [draft, setDraft] = useState<string[]>(() => {
    try {
      const saved: unknown = JSON.parse(sessionStorage.getItem(storageKey) ?? "[]");
      if (Array.isArray(saved)) {
        return [
          ...new Set(saved.filter((label): label is string => typeof label === "string")),
        ].slice(0, MAX_SEATS);
      }
    } catch {
      // A temporary draft may be unavailable in this browser.
    }
    return [];
  });
  const { data: availability, refetch } = useQuery({
    ...seatAvailabilityOptions(event.id),
    initialData: seats,
  });
  const selected = remainingSelection(draft, availability);
  const [notice, setNotice] = useState("");
  const [busy, setBusy] = useState(false);
  const [confirmation, setConfirmation] = useState<{ reference: string; seats: string[] } | null>(
    null,
  );
  const { user, ready } = useSession();
  const navigate = useNavigate();
  const queryClient = useQueryClient();

  const saveSelection = useCallback(
    (value: string[]) => {
      setDraft(value);
      try {
        if (value.length) sessionStorage.setItem(storageKey, JSON.stringify(value));
        else sessionStorage.removeItem(storageKey);
      } catch {
        // Selection remains usable in memory.
      }
    },
    [storageKey],
  );

  useEffect(() => {
    const remaining = remainingSelection(draft, availability);
    if (remaining.length === draft.length || busy) return;
    const unavailable = draft.filter((label) => !remaining.includes(label));
    setNotice(
      `${unavailable.join(", ")} ${unavailable.length === 1 ? "is" : "are"} no longer available. Your other available seats are still selected.`,
    );
    saveSelection(remaining);
  }, [draft, availability, saveSelection, busy]);

  function selectSeat(seat: Seat) {
    if (!selected.includes(seat.label) && selected.length === MAX_SEATS) {
      toast("You can select up to 4 seats per booking.");
      return;
    }
    setNotice("");
    saveSelection(toggleSeat(selected, seat.label, seat.booked));
  }
  async function confirm() {
    if (!selected.length || busy || !ready) return;
    if (!user) {
      await navigate({ to: "/auth", search: { next: `/events/${event.id}` } });
      return;
    }
    const input = bookingInput.safeParse({ eventId: event.id, seats: selected });
    if (!input.success) {
      toast.error("Select between 1 and 4 available seats.");
      return;
    }
    setBusy(true);
    setNotice("");
    try {
      const { data, error } = await supabase.rpc("confirm_booking", {
        p_event_id: input.data.eventId,
        p_seats: input.data.seats,
      });
      if (error) throw new Error(error.message);
      const result = bookingResult.parse(data);
      if (!result.ok) {
        saveSelection(selected.filter((s) => !result.conflicts.includes(s)));
        setNotice(
          `${result.conflicts.join(", ")} ${result.conflicts.length === 1 ? "was" : "were"} just booked by someone else. Your other available seats are still selected.`,
        );
        await refetch();
        return;
      }
      setConfirmation({ reference: result.reference, seats: result.seats });
      saveSelection([]);
      await Promise.all([
        refetch(),
        queryClient.invalidateQueries({ queryKey: ["my-bookings"] }),
        queryClient.invalidateQueries({ queryKey: ["managed-events"] }),
      ]);
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Booking failed. Please try again.");
    } finally {
      setBusy(false);
    }
  }
  const count = availability.filter((s) => !s.booked).length;
  return (
    <main className="page-width pt-7">
      <div className="flex items-center gap-2 text-xs text-muted-foreground">
        <Link to="/" className="flex items-center gap-1.5 hover:text-foreground">
          <ArrowLeft className="size-3.5" />
          All events
        </Link>
        <span className="px-1">/</span>
        <span className="text-foreground">Choose your seats</span>
      </div>
      <div className="mt-7 mb-7 flex flex-wrap items-end justify-between gap-4">
        <div>
          <div className="eyebrow mb-2.5 flex items-center gap-2">
            <Music2 className="size-3.5" />
            {event.category}
          </div>
          <h1 className="page-title">{event.title}</h1>
          <div className="mt-3 flex flex-wrap items-center gap-x-5 gap-y-2 text-xs text-muted-foreground">
            <span className="flex items-center gap-2">
              <CalendarDays className="size-3.5" />
              {dateFor(event.starts_at)}
            </span>
            <span className="flex items-center gap-2">
              <Clock3 className="size-3.5" />
              {timeFor(event.starts_at)} <span className="text-[10px]">(SLST)</span>
            </span>
            <span className="flex items-center gap-2">
              <MapPin className="size-3.5" />
              {event.venue}, {event.city}
            </span>
          </div>
        </div>
        <span className="free-tag flex items-center gap-1.5">
          <Ticket className="size-3" />
          Free admission
        </span>
      </div>
      <p className="mb-7 max-w-3xl whitespace-pre-wrap text-sm text-muted-foreground">
        {event.description}
      </p>
      {notice && (
        <div className="notice mb-5" role="alert">
          {notice}
        </div>
      )}
      <div className="booking-layout">
        <section className="map-panel" aria-label="Seat map">
          <div className="map-top">
            <h2 className="text-base font-semibold">Pick your perfect spot</h2>
            <div className="legend">
              <span className="legend-item">
                <span className="legend-swatch" />
                Available
              </span>
              <span className="legend-item">
                <span className="legend-swatch selected">
                  <Check className="size-2.5" />
                </span>
                Selected
              </span>
              <span className="legend-item">
                <span className="legend-swatch booked">
                  <X className="size-2.5" />
                </span>
                Booked
              </span>
            </div>
          </div>
          <div className="map-canvas">
            <SeatMap
              seats={availability}
              selected={selected}
              disabled={busy}
              onSelect={selectSeat}
            />
            <div className="map-bottom">
              <Info className="size-3.5" />
              Select up to 4 seats <span className="mx-2">·</span> {count} seats available
              <Button
                type="button"
                variant="outline"
                size="sm"
                className="ml-3"
                disabled={!draft.length || busy}
                onClick={() => {
                  saveSelection([]);
                  setNotice("");
                }}
              >
                Clear selection
              </Button>
            </div>
          </div>
        </section>
        <aside
          className={`summary ${event.cover_path ? "flex-col" : ""}`}
          aria-label="Booking summary"
        >
          <EventCover
            event={event}
            className={`summary-cover ${event.cover_path ? "uploaded-summary-cover" : ""}`}
          />
          <div className="summary-body">
            <p className="eyebrow">Your booking</p>
            <h2 className="summary-event">{event.title}</h2>
            <div className="space-y-2">
              <p className="event-meta">
                <CalendarDays />
                {dateFor(event.starts_at)} · {timeFor(event.starts_at)}
              </p>
              <p className="event-meta">
                <MapPin />
                {event.venue}, {event.city}
              </p>
            </div>
            <div className="summary-rule" />
            <div className="flex justify-between items-center">
              <h3 className="text-xs font-semibold">Selected seats</h3>
              <span className="text-xs text-muted-foreground">{selected.length} / 4</span>
            </div>
            <div className="min-h-[64px] pt-3">
              {selected.length ? (
                <div className="flex flex-wrap gap-2">
                  {selected.map((s) => (
                    <Button
                      key={s}
                      variant="ghost"
                      className="seat-chip h-auto"
                      disabled={busy}
                      onClick={() => saveSelection(selected.filter((x) => x !== s))}
                      aria-label={`Remove seat ${s}`}
                    >
                      {s}
                      <X className="size-3" />
                    </Button>
                  ))}
                </div>
              ) : (
                <p className="empty-seats">No seats selected yet</p>
              )}
            </div>
            <div className="summary-rule" />
            <div className="mb-5 flex justify-between items-center">
              <span className="text-xs text-muted-foreground">Total</span>
              <span className="text-xl font-bold">
                Free{" "}
                <span className="text-xs font-normal text-muted-foreground">
                  / {selected.length} {selected.length === 1 ? "seat" : "seats"}
                </span>
              </span>
            </div>
            <div className="summary-confirm">
              <Button
                className="primary-action"
                disabled={!selected.length || busy || !ready}
                onClick={confirm}
              >
                {busy ? "Confirming…" : "Confirm booking"}
                <ArrowRight />
              </Button>
              <p className="mt-3 flex justify-center items-center gap-1.5 text-[10px] text-muted-foreground">
                <ShieldCheck className="size-3" />
                {user
                  ? "Your seats are reserved only on confirmation"
                  : "Sign in at checkout. No payment needed."}
              </p>
            </div>
          </div>
        </aside>
      </div>
      <div className="mt-5 flex flex-wrap justify-center gap-x-7 gap-y-2 text-[11px] text-muted-foreground md:justify-start">
        <span className="flex items-center gap-1.5">
          <ShieldCheck className="size-3.5 text-primary" />
          Secure booking
        </span>
        <span className="flex items-center gap-1.5">
          <Ticket className="size-3.5 text-primary" />
          Always free
        </span>
        <span className="flex items-center gap-1.5">
          <CheckCircle2 className="size-3.5 text-primary" />
          Easy cancellation
        </span>
      </div>
      <div className="mt-12">
        <UpcomingEvents excludeId={event.id} />
      </div>
      <div className="mobile-booking-bar">
        <div>
          <p className="font-semibold">
            {selected.length} {selected.length === 1 ? "seat" : "seats"} selected
          </p>
          <p className="text-xs text-primary">Free admission</p>
        </div>
        <Button
          className="primary-action"
          disabled={!selected.length || busy || !ready}
          onClick={confirm}
        >
          {busy ? "Confirming…" : "Confirm booking"}
          <ArrowRight />
        </Button>
      </div>
      <Dialog
        open={!!confirmation}
        onOpenChange={(open) => {
          if (!open) setConfirmation(null);
        }}
      >
        <DialogContent className="max-w-md text-center">
          <div className="confirm-icon">
            <Check className="size-7" />
          </div>
          <DialogTitle className="text-2xl">You’re going!</DialogTitle>
          <DialogDescription>Your seats for {event.title} are confirmed.</DialogDescription>
          <div className="my-3 border-y border-border py-5">
            <p className="eyebrow">Booking reference</p>
            <p className="mt-2 font-mono text-xl font-semibold">{confirmation?.reference}</p>
            <div className="mt-4 flex flex-wrap justify-center gap-2">
              {confirmation?.seats.map((s) => (
                <span className="seat-chip" key={s}>
                  <Armchair className="size-3" />
                  {s}
                </span>
              ))}
            </div>
          </div>
          <Button asChild className="primary-action">
            <Link to="/bookings">
              View my bookings <ArrowRight />
            </Link>
          </Button>
          <Button
            variant="ghost"
            onClick={() => {
              setConfirmation(null);
            }}
          >
            Back to event
          </Button>
        </DialogContent>
      </Dialog>
    </main>
  );
}
