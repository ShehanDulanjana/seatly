import { useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogTitle } from "@/components/ui/dialog";
import { eventEditOptions } from "./data";
import { EventForm } from "./event-form";

export function EditEventDialog({
  eventId,
  userId,
  onClose,
}: {
  eventId: string;
  userId: string;
  onClose: () => void;
}) {
  const [busy, setBusy] = useState(false);
  const edit = useQuery({
    ...eventEditOptions(userId, eventId),
    gcTime: 0,
    refetchOnWindowFocus: false,
    refetchOnReconnect: false,
    retry: false,
  });
  return (
    <Dialog
      open
      onOpenChange={(open) => {
        if (!open && !busy) onClose();
      }}
    >
      <DialogContent className="max-h-[90dvh] max-w-4xl overflow-y-auto">
        <DialogTitle>Edit event</DialogTitle>
        <DialogDescription>
          {edit.data?.title ?? "Load the current published event details."}
        </DialogDescription>
        {edit.isPending && <p role="status">Loading event…</p>}
        {edit.isError && (
          <div>
            <p role="alert" className="form-error">
              {edit.error.message}
            </p>
            <Button variant="link" onClick={() => void edit.refetch()}>
              Try again
            </Button>
          </div>
        )}
        {edit.data && (
          <EventForm
            userId={userId}
            existing={edit.data}
            onClose={onClose}
            onBusyChange={setBusy}
          />
        )}
      </DialogContent>
    </Dialog>
  );
}
