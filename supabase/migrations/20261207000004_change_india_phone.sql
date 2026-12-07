-- India phone and WhatsApp number is now +91 76230 01986; the old number
-- +91 70693 30051 is removed everywhere (Akshay, 2026-12-07).
-- Fixes the contact settings, the saved email templates and the stored
-- copies of sent campaigns (Akshay asked for campaigns to be updated too).
-- Covers the written forms 7069330051, 70693 30051 and 70693-30051
-- (so also +917069330051, wa.me/917069330051 and tel: links).
create or replace function pg_temp.new_india_phone(s text) returns text
language sql immutable as $$
  select regexp_replace(
           regexp_replace(s, '70693[ -]30051', '76230 01986', 'g'),
           '7069330051', '7623001986', 'g')
$$;

update site_settings
   set india_phone    = pg_temp.new_india_phone(india_phone),
       india_whatsapp = pg_temp.new_india_phone(india_whatsapp)
 where india_phone ~ '70693[ -]?30051' or india_whatsapp ~ '70693[ -]?30051';

update email_templates
   set html = pg_temp.new_india_phone(html)
 where html ~ '70693[ -]?30051';

update email_campaigns
   set sent_html = pg_temp.new_india_phone(sent_html)
 where sent_html ~ '70693[ -]?30051';
