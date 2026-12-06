import { useEffect, useRef, useState, type FormEvent } from "react";
import { useQueryClient } from "@tanstack/react-query";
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
import { seatly, type EventForEdit } from "./database";
import { eventDetailsInput, eventLocalTime, ROWS, type Seat } from "./data";
import { SeatMap } from "./seat-map";
import {
  coverFileError,
  coverPhotoUrl,
  newCoverPath,
  removeCover,
  uploadCover,
} from "./cover-photos";

type EventValues = ReturnType<typeof eventDetailsInput.parse>;

const fields = [
  { name: "title", label: "Title", maxLength: 150 },
  { name: "category", label: "Category", maxLength: 80 },
  { name: "venue", label: "Venue", maxLength: 150 },
  { name: "city", label: "City", maxLength: 100 },
] as const;

export function EventForm({
  userId,
  existing,
  onClose,
  onBusyChange,
}: {
  userId: string;
  existing?: EventForEdit;
  onClose?: () => void;
  onBusyChange?: (busy: boolean) => void;
}) {
  const initialTime = existing ? eventLocalTime(existing.starts_at) : undefined;
  const [rows, setRows] = useState(existing?.rows ?? 2);
  const [seatsPerRow, setSeatsPerRow] = useState(existing?.seats_per_row ?? 3);
  const [busy, setBusy] = useState(false);
  const submitting = useRef(false);
  const [error, setError] = useState("");
  const [cover, setCover] = useState<File | null>(null);
  const [coverError, setCoverError] = useState("");
  const [keepCover, setKeepCover] = useState(true);
  const [previewUrl, setPreviewUrl] = useState<string>();
  const [confirmation, setConfirmation] = useState<{
    form: HTMLFormElement;
    values: EventValues;
  } | null>(null);
  const queryClient = useQueryClient();
  const currentCover = existing?.cover_path ?? null;
  const currentCoverUrl = currentCover && keepCover ? coverPhotoUrl(currentCover) : undefined;
  const photo = cover ? previewUrl : currentCoverUrl;

  useEffect(() => {
    if (!cover) {
      setPreviewUrl(undefined);
      return;
    }
    const url = URL.createObjectURL(cover);
    setPreviewUrl(url);
    return () => URL.revokeObjectURL(url);
  }, [cover]);

  const preview: Seat[] = ROWS.slice(0, rows).flatMap((row) =>
    Array.from({ length: seatsPerRow }, (_, index) => ({
      label: `${row}${index + 1}`,
      booked: false,
    })),
  );

  function localStart(values: EventValues) {
    return initialTime?.date === values.date && initialTime.time === values.time
      ? null
      : `${values.date}T${values.time}`;
  }

  async function cleanup(path: string) {
    try {
      await removeCover(path);
    } catch {
      toast.error("Couldn't clean up an unused cover photo.");
    }
  }

  async function save(form: HTMLFormElement, values: EventValues, confirmed = false) {
    if (submitting.current) return;
    submitting.current = true;
    setBusy(true);
    onBusyChange?.(true);
    setError("");
    let uploadedPath: string | undefined;
    let eventId: string | undefined;
    try {
      if (cover) {
        uploadedPath = newCoverPath(userId, cover);
        await uploadCover(uploadedPath, cover);
      }

      const details = {
        p_title: values.title,
        p_description: values.description,
        p_category: values.category,
        p_venue: values.venue,
        p_city: values.city,
        p_rows: values.rows,
        p_seats_per_row: values.seatsPerRow,
        p_cover_path: uploadedPath ?? (keepCover ? currentCover : null),
      };
      const result = existing
        ? await seatly.rpc("seatly_update_event", {
            ...details,
            p_event_id: existing.id,
            p_edit_version: existing.edit_version,
            p_local_start: localStart(values),
            p_confirm_schedule_change: confirmed,
          })
        : await seatly.rpc("seatly_publish_event", {
            ...details,
            p_local_start: `${values.date}T${values.time}`,
          });

      if (result.error) {
        if (result.error.code === "ST001") {
          setConfirmation({ form, values });
          return;
        }
        throw new Error(result.error.message);
      }
      eventId = result.data;
      if (currentCover && currentCover !== details.p_cover_path) await cleanup(currentCover);
    } catch (error) {
      setError(
        error instanceof Error ? error.message : "Unable to save the event. Please try again.",
      );
      return;
    } finally {
      if (uploadedPath && !eventId) await cleanup(uploadedPath);
      submitting.current = false;
      setBusy(false);
      onBusyChange?.(false);
    }

    void Promise.all([
      queryClient.invalidateQueries({ queryKey: ["upcoming-events"] }),
      queryClient.invalidateQueries({ queryKey: ["managed-events", userId] }),
      queryClient.invalidateQueries({ queryKey: ["event-page", eventId] }),
      queryClient.invalidateQueries({ queryKey: ["seat-availability", eventId] }),
      queryClient.invalidateQueries({ queryKey: ["my-bookings"] }),
    ]);
    if (existing) {
      toast.success("Event updated.");
      onClose?.();
    } else {
      form.reset();
      setRows(2);
      setSeatsPerRow(3);
      setCover(null);
      toast.success(`${values.title} is published.`);
    }
  }

  function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (submitting.current || coverError) return;
    setError("");
    const form = event.currentTarget;
    const details = eventDetailsInput.safeParse({
      ...Object.fromEntries(new FormData(form)),
      rows,
      seatsPerRow,
    });
    if (!details.success) {
      setError("Fill in every field and choose a valid date and time.");
      return;
    }

    const values = details.data;
    if (
      existing?.has_confirmed_bookings &&
      (localStart(values) || values.venue !== existing.venue)
    ) {
      setConfirmation({ form, values });
      return;
    }
    void save(form, values);
  }

  return (
    <>
      <form onSubmit={submit}>
        <fieldset disabled={busy} className="grid gap-4 lg:grid-cols-2">
          <div className="grid gap-4 sm:grid-cols-2">
            {fields.map((field) => (
              <label className="form-label" key={field.name}>
                {field.label}
                <input
                  className="form-input mt-2"
                  name={field.name}
                  required
                  maxLength={field.maxLength}
                  defaultValue={existing?.[field.name]}
                />
              </label>
            ))}
            <label className="form-label sm:col-span-2">
              Description
              <textarea
                className="form-input mt-2 min-h-24"
                name="description"
                required
                maxLength={3000}
                defaultValue={existing?.description}
              />
            </label>
            <label className="form-label">
              Date (Asia/Colombo)
              <input
                className="form-input mt-2"
                type="date"
                name="date"
                required
                defaultValue={initialTime?.date}
              />
            </label>
            <label className="form-label">
              Time (Asia/Colombo)
              <input
                className="form-input mt-2"
                type="time"
                name="time"
                required
                defaultValue={initialTime?.time}
              />
            </label>
          </div>
          <div className="min-w-0 space-y-4">
            <div className="grid grid-cols-2 gap-4">
              <label className="form-label">
                Rows
                <select
                  className="form-input mt-2"
                  value={rows}
                  disabled={existing?.layout_locked}
                  onChange={(event) => setRows(Number(event.target.value))}
                >
                  {ROWS.map((row, index) => (
                    <option key={row}>{index + 1}</option>
                  ))}
                </select>
              </label>
              <label className="form-label">
                Seats per row
                <select
                  className="form-input mt-2"
                  value={seatsPerRow}
                  disabled={existing?.layout_locked}
                  onChange={(event) => setSeatsPerRow(Number(event.target.value))}
                >
                  {Array.from({ length: 10 }, (_, index) => (
                    <option key={index}>{index + 1}</option>
                  ))}
                </select>
              </label>
            </div>
            {existing?.layout_locked && (
              <p className="text-sm text-muted-foreground">
                The seat layout is locked because this event has booking history.
              </p>
            )}
            <div className="rounded-xl border p-3" aria-label="Seat layout preview" role="region">
              <h3 className="mb-3 text-sm font-semibold">Seat preview · {preview.length} seats</h3>
              <SeatMap seats={preview} />
            </div>
          </div>
          <div className="min-w-0 lg:col-span-2">
            <label className="form-label">
              Choose cover photo
              <input
                className="form-input mt-2"
                type="file"
                accept=".jpg,.jpeg,.png,.webp,image/jpeg,image/png,image/webp"
                aria-describedby="cover-photo-help"
                onChange={(event) => {
                  const file = event.target.files?.[0];
                  event.target.value = "";
                  if (!file) return;
                  const invalid = coverFileError(file);
                  setCoverError(invalid);
                  if (!invalid) setCover(file);
                }}
              />
            </label>
            <p id="cover-photo-help" className="text-xs text-muted-foreground">
              Optional. JPG, PNG, or WebP up to 5 MB.
            </p>
            {coverError && (
              <div className="flex flex-wrap items-center gap-2">
                <p className="form-error" role="alert">
                  {coverError}
                </p>
                <Button type="button" size="sm" variant="link" onClick={() => setCoverError("")}>
                  Discard invalid selection
                </Button>
              </div>
            )}
            {(cover || currentCoverUrl) && (
              <div className="mt-3 space-y-2">
                {photo && (
                  <img
                    className="h-32 w-56 rounded-md object-cover"
                    src={photo}
                    alt="Cover photo preview"
                  />
                )}
                {cover && <p className="break-all text-xs text-muted-foreground">{cover.name}</p>}
                <Button
                  type="button"
                  size="sm"
                  variant="outline"
                  onClick={() => {
                    setCover(null);
                    setKeepCover(false);
                    setCoverError("");
                  }}
                >
                  Remove photo
                </Button>
              </div>
            )}
            {currentCover && (cover || !keepCover) && (
              <Button
                type="button"
                variant="link"
                size="sm"
                onClick={() => {
                  setCover(null);
                  setKeepCover(true);
                  setCoverError("");
                }}
              >
                Keep current photo
              </Button>
            )}
          </div>
        </fieldset>
        {error && (
          <p className="form-error mt-4" role="alert">
            {error}
          </p>
        )}
        <div className="mt-4 flex gap-2">
          {existing && (
            <Button type="button" variant="outline" disabled={busy} onClick={onClose}>
              Cancel
            </Button>
          )}
          <Button type="submit" disabled={busy || !!coverError}>
            {existing
              ? busy
                ? "Saving…"
                : "Save changes"
              : busy
                ? "Publishing…"
                : "Publish event"}
          </Button>
        </div>
      </form>
      <AlertDialog
        open={!!confirmation && !busy}
        onOpenChange={(open) => {
          if (!open) setConfirmation(null);
        }}
      >
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>Change the schedule or venue for {existing?.title}?</AlertDialogTitle>
            <AlertDialogDescription>
              This event has confirmed bookings. Their booking references and seats will stay the
              same, and the updated details will appear in My bookings.
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel>Keep editing</AlertDialogCancel>
            <Button
              onClick={() => {
                if (!confirmation) return;
                const { form, values } = confirmation;
                setConfirmation(null);
                void save(form, values, true);
              }}
            >
              Confirm and save
            </Button>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </>
  );
}
