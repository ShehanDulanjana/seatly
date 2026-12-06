import { queryOptions } from "@tanstack/react-query";
import { z } from "zod";
import type { Tables } from "@/integrations/supabase/types";
import jazz from "@/assets/seatly-jazz.jpg";
import orchestra from "@/assets/seatly-orchestra.jpg";
import design from "@/assets/seatly-design.png";
import {
  fetchAccountRole,
  fetchEventPage,
  fetchEventForEdit,
  fetchManagedEvents,
  fetchMyBookings,
  fetchSeatAvailability,
  fetchUpcomingEvents,
} from "./seatly.functions";
export type Event = Tables<"events"> & { cover_path?: string | null };
export type Seat = { label: string; booked: boolean };
export const ROWS = ["A", "B", "C", "D", "E", "F"];
export const MAX_SEATS = 4;
export const bookingInput = z.object({
  eventId: z.uuid(),
  seats: z
    .array(z.string().regex(/^[A-F]([1-9]|10)$/))
    .min(1)
    .max(MAX_SEATS)
    .refine((s) => new Set(s).size === s.length),
});
export const bookingResult = z.discriminatedUnion("ok", [
  z.object({
    ok: z.literal(true),
    reference: z.string(),
    id: z.string(),
    seats: z.array(z.string()),
  }),
  z.object({ ok: z.literal(false), conflicts: z.array(z.string()) }),
]);
export function imageFor(key: string) {
  if (key === "orchestra") return orchestra;
  if (key === "design" || key === "default") return design;
  return jazz;
}
export function dateFor(value: string) {
  return new Intl.DateTimeFormat("en-GB", {
    day: "numeric",
    month: "short",
    year: "numeric",
    timeZone: "Asia/Colombo",
  }).format(new Date(value));
}
export function timeFor(value: string) {
  return new Intl.DateTimeFormat("en-US", {
    hour: "numeric",
    minute: "2-digit",
    timeZone: "Asia/Colombo",
  }).format(new Date(value));
}
export function eventLocalTime(value: string) {
  const parts = new Intl.DateTimeFormat("en-GB", {
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
    hour: "2-digit",
    minute: "2-digit",
    hourCycle: "h23",
    timeZone: "Asia/Colombo",
  }).formatToParts(new Date(value));
  const part = (type: Intl.DateTimeFormatPartTypes) =>
    parts.find((part) => part.type === type)?.value;
  return {
    date: `${part("year")}-${part("month")}-${part("day")}`,
    time: `${part("hour")}:${part("minute")}`,
  };
}
export function toggleSeat(selection: string[], label: string, booked: boolean) {
  if (booked) return selection;
  if (selection.includes(label)) return selection.filter((s) => s !== label);
  return selection.length < MAX_SEATS ? [...selection, label].sort() : selection;
}
export function remainingSelection(selection: string[], availability: Seat[]) {
  return selection.filter((s) => availability.some((a) => a.label === s && !a.booked));
}
export const eventPageOptions = (eventId: string) =>
  queryOptions({
    queryKey: ["event-page", eventId],
    queryFn: () => fetchEventPage(eventId),
  });
export const upcomingEventsOptions = () =>
  queryOptions({ queryKey: ["upcoming-events"], queryFn: fetchUpcomingEvents });
export const seatAvailabilityOptions = (eventId: string) =>
  queryOptions({
    queryKey: ["seat-availability", eventId],
    queryFn: () => fetchSeatAvailability(eventId),
    refetchInterval: 15_000,
  });
export const myBookingsOptions = (userId: string) =>
  queryOptions({ queryKey: ["my-bookings", userId], queryFn: () => fetchMyBookings(userId) });
export const accountRoleOptions = (userId: string) =>
  queryOptions({ queryKey: ["account-role", userId], queryFn: fetchAccountRole, staleTime: 0 });
export const eventEditOptions = (userId: string, eventId: string) =>
  queryOptions({
    queryKey: ["event-for-edit", userId, eventId],
    queryFn: () => fetchEventForEdit(eventId),
  });
export const managedEventsOptions = (userId: string) =>
  queryOptions({ queryKey: ["managed-events", userId], queryFn: fetchManagedEvents });

export const eventDetailsInput = z.object({
  title: z.string().trim().min(1).max(150),
  description: z.string().trim().min(1).max(3000),
  category: z.string().trim().min(1).max(80),
  venue: z.string().trim().min(1).max(150),
  city: z.string().trim().min(1).max(100),
  date: z.iso.date(),
  time: z.string().regex(/^([01]\d|2[0-3]):[0-5]\d$/),
  rows: z.number().int().min(1).max(6),
  seatsPerRow: z.number().int().min(1).max(10),
});
export function pageHead(title: string, description: string, image?: string) {
  return {
    meta: [
      { title },
      { name: "description", content: description },
      { property: "og:title", content: title },
      { property: "og:description", content: description },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary_large_image" },
      ...(image?.startsWith("https://")
        ? [
            { property: "og:image", content: image },
            { name: "twitter:image", content: image },
          ]
        : []),
    ],
  };
}
