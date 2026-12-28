-- Create-only: one function that saves a feedback message, unless too many came in.
-- No existing table, view, function, access rule or row is changed.

-- Limits for any 24 hours: 5 messages from one visitor, and 100 from everyone together.
create function send_feedback(p_category text, p_message text, p_page_context text, p_fingerprint text) returns text
language plpgsql security definer set search_path = '' as $$
begin
  if p_category is null or p_category not in ('bug', 'suggestion', 'content', 'other')
    or p_message is null or length(p_message) not between 10 and 1000
    or length(p_page_context) > 100
    or p_fingerprint is null or length(p_fingerprint) not between 1 and 64 then
    raise exception 'invalid feedback' using errcode = '22023';
  end if;

  -- One at a time, so messages sent together are all counted
  perform pg_advisory_xact_lock(hashtext('send_feedback'));

  if (select count(*) from public.feedback
      where fingerprint = p_fingerprint and created_at > now() - interval '24 hours') >= 5
    or (select count(*) from public.feedback where created_at > now() - interval '24 hours') >= 100 then
    return 'limit';
  end if;

  insert into public.feedback (category, message, page_context, fingerprint)
  values (p_category, p_message, p_page_context, p_fingerprint);
  return 'saved';
end
$$;

revoke all on function send_feedback(text, text, text, text) from public, anon, authenticated, service_role;
grant execute on function send_feedback(text, text, text, text) to anon, authenticated;
