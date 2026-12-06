import { useState } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogTitle } from "@/components/ui/dialog";
import type { Tables } from "@/integrations/supabase/types";
import {
  bookingInput,
  bookingResult,
  MAX_SEATS,
  seatAvailabilityOptions,
  toggleSeat,
  type Seat,
} from "./data";
import { seatly } from "./database";
import { SeatMap } from "./seat-map";

export function ChangeSeatsDialog({
  booking,
  title,
  onClose,
}: {
  booking: Tables<"bookings">;
  title: string;
  onClose: () => void;
}) {
  const [selected, setSelected] = useState(booking.seat_labels);
  const [notice, setNotice] = useState("");
  const [busy, setBusy] = useState(false);
  const queryClient = useQueryClient();
  const availability = useQuery(seatAvailabilityOptions(booking.event_id));
  const seats = availability.data?.map((seat) =>
    booking.seat_labels.includes(seat.label) ? { ...seat, booked: false } : seat,
  );

  function select(seat: Seat) {
    if (!selected.includes(seat.label) && selected.length === MAX_SEATS) {
      toast("You can select up to 4 seats per booking.");
      return;
    }
    setNotice("");
    setSelected(toggleSeat(selected, seat.label, seat.booked));
  }

  async function save() {
    if (busy) return;
    const input = bookingInput.safeParse({ eventId: booking.event_id, seats: selected });
    if (!input.success) {
      setNotice("Select between 1 and 4 seats.");
      return;
    }
    setBusy(true);
    setNotice("");
    try {
      const { data, error } = await seatly.rpc("seatly_change_booking_seats", {
        p_booking_id: booking.id,
        p_seats: input.data.seats,
      });
      if (error) throw new Error(error.message);
      const result = bookingResult.parse(data);
      if (!result.ok) {
        setNotice(
          `${result.conflicts.join(", ")} ${result.conflicts.length === 1 ? "was" : "were"} booked by someone else. Your original reservation is still confirmed.`,
        );
        setSelected(selected.filter((label) => !result.conflicts.includes(label)));
        await availability.refetch();
        return;
      }
      toast.success(`Seats updated for ${result.reference}.`);
      onClose();
      await Promise.all([
        queryClient.invalidateQueries({ queryKey: ["my-bookings"] }),
        queryClient.invalidateQueries({ queryKey: ["managed-events"] }),
        queryClient.invalidateQueries({ queryKey: ["seat-availability", booking.event_id] }),
      ]);
    } catch (error) {
      setNotice(
        error instanceof Error ? error.message : "Unable to change seats. Please try again.",
      );
    } finally {
      setBusy(false);
    }
  }

  return (
    <Dialog
      open
      onOpenChange={(open) => {
        if (!open && !busy) onClose();
      }}
    >
      <DialogContent className="max-h-[90dvh] max-w-2xl overflow-y-auto">
        <DialogTitle>Change seats for {title}</DialogTitle>
        <DialogDescription>
          Choose up to four seats. Your booking reference {booking.reference} stays the same.
        </DialogDescription>
        {availability.isPending && <p role="status">Loading seats…</p>}
        {availability.isError && (
          <p role="alert">
            Couldn’t refresh seats.{" "}
            <Button variant="link" onClick={() => void availability.refetch()}>
              Try again
            </Button>
          </p>
        )}
        {seats && <SeatMap seats={seats} selected={selected} onSelect={select} disabled={busy} />}
        <p className="text-sm text-muted-foreground">
          Current booking {booking.seat_labels.join(", ")} · {selected.length} / {MAX_SEATS}{" "}
          selected
        </p>
        {notice && (
          <p className="notice" role="alert">
            {notice}
          </p>
        )}
        <div className="flex justify-end gap-2">
          <Button variant="outline" disabled={busy} onClick={onClose}>
            Keep current seats
          </Button>
          <Button disabled={busy || !seats?.length || !selected.length} onClick={save}>
            {busy ? "Saving…" : "Save seat change"}
          </Button>
        </div>
      </DialogContent>
    </Dialog>
  );
}
