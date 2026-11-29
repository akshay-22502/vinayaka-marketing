-- India office number is 135/10, not 35/10 (Akshay, 2026-11-29).
-- Fixes the contact settings and the saved email templates. Sent campaign
-- copies (email_campaigns.sent_html) are a record of what went out and are left as is.
update site_settings
   set india_address = regexp_replace(india_address, '(^|[^0-9])35/10, Opp\. Kamal', '\1135/10, Opp. Kamal', 'g')
 where india_address ~ '(^|[^0-9])35/10, Opp\. Kamal';

update email_templates
   set html = regexp_replace(html, '(^|[^0-9])35/10, Opp\. Kamal', '\1135/10, Opp. Kamal', 'g')
 where html ~ '(^|[^0-9])35/10, Opp\. Kamal';
