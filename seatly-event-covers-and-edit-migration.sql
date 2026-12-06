-- Apply after seatly-organizer-migration.sql in the Supabase SQL Editor.
BEGIN;

ALTER TABLE public.events
  ADD COLUMN cover_path text,
  ADD COLUMN edit_version integer NOT NULL DEFAULT 0;
CREATE INDEX events_cover_path_idx ON public.events(cover_path) WHERE cover_path IS NOT NULL;

INSERT INTO storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
VALUES ('seatly-event-covers', 'seatly-event-covers', true, 5242880,
  ARRAY['image/jpeg', 'image/png', 'image/webp']);

CREATE POLICY seatly_covers_upload ON storage.objects
FOR INSERT TO authenticated WITH CHECK (
  bucket_id = 'seatly-event-covers'
  AND (SELECT public.seatly_my_role()) = 'organizer'
  AND split_part(name, '/', 1) = (SELECT auth.uid())::text
  AND split_part(name, '/', 2) ~ '^[0-9a-f-]{36}\.(jpg|png|webp)$'
  AND array_length(string_to_array(name, '/'), 1) = 2
);

-- Public URLs can serve these photos without permitting visitors to list the bucket.
CREATE POLICY seatly_covers_owner_read ON storage.objects
FOR SELECT TO authenticated USING (
  bucket_id = 'seatly-event-covers'
  AND (SELECT public.seatly_my_role()) = 'organizer'
  AND split_part(name, '/', 1) = (SELECT auth.uid())::text
);

-- Serialize attaching and deleting the same path. In particular, a cleanup request
-- after a lost RPC response must never delete a cover that the RPC saved.
CREATE FUNCTION public.seatly_cover_can_delete(p_path text) RETURNS boolean
LANGUAGE plpgsql SECURITY DEFINER SET search_path = ''
AS $$
BEGIN
  IF public.seatly_my_role() <> 'organizer'
    OR split_part(p_path, '/', 1) IS DISTINCT FROM auth.uid()::text THEN
    RETURN false;
  END IF;
  PERFORM pg_advisory_xact_lock(hashtextextended('seatly-cover/' || p_path, 0));
  RETURN NOT EXISTS (SELECT 1 FROM public.events WHERE cover_path = p_path);
END;
$$;

CREATE POLICY seatly_covers_delete_unused ON storage.objects
FOR DELETE TO authenticated USING (
  bucket_id = 'seatly-event-covers' AND public.seatly_cover_can_delete(name)
);

CREATE FUNCTION public.seatly_validate_cover(p_path text) RETURNS void
LANGUAGE plpgsql SECURITY DEFINER SET search_path = ''
AS $$
BEGIN
  IF p_path IS NULL THEN RETURN; END IF;
  IF split_part(p_path, '/', 1) IS DISTINCT FROM auth.uid()::text THEN
    RAISE EXCEPTION 'Choose a cover photo from your own uploads' USING ERRCODE = '42501';
  END IF;
  PERFORM pg_advisory_xact_lock(hashtextextended('seatly-cover/' || p_path, 0));
  IF NOT EXISTS (
    SELECT 1 FROM storage.objects WHERE bucket_id = 'seatly-event-covers' AND name = p_path
  ) THEN
    RAISE EXCEPTION 'Cover photo was not found. Upload it again.';
  END IF;
END;
$$;

-- Reuse the original publish transaction. The older signature still publishes without a cover.
CREATE FUNCTION public.seatly_publish_event(
  p_title text, p_description text, p_category text, p_venue text, p_city text,
  p_local_start timestamp without time zone, p_rows integer, p_seats_per_row integer,
  p_cover_path text
) RETURNS uuid
LANGUAGE plpgsql SECURITY DEFINER SET search_path = ''
AS $$
DECLARE
  v_id uuid;
BEGIN
  v_id := public.seatly_publish_event(
    p_title, p_description, p_category, p_venue, p_city, p_local_start, p_rows, p_seats_per_row
  );
  PERFORM public.seatly_validate_cover(p_cover_path);
  UPDATE public.events SET cover_path = p_cover_path WHERE id = v_id;
  RETURN v_id;
END;
$$;

-- Return the layout state without exposing reservations or attendee details.
CREATE FUNCTION public.seatly_event_for_edit(p_event_id uuid)
RETURNS TABLE (
  id uuid, title text, description text, category text, venue text, city text,
  starts_at timestamptz, cover_path text, image_key text, edit_version integer,
  rows integer, seats_per_row integer, layout_locked boolean, has_confirmed_bookings boolean
)
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = ''
AS $$
  SELECT e.id, e.title, e.description, e.category, e.venue, e.city, e.starts_at,
    e.cover_path, e.image_key, e.edit_version,
    layout.rows, layout.seats_per_row,
    EXISTS (SELECT 1 FROM public.bookings b WHERE b.event_id = e.id),
    EXISTS (SELECT 1 FROM public.bookings b WHERE b.event_id = e.id AND b.status = 'confirmed')
  FROM public.events e
  CROSS JOIN LATERAL (
    SELECT coalesce(max(ascii(left(s.label, 1)) - 64), 0) AS rows,
      coalesce(max(substring(s.label FROM 2)::integer), 0) AS seats_per_row
    FROM public.seats s WHERE s.event_id = e.id
  ) layout
  WHERE e.id = p_event_id AND e.published AND e.organizer_id = auth.uid()
    AND public.seatly_my_role() = 'organizer';
$$;

CREATE FUNCTION public.seatly_update_event(
  p_event_id uuid, p_edit_version integer,
  p_title text, p_description text, p_category text, p_venue text, p_city text,
  p_local_start timestamp without time zone, p_rows integer, p_seats_per_row integer,
  p_cover_path text, p_confirm_schedule_change boolean
) RETURNS uuid
LANGUAGE plpgsql SECURITY DEFINER SET search_path = ''
AS $$
DECLARE
  v_event public.events;
  v_details record;
  v_start timestamptz;
BEGIN
  IF public.seatly_my_role() <> 'organizer' THEN
    RAISE EXCEPTION 'Organizer access required' USING ERRCODE = '42501';
  END IF;

  -- Existing booking, cancellation, seat change, and reset RPCs take this same lock.
  SELECT * INTO v_event FROM public.events
  WHERE id = p_event_id AND published AND organizer_id = auth.uid()
  FOR UPDATE;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'You can only edit your own published events' USING ERRCODE = '42501';
  END IF;
  IF p_edit_version IS DISTINCT FROM v_event.edit_version THEN
    RAISE EXCEPTION 'This event has been updated. Close and reopen the editor to load the latest details.';
  END IF;

  SELECT * INTO v_details FROM public.seatly_event_for_edit(p_event_id);
  IF coalesce(length(btrim(p_title)), 0) NOT BETWEEN 1 AND 150
    OR coalesce(length(btrim(p_description)), 0) NOT BETWEEN 1 AND 3000
    OR coalesce(length(btrim(p_category)), 0) NOT BETWEEN 1 AND 80
    OR coalesce(length(btrim(p_venue)), 0) NOT BETWEEN 1 AND 150
    OR coalesce(length(btrim(p_city)), 0) NOT BETWEEN 1 AND 100 THEN
    RAISE EXCEPTION 'Enter valid event details';
  END IF;
  IF coalesce(p_rows, 0) NOT BETWEEN 1 AND 6
    OR coalesce(p_seats_per_row, 0) NOT BETWEEN 1 AND 10 THEN
    RAISE EXCEPTION 'Choose 1–6 rows and 1–10 seats per row';
  END IF;

  v_start := coalesce(p_local_start AT TIME ZONE 'Asia/Colombo', v_event.starts_at);
  IF NOT isfinite(v_start) OR (v_start <> v_event.starts_at AND v_start <= clock_timestamp()) THEN
    RAISE EXCEPTION 'Choose a future date and time in Asia/Colombo';
  END IF;
  IF v_details.has_confirmed_bookings AND NOT coalesce(p_confirm_schedule_change, false)
    AND (v_start <> v_event.starts_at OR btrim(p_venue) <> v_event.venue) THEN
    RAISE EXCEPTION 'Confirm the change to the date, time or venue for this event' USING ERRCODE = 'ST001';
  END IF;

  IF p_rows <> v_details.rows OR p_seats_per_row <> v_details.seats_per_row THEN
    IF v_details.layout_locked THEN
      RAISE EXCEPTION 'The seat layout is locked because this event has booking history';
    END IF;
    DELETE FROM public.seats WHERE event_id = p_event_id;
    INSERT INTO public.seats(event_id, label)
    SELECT p_event_id, chr(64 + row_number) || seat_number::text
    FROM generate_series(1, p_rows) AS row_number
    CROSS JOIN generate_series(1, p_seats_per_row) AS seat_number;
  END IF;

  IF p_cover_path IS DISTINCT FROM v_event.cover_path THEN
    PERFORM public.seatly_validate_cover(p_cover_path);
  END IF;
  UPDATE public.events SET title = btrim(p_title), description = btrim(p_description),
    category = btrim(p_category), venue = btrim(p_venue), city = btrim(p_city),
    starts_at = v_start, cover_path = p_cover_path, edit_version = edit_version + 1
  WHERE id = p_event_id;
  RETURN p_event_id;
END;
$$;

REVOKE ALL ON FUNCTION public.seatly_validate_cover(text) FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION
  public.seatly_cover_can_delete(text),
  public.seatly_publish_event(text, text, text, text, text, timestamp without time zone, integer, integer, text),
  public.seatly_event_for_edit(uuid),
  public.seatly_update_event(uuid, integer, text, text, text, text, text, timestamp without time zone, integer, integer, text, boolean)
FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION
  public.seatly_cover_can_delete(text),
  public.seatly_publish_event(text, text, text, text, text, timestamp without time zone, integer, integer, text),
  public.seatly_event_for_edit(uuid),
  public.seatly_update_event(uuid, integer, text, text, text, text, text, timestamp without time zone, integer, integer, text, boolean)
TO authenticated;

COMMIT;
