-- Run with psql against a disposable database after both manual Seatly migrations.
-- This exercises database permissions and metadata. Use the Storage API to test actual files.
BEGIN;

CREATE FUNCTION pg_temp.assert_true(condition boolean, message text) RETURNS void
LANGUAGE plpgsql AS $$
BEGIN
  IF condition IS DISTINCT FROM true THEN RAISE EXCEPTION '%', message; END IF;
END;
$$;

DO $$
DECLARE
  organizer_a uuid := gen_random_uuid();
  organizer_b uuid := gen_random_uuid();
  attendee uuid := gen_random_uuid();
  event_a uuid;
  event_plain uuid;
  photo text := organizer_a::text || '/' || gen_random_uuid()::text || '.png';
  other_photo text := organizer_b::text || '/' || gen_random_uuid()::text || '.webp';
  starts timestamp := date_trunc('minute', clock_timestamp() AT TIME ZONE 'Asia/Colombo') + interval '1 year';
  booking jsonb;
  affected integer;
BEGIN
  PERFORM pg_temp.assert_true((
    SELECT public AND file_size_limit = 5242880
      AND allowed_mime_types = ARRAY['image/jpeg','image/png','image/webp']
    FROM storage.buckets WHERE id = 'seatly-event-covers'
  ), 'Cover bucket should be public and limit uploads to accepted images up to 5 MB');

  INSERT INTO auth.users(id) VALUES (organizer_a), (organizer_b), (attendee);
  INSERT INTO public.seatly_account_roles VALUES (organizer_a, 'organizer'), (organizer_b, 'organizer');

  SET LOCAL ROLE authenticated;
  PERFORM set_config('request.jwt.claim.sub', attendee::text, true);
  BEGIN
    INSERT INTO storage.objects(bucket_id, name)
    VALUES ('seatly-event-covers', attendee::text || '/' || gen_random_uuid()::text || '.png');
    RAISE EXCEPTION 'Attendee uploaded a cover';
  EXCEPTION WHEN insufficient_privilege THEN NULL;
  END;

  PERFORM set_config('request.jwt.claim.sub', organizer_a::text, true);
  INSERT INTO storage.objects(bucket_id, name) VALUES ('seatly-event-covers', photo);
  BEGIN
    INSERT INTO storage.objects(bucket_id, name) VALUES ('seatly-event-covers', other_photo);
    RAISE EXCEPTION 'Organizer A uploaded into Organizer B''s folder';
  EXCEPTION WHEN insufficient_privilege THEN NULL;
  END;
  event_a := public.seatly_publish_event('With photo', 'Description', 'Music', 'Venue', 'Colombo', starts, 2, 3, photo);
  event_plain := public.seatly_publish_event('Without photo', 'Description', 'Music', 'Venue', 'Colombo', starts, 2, 3, NULL);
  PERFORM pg_temp.assert_true((SELECT cover_path = photo FROM public.events WHERE id = event_a),
    'Published event should keep its cover path');
  PERFORM pg_temp.assert_true((SELECT cover_path IS NULL FROM public.events WHERE id = event_plain),
    'Publishing without a photo should leave the fallback active');
  DELETE FROM storage.objects WHERE bucket_id = 'seatly-event-covers' AND name = photo;
  GET DIAGNOSTICS affected = ROW_COUNT;
  PERFORM pg_temp.assert_true(affected = 0, 'Cleanup should not delete a photo attached to an event');
  PERFORM pg_temp.assert_true(public.seatly_update_event(event_a, 0, 'Updated title', 'Updated description',
    'Music', 'Venue', 'Colombo', NULL, 2, 2, photo, false) = event_a, 'Organizer A should update the same event');
  PERFORM pg_temp.assert_true((SELECT count(*) = 4 FROM public.seat_availability(event_a)),
    'Unbooked event should accept a new layout');

  PERFORM set_config('request.jwt.claim.sub', organizer_b::text, true);
  INSERT INTO storage.objects(bucket_id, name) VALUES ('seatly-event-covers', other_photo);
  PERFORM pg_temp.assert_true(NOT EXISTS (SELECT FROM public.seatly_event_for_edit(event_a)),
    'Organizer B should not be able to load Organizer A''s edit form');
  BEGIN
    PERFORM public.seatly_update_event(event_a, 1, 'Wrong owner', 'Description', 'Music', 'Venue',
      'Colombo', NULL, 2, 2, NULL, false);
    RAISE EXCEPTION 'Organizer B edited Organizer A''s event';
  EXCEPTION WHEN insufficient_privilege THEN NULL;
  END;

  PERFORM set_config('request.jwt.claim.sub', attendee::text, true);
  booking := public.confirm_booking(event_a, ARRAY['B2']);
  PERFORM pg_temp.assert_true((booking->>'ok')::boolean, 'Attendee should be able to book the updated event');
  PERFORM set_config('request.jwt.claim.sub', organizer_a::text, true);
  BEGIN
    PERFORM public.seatly_update_event(event_a, 1, 'Updated title', 'Description', 'Music', 'Venue',
      'Colombo', NULL, 1, 1, photo, false);
    RAISE EXCEPTION 'Booked event allowed a layout change';
  EXCEPTION WHEN raise_exception THEN
    IF SQLERRM <> 'The seat layout is locked because this event has booking history' THEN RAISE; END IF;
  END;
  BEGIN
    PERFORM public.seatly_update_event(event_a, 1, 'Updated title', 'Description', 'Music', 'New venue',
      'Colombo', NULL, 2, 2, photo, false);
    RAISE EXCEPTION 'Venue was changed without confirmation';
  EXCEPTION WHEN SQLSTATE 'ST001' THEN NULL;
  END;
  BEGIN
    PERFORM public.seatly_update_event(event_a, 1, 'Updated title', 'Description', 'Music', 'New venue',
      'Colombo', starts + interval '1 hour', 2, 2, other_photo, true);
    RAISE EXCEPTION 'Organizer A attached Organizer B''s photo';
  EXCEPTION WHEN insufficient_privilege THEN NULL;
  END;
  PERFORM pg_temp.assert_true((SELECT cover_path = photo AND venue = 'Venue' AND edit_version = 1
    FROM public.events WHERE id = event_a), 'Failed save should keep the existing photo and details');
  PERFORM public.seatly_update_event(event_a, 1, 'New title', 'Description', 'Music', 'New venue',
    'Colombo', starts + interval '1 hour', 2, 2, NULL, true);
  PERFORM pg_temp.assert_true((SELECT cover_path IS NULL AND venue = 'New venue' AND title = 'New title'
    FROM public.events WHERE id = event_a), 'Confirmed edit should apply and remove the cover');
  DELETE FROM storage.objects WHERE bucket_id = 'seatly-event-covers' AND name = photo;
  GET DIAGNOSTICS affected = ROW_COUNT;
  PERFORM pg_temp.assert_true(affected = 1, 'Organizer should be able to clean up their detached photo');
  DELETE FROM storage.objects WHERE bucket_id = 'seatly-event-covers' AND name = other_photo;
  GET DIAGNOSTICS affected = ROW_COUNT;
  PERFORM pg_temp.assert_true(affected = 0, 'Organizer should not be able to delete another organizer''s photo');

  PERFORM set_config('request.jwt.claim.sub', attendee::text, true);
  PERFORM pg_temp.assert_true((
    SELECT reference = booking->>'reference' AND seat_labels = ARRAY['B2'] AND status = 'confirmed'
    FROM public.bookings WHERE id = (booking->>'id')::uuid
  ), 'An edit must preserve the booking and reference');
  PERFORM pg_temp.assert_true((SELECT booked FROM public.seat_availability(event_a) WHERE label = 'B2'),
    'An edit must preserve the reservation');
  PERFORM public.cancel_booking((booking->>'id')::uuid);
  PERFORM set_config('request.jwt.claim.sub', organizer_a::text, true);
  PERFORM pg_temp.assert_true((SELECT layout_locked AND NOT has_confirmed_bookings
    FROM public.seatly_event_for_edit(event_a)), 'Layout should remain locked after cancellation');
END;
$$;

ROLLBACK;
