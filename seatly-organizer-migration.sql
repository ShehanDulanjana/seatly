-- Apply once to the existing Seatly database in the Supabase SQL Editor.
BEGIN;

-- Missing membership means attendee. Only trusted database operators assign roles.
CREATE TABLE public.seatly_account_roles (
  user_id uuid PRIMARY KEY REFERENCES auth.users(id) ON DELETE CASCADE,
  role text NOT NULL CHECK (role IN ('organizer', 'admin'))
);
ALTER TABLE public.seatly_account_roles ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.seatly_account_roles FROM PUBLIC, anon, authenticated;

ALTER TABLE public.events
  ADD COLUMN organizer_id uuid REFERENCES auth.users(id) ON DELETE SET NULL,
  ADD COLUMN published boolean NOT NULL DEFAULT true;
ALTER TABLE public.events ALTER COLUMN published SET DEFAULT false;
CREATE INDEX events_organizer_idx ON public.events(organizer_id);

DROP POLICY events_public_read ON public.events;
CREATE POLICY events_public_read ON public.events
  FOR SELECT TO anon, authenticated USING (published);

-- The browser writes through RPCs. Existing booking and reservation read policies stay in place.
REVOKE INSERT, UPDATE, DELETE, TRUNCATE ON
  public.events, public.seats, public.bookings, public.seat_reservations
  FROM PUBLIC, anon, authenticated;
REVOKE SELECT ON public.seats FROM PUBLIC, anon, authenticated;

CREATE FUNCTION public.seatly_my_role() RETURNS text
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = ''
AS $$
  SELECT coalesce(
    (SELECT role FROM public.seatly_account_roles WHERE user_id = auth.uid()),
    'attendee'
  );
$$;

CREATE FUNCTION public.seatly_publish_event(
  p_title text, p_description text, p_category text, p_venue text, p_city text,
  p_local_start timestamp without time zone, p_rows integer, p_seats_per_row integer
) RETURNS uuid
LANGUAGE plpgsql SECURITY DEFINER SET search_path = ''
AS $$
DECLARE
  v_user uuid := auth.uid();
  v_start timestamptz := p_local_start AT TIME ZONE 'Asia/Colombo';
  v_event uuid;
BEGIN
  IF v_user IS NULL OR public.seatly_my_role() <> 'organizer' THEN
    RAISE EXCEPTION 'Organizer access required' USING ERRCODE = '42501';
  END IF;

  IF coalesce(length(btrim(p_title)), 0) NOT BETWEEN 1 AND 150
    OR coalesce(length(btrim(p_description)), 0) NOT BETWEEN 1 AND 3000
    OR coalesce(length(btrim(p_category)), 0) NOT BETWEEN 1 AND 80
    OR coalesce(length(btrim(p_venue)), 0) NOT BETWEEN 1 AND 150
    OR coalesce(length(btrim(p_city)), 0) NOT BETWEEN 1 AND 100 THEN
    RAISE EXCEPTION 'Enter valid event details';
  END IF;
  IF v_start IS NULL OR NOT isfinite(v_start) OR v_start <= clock_timestamp() THEN
    RAISE EXCEPTION 'Choose a future date and time in Asia/Colombo';
  END IF;
  IF coalesce(p_rows, 0) NOT BETWEEN 1 AND 6
    OR coalesce(p_seats_per_row, 0) NOT BETWEEN 1 AND 10 THEN
    RAISE EXCEPTION 'Choose 1–6 rows and 1–10 seats per row';
  END IF;

  INSERT INTO public.events(title, description, category, venue, city, starts_at, image_key, organizer_id, published)
  VALUES (btrim(p_title), btrim(p_description), btrim(p_category), btrim(p_venue),
    btrim(p_city), v_start, 'default', v_user, true)
  RETURNING id INTO v_event;

  INSERT INTO public.seats(event_id, label)
  SELECT v_event, chr(64 + row_number) || seat_number::text
  FROM generate_series(1, p_rows) AS row_number
  CROSS JOIN generate_series(1, p_seats_per_row) AS seat_number;

  RETURN v_event;
END;
$$;

CREATE FUNCTION public.seatly_managed_events()
RETURNS TABLE (
  id uuid, title text, starts_at timestamptz, total integer, booked integer, available integer
)
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = ''
AS $$
  SELECT e.id, e.title, e.starts_at, count(s.label)::integer, count(r.seat_label)::integer,
    (count(s.label) - count(r.seat_label))::integer
  FROM public.events e
  LEFT JOIN public.seats s ON s.event_id = e.id
  LEFT JOIN public.seat_reservations r ON r.event_id = s.event_id AND r.seat_label = s.label
  WHERE auth.uid() IS NOT NULL AND (
    public.seatly_my_role() = 'admin'
    OR (public.seatly_my_role() = 'organizer' AND e.organizer_id = auth.uid())
  )
  GROUP BY e.id
  ORDER BY e.starts_at, e.id;
$$;

CREATE OR REPLACE FUNCTION public.seat_availability(p_event_id uuid)
RETURNS TABLE(label text, booked boolean)
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = ''
AS $$
  SELECT s.label, EXISTS (
    SELECT 1 FROM public.seat_reservations r WHERE r.event_id = s.event_id AND r.seat_label = s.label
  )
  FROM public.seats s JOIN public.events e ON e.id = s.event_id
  WHERE s.event_id = p_event_id AND e.published
  ORDER BY s.label;
$$;

CREATE OR REPLACE FUNCTION public.confirm_booking(p_event_id uuid, p_seats text[])
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path = ''
AS $$
DECLARE
  v_user uuid := auth.uid();
  v_start timestamptz;
  v_conflicts text[];
  v_booking public.bookings;
BEGIN
  IF v_user IS NULL THEN RAISE EXCEPTION 'Sign in to confirm your booking'; END IF;
  IF p_seats IS NULL OR cardinality(p_seats) NOT BETWEEN 1 AND 4
    OR (SELECT count(DISTINCT x) FROM unnest(p_seats) x) <> cardinality(p_seats) THEN
    RAISE EXCEPTION 'Choose between one and four unique seats';
  END IF;

  SELECT starts_at INTO v_start FROM public.events WHERE id = p_event_id AND published FOR UPDATE;
  IF v_start IS NULL OR v_start <= clock_timestamp() THEN RAISE EXCEPTION 'This event is no longer available'; END IF;
  IF EXISTS (
    SELECT 1 FROM unnest(p_seats) x WHERE NOT EXISTS (
      SELECT 1 FROM public.seats s WHERE s.event_id = p_event_id AND s.label = x
    )
  ) THEN RAISE EXCEPTION 'Invalid seat selection'; END IF;

  SELECT array_agg(seat_label ORDER BY seat_label) INTO v_conflicts
  FROM public.seat_reservations WHERE event_id = p_event_id AND seat_label = ANY(p_seats);
  IF v_conflicts IS NOT NULL THEN RETURN jsonb_build_object('ok', false, 'conflicts', v_conflicts); END IF;

  INSERT INTO public.bookings(user_id, event_id, seat_labels)
  VALUES (v_user, p_event_id, p_seats) RETURNING * INTO v_booking;
  INSERT INTO public.seat_reservations(event_id, seat_label, booking_id)
  SELECT p_event_id, x, v_booking.id FROM unnest(p_seats) x;
  RETURN jsonb_build_object('ok', true, 'reference', v_booking.reference, 'id', v_booking.id, 'seats', v_booking.seat_labels);
END;
$$;

CREATE FUNCTION public.seatly_change_booking_seats(p_booking_id uuid, p_seats text[])
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path = ''
AS $$
DECLARE
  v_user uuid := auth.uid();
  v_event uuid;
  v_start timestamptz;
  v_conflicts text[];
  v_booking public.bookings;
BEGIN
  IF v_user IS NULL THEN RAISE EXCEPTION 'Sign in to change your seats'; END IF;
  IF p_seats IS NULL OR cardinality(p_seats) NOT BETWEEN 1 AND 4
    OR (SELECT count(DISTINCT x) FROM unnest(p_seats) x) <> cardinality(p_seats) THEN
    RAISE EXCEPTION 'Choose between one and four unique seats';
  END IF;

  SELECT event_id INTO v_event FROM public.bookings WHERE id = p_booking_id AND user_id = v_user;
  IF v_event IS NULL THEN RAISE EXCEPTION 'Booking not found' USING ERRCODE = '42501'; END IF;

  -- Confirmation, cancellation, seat changes and reset all lock the event first.
  SELECT starts_at INTO v_start FROM public.events WHERE id = v_event AND published FOR UPDATE;
  SELECT * INTO v_booking FROM public.bookings WHERE id = p_booking_id AND user_id = v_user FOR UPDATE;
  IF v_start IS NULL OR v_start <= clock_timestamp() OR v_booking.status IS DISTINCT FROM 'confirmed' THEN
    RAISE EXCEPTION 'Only upcoming confirmed bookings can be changed';
  END IF;
  IF EXISTS (
    SELECT 1 FROM unnest(p_seats) x WHERE NOT EXISTS (
      SELECT 1 FROM public.seats s WHERE s.event_id = v_event AND s.label = x
    )
  ) THEN RAISE EXCEPTION 'Invalid seat selection'; END IF;

  SELECT array_agg(seat_label ORDER BY seat_label) INTO v_conflicts FROM public.seat_reservations
  WHERE event_id = v_event AND seat_label = ANY(p_seats) AND booking_id <> p_booking_id;
  IF v_conflicts IS NOT NULL THEN RETURN jsonb_build_object('ok', false, 'conflicts', v_conflicts); END IF;

  DELETE FROM public.seat_reservations WHERE booking_id = p_booking_id AND NOT (seat_label = ANY(p_seats));
  INSERT INTO public.seat_reservations(event_id, seat_label, booking_id)
  SELECT v_event, x, p_booking_id FROM unnest(p_seats) x
  WHERE NOT (x = ANY(v_booking.seat_labels));
  UPDATE public.bookings SET seat_labels = p_seats WHERE id = p_booking_id;

  RETURN jsonb_build_object('ok', true, 'reference', v_booking.reference, 'id', p_booking_id, 'seats', p_seats);
END;
$$;

CREATE FUNCTION public.seatly_reset_event_bookings(p_event_id uuid) RETURNS integer
LANGUAGE plpgsql SECURITY DEFINER SET search_path = ''
AS $$
DECLARE
  v_user uuid := auth.uid();
  v_role text := public.seatly_my_role();
  v_start timestamptz;
  v_count integer;
BEGIN
  SELECT starts_at INTO v_start FROM public.events WHERE id = p_event_id AND v_user IS NOT NULL
    AND (v_role = 'admin' OR (v_role = 'organizer' AND organizer_id = v_user))
  FOR UPDATE;
  IF v_start IS NULL THEN RAISE EXCEPTION 'You cannot reset this event' USING ERRCODE = '42501'; END IF;
  IF v_start <= clock_timestamp() THEN RAISE EXCEPTION 'Only upcoming events can be reset'; END IF;

  DELETE FROM public.seat_reservations WHERE event_id = p_event_id;
  UPDATE public.bookings SET status = 'cancelled' WHERE event_id = p_event_id AND status = 'confirmed';
  GET DIAGNOSTICS v_count = ROW_COUNT;
  RETURN v_count;
END;
$$;

REVOKE ALL ON FUNCTION
  public.seatly_my_role(),
  public.seatly_publish_event(text, text, text, text, text, timestamp without time zone, integer, integer),
  public.seatly_managed_events(),
  public.seatly_change_booking_seats(uuid, text[]),
  public.seatly_reset_event_bookings(uuid)
FROM PUBLIC, anon, authenticated;

GRANT EXECUTE ON FUNCTION
  public.seatly_my_role(),
  public.seatly_publish_event(text, text, text, text, text, timestamp without time zone, integer, integer),
  public.seatly_managed_events(),
  public.seatly_change_booking_seats(uuid, text[]),
  public.seatly_reset_event_bookings(uuid)
TO authenticated;

COMMIT;
