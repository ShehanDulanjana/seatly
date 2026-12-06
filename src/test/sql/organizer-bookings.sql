-- Run with psql against a disposable database after the base schema and organizer migration.
-- This transaction rolls back all fixtures, role assignments, and bookings.
BEGIN;
CREATE FUNCTION pg_temp.assert_true(condition boolean, message text) RETURNS void
LANGUAGE plpgsql AS $$
BEGIN
  IF condition IS DISTINCT FROM true THEN RAISE EXCEPTION '%', message; END IF;
END;
$$;

CREATE FUNCTION pg_temp.reject_test_seat() RETURNS trigger
LANGUAGE plpgsql AS $$
BEGIN
  IF NEW.label = 'B3' AND EXISTS (
    SELECT 1 FROM public.events WHERE id = NEW.event_id AND title = 'SQL test failed publication'
  ) THEN
    RAISE EXCEPTION USING ERRCODE = 'check_violation', MESSAGE = 'Injected seat insert failure';
  END IF;
  RETURN NEW;
END;
$$;
CREATE TRIGGER reject_test_seat BEFORE INSERT ON public.seats
FOR EACH ROW EXECUTE FUNCTION pg_temp.reject_test_seat();

DO $$
DECLARE
  attendee uuid := gen_random_uuid();
  organizer_a uuid := gen_random_uuid();
  organizer_b uuid := gen_random_uuid();
  admin uuid := gen_random_uuid();
  event_a uuid;
  event_b uuid;
  booked_a uuid;
  reference_a text;
  result jsonb;
  event_time timestamp := date_trunc('minute', clock_timestamp() AT TIME ZONE 'Asia/Colombo') + interval '1 year';
BEGIN
  INSERT INTO auth.users (id) VALUES (attendee), (organizer_a), (organizer_b), (admin);
  INSERT INTO public.seatly_account_roles (user_id, role)
  VALUES (organizer_a, 'organizer'), (organizer_b, 'organizer'), (admin, 'admin');

  SET LOCAL ROLE authenticated;
  PERFORM set_config('request.jwt.claim.sub', attendee::text, true);
  PERFORM pg_temp.assert_true(public.seatly_my_role() = 'attendee', 'Default role should be attendee');
  PERFORM pg_temp.assert_true((SELECT count(*) = 0 FROM public.seatly_managed_events()), 'Attendee should see no managed events');
  BEGIN
    INSERT INTO public.seatly_account_roles (user_id, role) VALUES (attendee, 'organizer');
    RAISE EXCEPTION 'Attendee could grant themselves organizer';
  EXCEPTION WHEN insufficient_privilege THEN NULL;
  END;
  BEGIN
    PERFORM public.seatly_publish_event('Attendee event', 'Test', 'Test', 'Hall', 'Colombo', event_time, 2, 3);
    RAISE EXCEPTION 'Attendee could publish';
  EXCEPTION WHEN insufficient_privilege THEN NULL;
  END;

  PERFORM set_config('request.jwt.claim.sub', organizer_a::text, true);
  BEGIN
    PERFORM public.seatly_publish_event('SQL test failed publication', 'Test', 'Test', 'Hall', 'Colombo', event_time, 2, 3);
    RAISE EXCEPTION 'Injected failure did not occur';
  EXCEPTION WHEN check_violation THEN NULL;
  END;
  PERFORM pg_temp.assert_true(
    NOT EXISTS (SELECT 1 FROM public.events WHERE title = 'SQL test failed publication'),
    'Failed seat insertion must roll back publication'
  );
  event_a := public.seatly_publish_event('SQL test Event A', 'Test', 'Test', 'Hall', 'Colombo', event_time, 2, 3);
  PERFORM pg_temp.assert_true(
    (SELECT starts_at AT TIME ZONE 'Asia/Colombo' = event_time FROM public.events WHERE id = event_a),
    'Event start must be interpreted in Asia/Colombo'
  );
  PERFORM pg_temp.assert_true(
    (SELECT total = 6 AND booked = 0 AND available = 6 FROM public.seatly_managed_events() WHERE id = event_a),
    'Organizer A should see six available seats'
  );

  SET LOCAL ROLE anon;
  PERFORM pg_temp.assert_true(EXISTS (SELECT FROM public.events WHERE id = event_a), 'Published event should be visible to anon');
  PERFORM pg_temp.assert_true(
    (SELECT array_agg(label ORDER BY label) = ARRAY['A1', 'A2', 'A3', 'B1', 'B2', 'B3']
      FROM public.seat_availability(event_a)),
    'Availability should return exactly six expected labels'
  );

  SET LOCAL ROLE authenticated;
  PERFORM set_config('request.jwt.claim.sub', organizer_b::text, true);
  event_b := public.seatly_publish_event('SQL test Event B', 'Test', 'Test', 'Hall', 'Colombo', event_time, 1, 2);
  PERFORM pg_temp.assert_true((SELECT array_agg(id) = ARRAY[event_b] FROM public.seatly_managed_events()),
    'Organizer B must only see their own event');
  BEGIN
    PERFORM public.seatly_reset_event_bookings(event_a);
    RAISE EXCEPTION 'Organizer B could reset Organizer A''s event';
  EXCEPTION WHEN insufficient_privilege THEN NULL;
  END;

  PERFORM set_config('request.jwt.claim.sub', attendee::text, true);
  result := public.confirm_booking(event_a, ARRAY['A1']);
  PERFORM pg_temp.assert_true((result->>'ok')::boolean, 'Attendee should be able to book Event A');
  booked_a := (result->>'id')::uuid;
  reference_a := result->>'reference';
  result := public.confirm_booking(event_b, ARRAY['A1']);
  PERFORM pg_temp.assert_true((result->>'ok')::boolean, 'Attendee should be able to book Event B');

  PERFORM set_config('request.jwt.claim.sub', organizer_b::text, true);
  PERFORM pg_temp.assert_true(NOT EXISTS (SELECT FROM public.bookings WHERE id = booked_a), 'Other users must not see booking details');
  BEGIN
    PERFORM public.seatly_change_booking_seats(booked_a, ARRAY['A2']);
    RAISE EXCEPTION 'Other users could change the booking';
  EXCEPTION WHEN insufficient_privilege THEN NULL;
  END;
  result := public.confirm_booking(event_a, ARRAY['B3']);
  PERFORM pg_temp.assert_true((result->>'ok')::boolean, 'Competing user should be able to book B3');

  PERFORM set_config('request.jwt.claim.sub', attendee::text, true);
  result := public.seatly_change_booking_seats(booked_a, ARRAY['A2', 'B3']);
  PERFORM pg_temp.assert_true(result = '{"ok":false,"conflicts":["B3"]}'::jsonb, 'Should report the taken seat');
  PERFORM pg_temp.assert_true(
    (SELECT reference = reference_a AND seat_labels = ARRAY['A1'] AND status = 'confirmed'
      FROM public.bookings WHERE id = booked_a)
    AND (SELECT booked FROM public.seat_availability(event_a) WHERE label = 'A1')
    AND NOT (SELECT booked FROM public.seat_availability(event_a) WHERE label = 'A2'),
    'Conflict must preserve the original booking and reservation without holding new seats'
  );
  result := public.seatly_change_booking_seats(booked_a, ARRAY['A1', 'A2']);
  PERFORM pg_temp.assert_true((result->>'ok')::boolean AND result->>'reference' = reference_a, 'Successful change should keep the reference and retained seats');
  result := public.seatly_change_booking_seats(booked_a, ARRAY['B2']);
  PERFORM pg_temp.assert_true((result->>'ok')::boolean AND NOT EXISTS (
    SELECT FROM public.seat_availability(event_a) WHERE label IN ('A1', 'A2') AND booked
  ), 'Successful change should release dropped seats');
  BEGIN
    PERFORM public.seatly_change_booking_seats(booked_a, ARRAY['A1', 'A2', 'A3', 'B1', 'B2']);
    RAISE EXCEPTION 'Seat change exceeded the four-seat limit';
  EXCEPTION WHEN raise_exception THEN
    IF SQLERRM <> 'Choose between one and four unique seats' THEN RAISE; END IF;
  END;

  PERFORM set_config('request.jwt.claim.sub', organizer_a::text, true);
  PERFORM pg_temp.assert_true(
    (SELECT total = 6 AND booked = 2 AND available = 4 FROM public.seatly_managed_events() WHERE id = event_a),
    'Dashboard should reflect seat changes and bookings'
  );
  PERFORM pg_temp.assert_true(public.seatly_reset_event_bookings(event_a) = 2, 'Owner should reset both Event A bookings');
  PERFORM pg_temp.assert_true(NOT EXISTS (SELECT FROM public.seat_availability(event_a) WHERE booked), 'Reset must release all Event A seats');

  PERFORM set_config('request.jwt.claim.sub', attendee::text, true);
  PERFORM pg_temp.assert_true((SELECT status = 'cancelled' AND reference = reference_a AND seat_labels = ARRAY['B2']
    FROM public.bookings WHERE id = booked_a), 'Reset must preserve booking history');
  PERFORM pg_temp.assert_true(EXISTS (SELECT FROM public.bookings WHERE event_id = event_b AND status = 'confirmed')
    AND (SELECT booked FROM public.seat_availability(event_b) WHERE label = 'A1'), 'Reset must leave Event B untouched');

  PERFORM set_config('request.jwt.claim.sub', admin::text, true);
  PERFORM pg_temp.assert_true(public.seatly_reset_event_bookings(event_b) = 1, 'Admin should be able to reset another owner''s event');
END;
$$;
ROLLBACK;
