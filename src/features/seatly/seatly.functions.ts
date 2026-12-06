import { z } from "zod";
import { supabase } from "@/integrations/supabase/client";
import { seatly } from "./database";

export async function fetchUpcomingEvents() {
  const { data, error } = await seatly
    .from("events")
    .select("*")
    .gt("starts_at", new Date().toISOString())
    .order("starts_at");
  if (error) throw new Error(error.message);
  return data;
}

export async function fetchEventPage(eventId: string) {
  const id = z.uuid().parse(eventId);
  const [event, seats] = await Promise.all([
    seatly
      .from("events")
      .select("*")
      .eq("id", id)
      .gt("starts_at", new Date().toISOString())
      .maybeSingle(),
    fetchSeatAvailability(id),
  ]);
  if (event.error) throw new Error(event.error.message);
  return { event: event.data, seats };
}

export async function fetchSeatAvailability(eventId: string) {
  const { data, error } = await supabase.rpc("seat_availability", { p_event_id: eventId });
  if (error) throw new Error(error.message);
  return data;
}

export async function fetchMyBookings(userId: string) {
  const { data, error } = await seatly
    .from("bookings")
    .select("*, events(*)")
    .eq("user_id", userId)
    .order("created_at", { ascending: false })
    .limit(100);
  if (error) throw new Error(error.message);
  return data;
}

export async function fetchAccountRole() {
  const { data, error } = await seatly.rpc("seatly_my_role");
  if (error) throw new Error(error.message);
  return data;
}

export async function fetchManagedEvents() {
  const { data, error } = await seatly.rpc("seatly_managed_events");
  if (error) throw new Error(error.message);
  return data;
}

export async function fetchEventForEdit(eventId: string) {
  const { data, error } = await seatly
    .rpc("seatly_event_for_edit", { p_event_id: eventId })
    .maybeSingle();
  if (error) throw new Error(error.message);
  if (!data) throw new Error("You can only edit your own published events.");
  return data;
}
