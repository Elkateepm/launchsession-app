-- Birthday wishes may use email and WhatsApp independently (10 Dec 2026).
--
-- A family may be better reached on one channel than the other, so using
-- one must not block the other. The claim therefore becomes one row per
-- birthday per channel: staff still cannot send two birthday emails or
-- record two WhatsApp shares for the same birthday, but an email and a
-- WhatsApp may both be used. Existing rows keep their recorded channel.
--
-- Children records hold parent/carer contacts only; both channels address
-- that parent or carer. Direct-to-young-person contact fields would be a
-- separate product change.
--
-- Writes stay service-role only through api/send-form-email.js; the staff
-- read policy is unchanged.

alter table public.birthday_emails
  drop constraint if exists birthday_emails_once_per_year;

alter table public.birthday_emails
  add constraint birthday_emails_once_per_year_channel
    unique (child_id, birthday_year, channel);
