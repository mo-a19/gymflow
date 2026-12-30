-- These two only run as triggers. Nobody needs to call them, so the API should not offer them.
revoke execute on function public.enforce_booking_rules(), public.enforce_checkin_rules() from public, anon, authenticated;
