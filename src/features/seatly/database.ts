import type { SupabaseClient } from "@supabase/supabase-js";
import { supabase } from "@/integrations/supabase/client";
import type { Database, Json } from "@/integrations/supabase/types";

export type AccountRole = "attendee" | "organizer" | "admin";
export type ManagedEvent = {
  id: string;
  title: string;
  starts_at: string;
  total: number;
  booked: number;
  available: number;
};

export type EventForEdit = {
  id: string;
  title: string;
  description: string;
  category: string;
  venue: string;
  city: string;
  starts_at: string;
  cover_path: string | null;
  image_key: string;
  edit_version: number;
  rows: number;
  seats_per_row: number;
  layout_locked: boolean;
  has_confirmed_bookings: boolean;
};

type EventDetailsArgs = {
  p_title: string;
  p_description: string;
  p_category: string;
  p_venue: string;
  p_city: string;
  p_rows: number;
  p_seats_per_row: number;
  p_cover_path: string | null;
};

// Extend the generated types with the manual Seatly migrations.
type SeatlyDatabase = Omit<Database, "public"> & {
  public: Omit<Database["public"], "Functions" | "Tables"> & {
    Tables: Omit<Database["public"]["Tables"], "events"> & {
      events: Omit<Database["public"]["Tables"]["events"], "Row"> & {
        Row: Database["public"]["Tables"]["events"]["Row"] & { cover_path: string | null };
      };
    };
    Functions: Database["public"]["Functions"] & {
      seatly_my_role: { Args: Record<never, never>; Returns: AccountRole };
      seatly_publish_event: {
        Args: EventDetailsArgs & { p_local_start: string };
        Returns: string;
      };
      seatly_event_for_edit: { Args: { p_event_id: string }; Returns: EventForEdit[] };
      seatly_update_event: {
        Args: EventDetailsArgs & {
          p_event_id: string;
          p_edit_version: number;
          p_local_start: string | null;
          p_confirm_schedule_change: boolean;
        };
        Returns: string;
      };
      seatly_managed_events: { Args: Record<never, never>; Returns: ManagedEvent[] };
      seatly_change_booking_seats: {
        Args: { p_booking_id: string; p_seats: string[] };
        Returns: Json;
      };
      seatly_reset_event_bookings: { Args: { p_event_id: string }; Returns: number };
    };
  };
};

export const seatly = supabase as SupabaseClient<SeatlyDatabase>;
