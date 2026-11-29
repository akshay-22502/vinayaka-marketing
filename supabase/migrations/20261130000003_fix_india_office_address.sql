-- India office number is 135/10, not 35/10 (Akshay, 2026-11-29).
-- Fixes the contact settings, the saved email templates and the stored
-- copies of sent campaigns (Akshay asked for campaigns to be updated too).
update site_settings
   set india_address = regexp_replace(india_address, '(^|[^0-9])35/10, Opp\. Kamal', '\1135/10, Opp. Kamal', 'g')
 where india_address ~ '(^|[^0-9])35/10, Opp\. Kamal';

update email_templates
   set html = regexp_replace(html, '(^|[^0-9])35/10, Opp\. Kamal', '\1135/10, Opp. Kamal', 'g')
 where html ~ '(^|[^0-9])35/10, Opp\. Kamal';

update email_campaigns
   set sent_html = regexp_replace(sent_html, '(^|[^0-9])35/10, Opp\. Kamal', '\1135/10, Opp. Kamal', 'g')
 where sent_html ~ '(^|[^0-9])35/10, Opp\. Kamal';
