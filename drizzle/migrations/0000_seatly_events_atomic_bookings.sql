CREATE TABLE public.events (id uuid PRIMARY KEY DEFAULT gen_random_uuid(), title text NOT NULL, category text NOT NULL, starts_at timestamptz NOT NULL, venue text NOT NULL, city text NOT NULL, description text NOT NULL, image_key text NOT NULL);
GRANT SELECT ON public.events TO anon, authenticated; GRANT ALL ON public.events TO service_role;
ALTER TABLE public.events ENABLE ROW LEVEL SECURITY;
CREATE POLICY events_public_read ON public.events FOR SELECT TO anon, authenticated USING (true);
CREATE TABLE public.seats (event_id uuid NOT NULL REFERENCES public.events(id), label text NOT NULL CHECK (label ~ '^[A-F]([1-9]|10)$'), PRIMARY KEY(event_id,label));
GRANT SELECT ON public.seats TO anon, authenticated; GRANT ALL ON public.seats TO service_role;
ALTER TABLE public.seats ENABLE ROW LEVEL SECURITY;
CREATE POLICY seats_public_read ON public.seats FOR SELECT TO anon, authenticated USING (true);
CREATE TABLE public.bookings (id uuid PRIMARY KEY DEFAULT gen_random_uuid(), reference text NOT NULL UNIQUE DEFAULT ('ST-' || upper(substr(replace(gen_random_uuid()::text,'-',''),1,12))), user_id uuid, event_id uuid NOT NULL REFERENCES public.events(id), seat_labels text[] NOT NULL CHECK(cardinality(seat_labels) BETWEEN 1 AND 4), status text NOT NULL DEFAULT 'confirmed' CHECK(status IN ('confirmed','cancelled')), created_at timestamptz NOT NULL DEFAULT now());
GRANT SELECT ON public.bookings TO authenticated; GRANT ALL ON public.bookings TO service_role;
ALTER TABLE public.bookings ENABLE ROW LEVEL SECURITY;
CREATE POLICY bookings_owner_read ON public.bookings FOR SELECT TO authenticated USING(user_id = (select auth.uid()));
CREATE INDEX bookings_user_created_idx ON public.bookings(user_id,created_at DESC); CREATE INDEX bookings_event_idx ON public.bookings(event_id);
CREATE TABLE public.seat_reservations (event_id uuid NOT NULL, seat_label text NOT NULL, booking_id uuid NOT NULL REFERENCES public.bookings(id), PRIMARY KEY(event_id,seat_label), FOREIGN KEY(event_id,seat_label) REFERENCES public.seats(event_id,label));
GRANT SELECT ON public.seat_reservations TO authenticated; GRANT ALL ON public.seat_reservations TO service_role;
ALTER TABLE public.seat_reservations ENABLE ROW LEVEL SECURITY;
CREATE POLICY reservations_owner_read ON public.seat_reservations FOR SELECT TO authenticated USING(booking_id IN (SELECT id FROM public.bookings WHERE user_id=(select auth.uid())));
CREATE INDEX reservations_booking_idx ON public.seat_reservations(booking_id);
CREATE FUNCTION public.seat_availability(p_event_id uuid) RETURNS TABLE(label text, booked boolean) LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public AS $$ SELECT s.label, EXISTS(SELECT 1 FROM public.seat_reservations r WHERE r.event_id=s.event_id AND r.seat_label=s.label) FROM public.seats s WHERE s.event_id=p_event_id ORDER BY s.label $$;
REVOKE ALL ON FUNCTION public.seat_availability(uuid) FROM PUBLIC; GRANT EXECUTE ON FUNCTION public.seat_availability(uuid) TO anon,authenticated,service_role;
CREATE FUNCTION public.confirm_booking(p_event_id uuid,p_seats text[]) RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE v_user uuid:=auth.uid(); v_start timestamptz; v_conflicts text[]; v_booking public.bookings;
BEGIN
IF v_user IS NULL THEN RAISE EXCEPTION 'Sign in to confirm your booking'; END IF;
IF p_seats IS NULL OR cardinality(p_seats) NOT BETWEEN 1 AND 4 OR (SELECT count(DISTINCT x) FROM unnest(p_seats) x) <> cardinality(p_seats) THEN RAISE EXCEPTION 'Choose between one and four unique seats'; END IF;
SELECT starts_at INTO v_start FROM public.events WHERE id=p_event_id FOR UPDATE;
IF v_start IS NULL OR v_start <= now() THEN RAISE EXCEPTION 'This event is no longer available'; END IF;
IF EXISTS(SELECT 1 FROM unnest(p_seats) x WHERE x IS NULL OR NOT EXISTS(SELECT 1 FROM public.seats s WHERE s.event_id=p_event_id AND s.label=x)) THEN RAISE EXCEPTION 'Invalid seat selection'; END IF;
SELECT array_agg(seat_label ORDER BY seat_label) INTO v_conflicts FROM public.seat_reservations WHERE event_id=p_event_id AND seat_label=ANY(p_seats);
IF v_conflicts IS NOT NULL THEN RETURN jsonb_build_object('ok',false,'conflicts',v_conflicts); END IF;
INSERT INTO public.bookings(user_id,event_id,seat_labels) VALUES(v_user,p_event_id,p_seats) RETURNING * INTO v_booking;
INSERT INTO public.seat_reservations(event_id,seat_label,booking_id) SELECT p_event_id,x,v_booking.id FROM unnest(p_seats) x;
RETURN jsonb_build_object('ok',true,'reference',v_booking.reference,'id',v_booking.id,'seats',v_booking.seat_labels);
END $$;
REVOKE ALL ON FUNCTION public.confirm_booking(uuid,text[]) FROM PUBLIC,anon; GRANT EXECUTE ON FUNCTION public.confirm_booking(uuid,text[]) TO authenticated;
CREATE FUNCTION public.cancel_booking(p_booking_id uuid) RETURNS boolean LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE v_event uuid; v_booking public.bookings; v_start timestamptz;
BEGIN
IF auth.uid() IS NULL THEN RAISE EXCEPTION 'Sign in to cancel your booking'; END IF;
SELECT event_id INTO v_event FROM public.bookings WHERE id=p_booking_id AND user_id=auth.uid();
IF v_event IS NULL THEN RAISE EXCEPTION 'Booking not found'; END IF;
SELECT starts_at INTO v_start FROM public.events WHERE id=v_event FOR UPDATE;
SELECT * INTO v_booking FROM public.bookings WHERE id=p_booking_id AND user_id=auth.uid() FOR UPDATE;
IF v_start <= now() THEN RAISE EXCEPTION 'Only upcoming bookings can be cancelled'; END IF;
IF v_booking.status='cancelled' THEN RETURN true; END IF;
DELETE FROM public.seat_reservations WHERE booking_id=p_booking_id;
UPDATE public.bookings SET status='cancelled' WHERE id=p_booking_id;
RETURN true;
END $$;
REVOKE ALL ON FUNCTION public.cancel_booking(uuid) FROM PUBLIC,anon; GRANT EXECUTE ON FUNCTION public.cancel_booking(uuid) TO authenticated;
INSERT INTO public.events(id,title,category,starts_at,venue,city,description,image_key) VALUES
('11111111-1111-4111-8111-111111111111','Jazz After Hours','Live music','2027-01-23 19:00:00+05:30','The Grand Hall','Colombo','An intimate evening of soulful jazz, inspired improvisation, and unforgettable live music.','jazz'),
('22222222-2222-4222-8222-222222222222','An Evening of Strings','Classical','2027-02-06 18:30:00+05:30','The Grand Hall','Colombo','Experience timeless compositions brought to life by an exceptional chamber orchestra.','orchestra'),
('33333333-3333-4333-8333-333333333333','Design Forward','Talks & ideas','2027-02-20 10:00:00+05:30','The Studio Theatre','Colombo','Fresh perspectives, bold ideas, and conversations with the people shaping tomorrow.','design');
INSERT INTO public.seats(event_id,label) SELECT e.id,r||n::text FROM public.events e CROSS JOIN unnest(ARRAY['A','B','C','D','E','F']) r CROSS JOIN generate_series(1,10) n;
INSERT INTO public.bookings(id,user_id,event_id,seat_labels) VALUES
('aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa',NULL,'11111111-1111-4111-8111-111111111111',ARRAY['A4','A5','B7','B8']),
('bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb',NULL,'11111111-1111-4111-8111-111111111111',ARRAY['C2','C3','D9','F6']),
('cccccccc-cccc-4ccc-8ccc-cccccccccccc',NULL,'22222222-2222-4222-8222-222222222222',ARRAY['A1','A2','C7']),
('dddddddd-dddd-4ddd-8ddd-dddddddddddd',NULL,'33333333-3333-4333-8333-333333333333',ARRAY['B4','B5','D6','D7']);
INSERT INTO public.seat_reservations(event_id,seat_label,booking_id) SELECT event_id,unnest(seat_labels),id FROM public.bookings;