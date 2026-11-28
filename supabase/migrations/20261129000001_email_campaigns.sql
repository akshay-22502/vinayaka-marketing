-- Email campaigns to wholesale buyers: a library of email templates, campaigns (who to email),
-- and one row per email sent. Buyers get an opt-out flag and a private token for the
-- unsubscribe link in every email. Admin-only, like the buyers tables, except the unsubscribe
-- function, which anyone holding a token may call.

-- Buyers: opting out ---------------------------------------------------------------------------

alter table public.wholesale_buyers
  add column if not exists email_opt_out boolean not null default false,
  add column if not exists unsubscribed_at timestamptz,
  add column if not exists unsubscribe_token uuid not null default gen_random_uuid();

create unique index if not exists wholesale_buyers_unsubscribe_token_key on public.wholesale_buyers (unsubscribe_token);

-- Templates -------------------------------------------------------------------------------------

create table public.email_templates (
  id uuid primary key default gen_random_uuid(),
  name text not null check (name <> '' and length(name) <= 120),
  subject text not null check (subject <> '' and length(subject) <= 200),
  html text not null check (html <> '' and length(html) <= 200000),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create trigger set_updated_at before update on public.email_templates
  for each row execute function public.set_updated_at();

-- Campaigns -------------------------------------------------------------------------------------

-- Who a campaign goes to: buyers in `country` (null for India and UAE) whose status is one of
-- `buyer_statuses`, with an email address, who have not opted out. The template, subject and HTML
-- are copied onto the campaign when it is sent, so the record shows what went out even if the
-- template is edited later. A campaign can be sent again later: it then goes only to matching
-- buyers who have not had it yet (new buyers, or failed sends).
create table public.email_campaigns (
  id uuid primary key default gen_random_uuid(),
  name text not null check (name <> '' and length(name) <= 120),
  country text check (country in ('IN', 'AE')),
  buyer_statuses text[] not null default array['not_contacted']::text[] check (
    cardinality(buyer_statuses) > 0
    and buyer_statuses <@ array['not_contacted', 'contacted', 'in_discussion', 'quoted', 'onboarded', 'not_interested']::text[]
  ),
  notes text not null default '',
  status text not null default 'draft' check (status in ('draft', 'sending', 'sent')),
  template_id uuid references public.email_templates (id) on delete set null,
  sent_subject text,
  sent_html text,
  sending_started_at timestamptz,
  last_sent_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create trigger set_updated_at before update on public.email_campaigns
  for each row execute function public.set_updated_at();

-- One row per buyer emailed by a campaign. A failed send stays as 'failed' with the reason, and is
-- tried again (the row updated) the next time the campaign is sent.
create table public.email_campaign_recipients (
  id uuid primary key default gen_random_uuid(),
  campaign_id uuid not null references public.email_campaigns (id) on delete cascade,
  buyer_id uuid references public.wholesale_buyers (id) on delete set null,
  email text not null,
  company text not null default '',
  status text not null check (status in ('sent', 'failed')),
  error text not null default '',
  provider_id text not null default '',
  sent_at timestamptz not null default now(),
  unique (campaign_id, buyer_id)
);
create index email_campaign_recipients_buyer_id_idx on public.email_campaign_recipients (buyer_id);

-- Unsubscribe -----------------------------------------------------------------------------------

-- Called from the public unsubscribe page and the one-click List-Unsubscribe header with the
-- token from the email. Marks that buyer as opted out (once) and logs a note. Returns whether the
-- token matched a buyer. Security definer because visitors have no access to the buyers table;
-- it can do nothing but this one update.
create function public.unsubscribe_buyer(token uuid)
returns boolean
language plpgsql
security definer
set search_path = ''
as $$
declare
  buyer uuid;
  already boolean;
begin
  select id, email_opt_out into buyer, already from public.wholesale_buyers where unsubscribe_token = token;
  if buyer is null then
    return false;
  end if;
  if not already then
    update public.wholesale_buyers set email_opt_out = true, unsubscribed_at = now() where id = buyer;
    insert into public.wholesale_buyer_notes (buyer_id, body) values (buyer, 'Unsubscribed from campaign emails.');
  end if;
  return true;
end;
$$;
revoke all on function public.unsubscribe_buyer(uuid) from public;
grant execute on function public.unsubscribe_buyer(uuid) to anon, authenticated, service_role;

-- Who may do what: admins only (see 20261019000002_security.sql for the model). -----------------

revoke all on public.email_templates, public.email_campaigns, public.email_campaign_recipients from anon, authenticated;
grant select, insert, update, delete on public.email_templates, public.email_campaigns, public.email_campaign_recipients to authenticated;
grant all on public.email_templates, public.email_campaigns, public.email_campaign_recipients to service_role;

alter table public.email_templates enable row level security;
alter table public.email_campaigns enable row level security;
alter table public.email_campaign_recipients enable row level security;

create policy "Admins have full access" on public.email_templates
  for all to authenticated
  using ((select public.is_admin()))
  with check ((select public.is_admin()));
create policy "Admins have full access" on public.email_campaigns
  for all to authenticated
  using ((select public.is_admin()))
  with check ((select public.is_admin()));
create policy "Admins have full access" on public.email_campaign_recipients
  for all to authenticated
  using ((select public.is_admin()))
  with check ((select public.is_admin()));

-- Starter templates -----------------------------------------------------------------------------
-- The three designs made for the first outreach. Edit or add more in Admin > Campaigns > Templates.
insert into public.email_templates (name, subject, html) values
  ('Personal letter', 'Geogrid and geosynthetics supply for {{company}}', $tpl$<!doctype html>
<html lang="en">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<meta name="x-apple-disable-message-reformatting">
<title>Geogrid and geosynthetics supply for {{company}}</title>
<style>
  @media only screen and (max-width:620px){
    .wrap{width:100% !important}
    .pad{padding-left:20px !important;padding-right:20px !important}
  }
</style>
</head>
<body style="margin:0;padding:0;background:#ffffff;">
<div style="display:none;max-height:0;overflow:hidden;mso-hide:all;">Wholesale geogrid, geomembrane, geotextile and geocells, delivered in India and the UAE.&#8199;&#847;&#8199;&#847;&#8199;&#847;&#8199;&#847;&#8199;&#847;&#8199;&#847;</div>
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" style="background:#ffffff;">
  <tr>
    <td align="left" style="padding:0;">
      <table role="presentation" class="wrap" width="600" cellpadding="0" cellspacing="0" border="0" style="width:600px;max-width:600px;">
        <tr>
          <td class="pad" style="padding:28px 32px 8px 32px;font-family:Arial,Helvetica,sans-serif;font-size:16px;line-height:1.6;color:#1e293b;">
            <p style="margin:0 0 16px 0;">Hi {{first_name}},</p>
            <p style="margin:0 0 16px 0;">I'm Akshay from TerraTechBharat. We supply geosynthetics wholesale to contractors and traders in India and the UAE, and I wanted to ask whether {{company}} is buying any of these for upcoming work:</p>
            <ul style="margin:0 0 16px 0;padding-left:22px;">
              <li style="margin:0 0 6px 0;"><strong>Geogrid</strong>: PP biaxial, polyester and HDPE uniaxial, fiberglass</li>
              <li style="margin:0 0 6px 0;"><strong>Geomembrane</strong>: HDPE and LLDPE, 0.5 to 2.0 mm</li>
              <li style="margin:0 0 6px 0;"><strong>Geotextile</strong>: woven and non-woven, 100 to 1000 g/m&sup2;</li>
              <li style="margin:0 0 6px 0;"><strong>Geocells</strong>: HDPE, 50 to 200 mm cell depth</li>
            </ul>
            <p style="margin:0 0 16px 0;">We work in full-truck and container quantities only, with datasheets and test certificates for every lot. {{country_line}}</p>
            <p style="margin:0 0 16px 0;">If you send me the grade and quantity for your next road, slope, landfill or canal job, I'll send you a quote. A short reply to this email is enough, or you can use <a href="https://www.terratechbharat.com/quote?utm_source=email&amp;utm_medium=outreach&amp;utm_campaign=intro" style="color:#253F70;text-decoration:underline;">our quote form</a>.</p>
            <p style="margin:0 0 4px 0;">Regards,</p>
            <p style="margin:0 0 20px 0;"><strong>Akshay</strong><br>TerraTechBharat</p>
          </td>
        </tr>
        <tr>
          <td class="pad" style="padding:0 32px 24px 32px;">
            <table role="presentation" cellpadding="0" cellspacing="0" border="0" style="border-top:1px solid #e2e8f0;">
              <tr>
                <td valign="top" style="padding:14px 12px 0 0;width:40px;">
                  <img src="https://www.terratechbharat.com/email/emblem.png" width="36" height="39" alt="" style="display:block;border:0;">
                </td>
                <td valign="top" style="padding:14px 0 0 0;font-family:Arial,Helvetica,sans-serif;font-size:13px;line-height:1.55;color:#475569;">
                  <strong style="color:#253F70;">TerraTechBharat</strong> &middot; Geosynthetics wholesale<br>
                  India <a href="tel:+917069330051" style="color:#475569;text-decoration:none;">+91 70693 30051</a> &middot; UAE <a href="tel:+971585526607" style="color:#475569;text-decoration:none;">+971 58 552 6607</a><br>
                  <a href="mailto:info@terratechbharat.com" style="color:#253F70;text-decoration:none;">info@terratechbharat.com</a> &middot; <a href="https://www.terratechbharat.com" style="color:#253F70;text-decoration:none;">terratechbharat.com</a>
                </td>
              </tr>
            </table>
          </td>
        </tr>
        <tr>
          <td class="pad" style="padding:0 32px 32px 32px;font-family:Arial,Helvetica,sans-serif;font-size:12px;line-height:1.5;color:#94a3b8;">
            TerraTechBharat, 35/10, Opp. Kamal Estate, Uttam Dairy Road, Sukhram Nagar Rd, Rakhial, Ahmedabad, Gujarat 380021, India.<br>
            Not the right person, or not interested? Reply "no thanks" or <a href="{{unsubscribe_url}}" style="color:#94a3b8;text-decoration:underline;">unsubscribe here</a> and we won't email you again.
          </td>
        </tr>
      </table>
    </td>
  </tr>
</table>
</body>
</html>
$tpl$),
  ('Product showcase', 'Geogrid, geomembrane, geotextile and geocells, wholesale', $tpl$<!doctype html>
<html lang="en">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<meta name="x-apple-disable-message-reformatting">
<title>Wholesale geosynthetics for India and the UAE</title>
<style>
  @media only screen and (max-width:620px){
    .wrap{width:100% !important}
    .pad{padding-left:20px !important;padding-right:20px !important}
    .col{display:block !important;width:100% !important;padding:0 0 16px 0 !important}
    .h1{font-size:26px !important;line-height:1.25 !important}
    .full{width:100% !important;height:auto !important}
  }
</style>
</head>
<body style="margin:0;padding:0;background:#f1f5f9;">
<div style="display:none;max-height:0;overflow:hidden;mso-hide:all;">One supplier for the four geosynthetics your projects use most, in India and the UAE.&#8199;&#847;&#8199;&#847;&#8199;&#847;&#8199;&#847;&#8199;&#847;</div>
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" style="background:#f1f5f9;">
<tr><td align="center" style="padding:24px 0;">
<table role="presentation" class="wrap" width="600" cellpadding="0" cellspacing="0" border="0" style="width:600px;max-width:600px;background:#ffffff;">

  <!-- Header -->
  <tr>
    <td class="pad" style="background:#253F70;padding:20px 32px;">
      <a href="https://www.terratechbharat.com?utm_source=email&amp;utm_medium=outreach&amp;utm_campaign=intro"><img src="https://www.terratechbharat.com/email/logo-white.png" width="176" height="62" alt="TerraTechBharat" style="display:block;border:0;width:176px;height:auto;color:#ffffff;font-family:Arial,sans-serif;font-size:20px;font-weight:bold;"></a>
    </td>
  </tr>

  <!-- Hero -->
  <tr>
    <td><img class="full" src="https://www.terratechbharat.com/email/hero.jpg" width="600" height="300" alt="Geogrid, geotextile and geomembrane layers in a road build-up" style="display:block;border:0;width:100%;max-width:600px;height:auto;"></td>
  </tr>
  <tr>
    <td class="pad" style="padding:28px 32px 8px 32px;font-family:Arial,Helvetica,sans-serif;color:#1e293b;">
      <p style="margin:0 0 8px 0;font-size:12px;letter-spacing:2px;text-transform:uppercase;color:#D97A3A;font-weight:bold;">Wholesale &middot; India and UAE</p>
      <h1 class="h1" style="margin:0 0 16px 0;font-size:30px;line-height:1.2;color:#253F70;font-weight:bold;">Geosynthetics for roads, slopes and containment, by the container</h1>
      <p style="margin:0 0 16px 0;font-size:16px;line-height:1.6;">Hi {{first_name}}, TerraTechBharat supplies the four geosynthetics most projects need from one source, in full-truck and container loads. {{country_line}}</p>
    </td>
  </tr>

  <!-- Product grid row 1 -->
  <tr>
    <td class="pad" style="padding:8px 32px 0 32px;">
      <table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0">
        <tr>
          <td class="col" width="50%" valign="top" style="padding:0 8px 16px 0;">
            <a href="https://www.terratechbharat.com/products/geogrid?utm_source=email&amp;utm_medium=outreach&amp;utm_campaign=intro"><img class="full" src="https://www.terratechbharat.com/email/geogrid.jpg" width="260" height="186" alt="Geogrid" style="display:block;border:0;width:100%;height:auto;"></a>
            <p style="margin:12px 0 4px 0;font-family:Arial,Helvetica,sans-serif;font-size:17px;font-weight:bold;color:#253F70;">Geogrid</p>
            <p style="margin:0;font-family:Arial,Helvetica,sans-serif;font-size:14px;line-height:1.5;color:#475569;">PP biaxial 15 to 50 kN/m, polyester biaxial up to 200 kN/m, uniaxial for walls and steep slopes.</p>
          </td>
          <td class="col" width="50%" valign="top" style="padding:0 0 16px 8px;">
            <a href="https://www.terratechbharat.com/products/geomembrane?utm_source=email&amp;utm_medium=outreach&amp;utm_campaign=intro"><img class="full" src="https://www.terratechbharat.com/email/geomembrane.jpg" width="260" height="186" alt="Geomembrane" style="display:block;border:0;width:100%;height:auto;"></a>
            <p style="margin:12px 0 4px 0;font-family:Arial,Helvetica,sans-serif;font-size:17px;font-weight:bold;color:#253F70;">Geomembrane</p>
            <p style="margin:0;font-family:Arial,Helvetica,sans-serif;font-size:14px;line-height:1.5;color:#475569;">HDPE and LLDPE liners, 0.5 to 2.0 mm, for landfills, ponds, canals and tank farms.</p>
          </td>
        </tr>
        <tr>
          <td class="col" width="50%" valign="top" style="padding:0 8px 16px 0;">
            <a href="https://www.terratechbharat.com/products/geotextile?utm_source=email&amp;utm_medium=outreach&amp;utm_campaign=intro"><img class="full" src="https://www.terratechbharat.com/email/geotextile.jpg" width="260" height="186" alt="Geotextile" style="display:block;border:0;width:100%;height:auto;"></a>
            <p style="margin:12px 0 4px 0;font-family:Arial,Helvetica,sans-serif;font-size:17px;font-weight:bold;color:#253F70;">Geotextile</p>
            <p style="margin:0;font-family:Arial,Helvetica,sans-serif;font-size:14px;line-height:1.5;color:#475569;">Woven and non-woven, 100 to 1000 g/m&sup2;, for separation, filtration and liner protection.</p>
          </td>
          <td class="col" width="50%" valign="top" style="padding:0 0 16px 8px;">
            <a href="https://www.terratechbharat.com/products/geocell?utm_source=email&amp;utm_medium=outreach&amp;utm_campaign=intro"><img class="full" src="https://www.terratechbharat.com/email/geocell.jpg" width="260" height="186" alt="Geocell" style="display:block;border:0;width:100%;height:auto;"></a>
            <p style="margin:12px 0 4px 0;font-family:Arial,Helvetica,sans-serif;font-size:17px;font-weight:bold;color:#253F70;">Geocells</p>
            <p style="margin:0;font-family:Arial,Helvetica,sans-serif;font-size:14px;line-height:1.5;color:#475569;">HDPE cells, 50 to 200 mm deep, for slope protection and load support on soft ground.</p>
          </td>
        </tr>
      </table>
    </td>
  </tr>

  <!-- Why us -->
  <tr>
    <td class="pad" style="padding:8px 32px 8px 32px;">
      <table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" style="background:#f8fafc;border-left:4px solid #D97A3A;">
        <tr><td style="padding:16px 20px;font-family:Arial,Helvetica,sans-serif;font-size:15px;line-height:1.7;color:#1e293b;">
          &#10003;&nbsp; Bulk quantities only, priced for contractors and traders<br>
          &#10003;&nbsp; Datasheets and test certificates with every lot<br>
          &#10003;&nbsp; Teams in Ahmedabad and the UAE
        </td></tr>
      </table>
    </td>
  </tr>

  <!-- CTA -->
  <tr>
    <td class="pad" align="center" style="padding:24px 32px 8px 32px;">
      <table role="presentation" cellpadding="0" cellspacing="0" border="0"><tr>
        <td align="center" bgcolor="#D97A3A" style="border-radius:6px;">
          <a href="https://www.terratechbharat.com/quote?utm_source=email&amp;utm_medium=outreach&amp;utm_campaign=intro" style="display:inline-block;padding:14px 32px;font-family:Arial,Helvetica,sans-serif;font-size:16px;font-weight:bold;color:#ffffff;text-decoration:none;border-radius:6px;">Request a quote</a>
        </td>
      </tr></table>
      <p style="margin:12px 0 0 0;font-family:Arial,Helvetica,sans-serif;font-size:14px;color:#475569;">Or just reply with the grade and quantity you need.</p>
    </td>
  </tr>

  <!-- Sign-off -->
  <tr>
    <td class="pad" style="padding:24px 32px 28px 32px;font-family:Arial,Helvetica,sans-serif;font-size:15px;line-height:1.6;color:#1e293b;">
      Regards,<br><strong>Akshay</strong>, TerraTechBharat
    </td>
  </tr>

  <!-- Footer -->
  <tr>
    <td class="pad" style="background:#1e293b;padding:24px 32px;font-family:Arial,Helvetica,sans-serif;font-size:13px;line-height:1.6;color:#cbd5e1;">
      <strong style="color:#ffffff;">TerraTechBharat</strong><br>
      India <a href="tel:+917069330051" style="color:#cbd5e1;text-decoration:none;">+91 70693 30051</a> &middot; UAE <a href="tel:+971585526607" style="color:#cbd5e1;text-decoration:none;">+971 58 552 6607</a><br>
      <a href="mailto:info@terratechbharat.com" style="color:#f0a978;text-decoration:none;">info@terratechbharat.com</a> &middot; <a href="https://www.terratechbharat.com" style="color:#f0a978;text-decoration:none;">terratechbharat.com</a><br>
      <span style="color:#94a3b8;font-size:12px;">35/10, Opp. Kamal Estate, Uttam Dairy Road, Sukhram Nagar Rd, Rakhial, Ahmedabad, Gujarat 380021, India</span>
      <p style="margin:14px 0 0 0;font-size:12px;color:#94a3b8;">You're receiving this because {{company}} is listed as a buyer of construction materials. <a href="{{unsubscribe_url}}" style="color:#94a3b8;text-decoration:underline;">Unsubscribe</a> and we won't email you again.</p>
    </td>
  </tr>

</table>
</td></tr>
</table>
</body>
</html>
$tpl$),
  ('Applications and specs', 'Geogrid and liner grades for your road and slope work', $tpl$<!doctype html>
<html lang="en">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<meta name="x-apple-disable-message-reformatting">
<title>Which geosynthetic for which job</title>
<style>
  @media only screen and (max-width:620px){
    .wrap{width:100% !important}
    .pad{padding-left:20px !important;padding-right:20px !important}
    .thumb{width:64px !important;height:64px !important}
    .h1{font-size:24px !important}
  }
</style>
</head>
<body style="margin:0;padding:0;background:#f1f5f9;">
<div style="display:none;max-height:0;overflow:hidden;mso-hide:all;">A one-page guide to the grades we stock, by application.&#8199;&#847;&#8199;&#847;&#8199;&#847;&#8199;&#847;&#8199;&#847;</div>
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" style="background:#f1f5f9;">
<tr><td align="center" style="padding:24px 0;">
<table role="presentation" class="wrap" width="600" cellpadding="0" cellspacing="0" border="0" style="width:600px;max-width:600px;background:#ffffff;border-top:5px solid #D97A3A;">

  <!-- Header -->
  <tr>
    <td class="pad" style="padding:24px 32px 0 32px;">
      <table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0"><tr>
        <td><img src="https://www.terratechbharat.com/email/logo-navy.png" width="160" height="56" alt="TerraTechBharat" style="display:block;border:0;width:160px;height:auto;color:#253F70;font-family:Arial,sans-serif;font-size:20px;font-weight:bold;"></td>
        <td align="right" style="font-family:Arial,Helvetica,sans-serif;font-size:12px;color:#64748b;">Grade guide<br>India &middot; UAE</td>
      </tr></table>
    </td>
  </tr>

  <!-- Intro -->
  <tr>
    <td class="pad" style="padding:24px 32px 8px 32px;font-family:Arial,Helvetica,sans-serif;color:#1e293b;">
      <h1 class="h1" style="margin:0 0 14px 0;font-size:26px;line-height:1.25;color:#253F70;">Which geosynthetic for which job</h1>
      <p style="margin:0 0 12px 0;font-size:16px;line-height:1.6;">Hi {{first_name}}, we're TerraTechBharat, a wholesale supplier of geogrid, geomembrane, geotextile and geocells. Here is a quick guide to the grades we supply for the work {{company}} does. {{country_line}}</p>
    </td>
  </tr>

  <!-- Application rows -->
  <tr>
    <td class="pad" style="padding:8px 32px 0 32px;">
      <table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0">
        <tr>
          <td valign="top" width="88" style="padding:14px 16px 14px 0;border-bottom:1px solid #e2e8f0;"><img class="thumb" src="https://www.terratechbharat.com/email/app-roads-and-pavements.jpg" width="72" height="72" alt="" style="display:block;border:0;border-radius:6px;"></td>
          <td valign="top" style="padding:14px 0;border-bottom:1px solid #e2e8f0;font-family:Arial,Helvetica,sans-serif;">
            <a href="https://www.terratechbharat.com/applications/roads-and-pavements?utm_source=email&amp;utm_medium=outreach&amp;utm_campaign=intro" style="font-size:16px;font-weight:bold;color:#253F70;text-decoration:none;">Roads and highways</a>
            <p style="margin:4px 0 0 0;font-size:14px;line-height:1.5;color:#475569;">PP biaxial geogrid (BX1515 to BX5050) to stabilise the base and cut aggregate thickness, plus woven geotextile for separation on soft subgrade.</p>
          </td>
        </tr>
        <tr>
          <td valign="top" width="88" style="padding:14px 16px 14px 0;border-bottom:1px solid #e2e8f0;"><img class="thumb" src="https://www.terratechbharat.com/email/app-slopes-and-retaining-walls.jpg" width="72" height="72" alt="" style="display:block;border:0;border-radius:6px;"></td>
          <td valign="top" style="padding:14px 0;border-bottom:1px solid #e2e8f0;font-family:Arial,Helvetica,sans-serif;">
            <a href="https://www.terratechbharat.com/applications/slopes-and-retaining-walls?utm_source=email&amp;utm_medium=outreach&amp;utm_campaign=intro" style="font-size:16px;font-weight:bold;color:#253F70;text-decoration:none;">Bridge approaches, RE walls and slopes</a>
            <p style="margin:4px 0 0 0;font-size:14px;line-height:1.5;color:#475569;">Uniaxial geogrid in HDPE (60 to 180 kN/m) or polyester (50 to 400 kN/m) for reinforced soil, and HDPE geocells for slope facing.</p>
          </td>
        </tr>
        <tr>
          <td valign="top" width="88" style="padding:14px 16px 14px 0;border-bottom:1px solid #e2e8f0;"><img class="thumb" src="https://www.terratechbharat.com/email/app-landfills-and-containment.jpg" width="72" height="72" alt="" style="display:block;border:0;border-radius:6px;"></td>
          <td valign="top" style="padding:14px 0;border-bottom:1px solid #e2e8f0;font-family:Arial,Helvetica,sans-serif;">
            <a href="https://www.terratechbharat.com/applications/landfills-and-containment?utm_source=email&amp;utm_medium=outreach&amp;utm_campaign=intro" style="font-size:16px;font-weight:bold;color:#253F70;text-decoration:none;">Landfills and containment</a>
            <p style="margin:4px 0 0 0;font-size:14px;line-height:1.5;color:#475569;">HDPE geomembrane, 1.0 to 2.0 mm, with heavy non-woven geotextile (400 g/m&sup2; and up) as a protection layer.</p>
          </td>
        </tr>
        <tr>
          <td valign="top" width="88" style="padding:14px 16px 14px 0;"><img class="thumb" src="https://www.terratechbharat.com/email/app-ponds-and-canals.jpg" width="72" height="72" alt="" style="display:block;border:0;border-radius:6px;"></td>
          <td valign="top" style="padding:14px 0;font-family:Arial,Helvetica,sans-serif;">
            <a href="https://www.terratechbharat.com/applications/ponds-and-canals?utm_source=email&amp;utm_medium=outreach&amp;utm_campaign=intro" style="font-size:16px;font-weight:bold;color:#253F70;text-decoration:none;">Ponds, canals and reservoirs</a>
            <p style="margin:4px 0 0 0;font-size:14px;line-height:1.5;color:#475569;">HDPE or LLDPE geomembrane, 0.5 to 1.5 mm, with non-woven underlay where the ground is rough.</p>
          </td>
        </tr>
      </table>
    </td>
  </tr>

  <!-- Spec summary -->
  <tr>
    <td class="pad" style="padding:24px 32px 0 32px;">
      <p style="margin:0 0 10px 0;font-family:Arial,Helvetica,sans-serif;font-size:12px;letter-spacing:2px;text-transform:uppercase;color:#D97A3A;font-weight:bold;">Grades at a glance</p>
      <table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" style="border:1px solid #e2e8f0;font-family:Arial,Helvetica,sans-serif;font-size:14px;color:#1e293b;">
        <tr style="background:#253F70;">
          <td style="padding:10px 12px;color:#ffffff;font-weight:bold;">Product</td>
          <td style="padding:10px 12px;color:#ffffff;font-weight:bold;">Range we supply</td>
        </tr>
        <tr><td style="padding:10px 12px;border-top:1px solid #e2e8f0;">Biaxial geogrid</td><td style="padding:10px 12px;border-top:1px solid #e2e8f0;">15 to 200 kN/m (PP, polyester)</td></tr>
        <tr style="background:#f8fafc;"><td style="padding:10px 12px;border-top:1px solid #e2e8f0;">Uniaxial geogrid</td><td style="padding:10px 12px;border-top:1px solid #e2e8f0;">50 to 400 kN/m (HDPE, polyester)</td></tr>
        <tr><td style="padding:10px 12px;border-top:1px solid #e2e8f0;">Geomembrane</td><td style="padding:10px 12px;border-top:1px solid #e2e8f0;">0.5 to 2.0 mm (HDPE, LLDPE)</td></tr>
        <tr style="background:#f8fafc;"><td style="padding:10px 12px;border-top:1px solid #e2e8f0;">Geotextile</td><td style="padding:10px 12px;border-top:1px solid #e2e8f0;">100 to 1000 g/m&sup2; (woven, non-woven)</td></tr>
        <tr><td style="padding:10px 12px;border-top:1px solid #e2e8f0;">Geocell</td><td style="padding:10px 12px;border-top:1px solid #e2e8f0;">50 to 200 mm cell depth (HDPE)</td></tr>
      </table>
      <p style="margin:8px 0 0 0;font-family:Arial,Helvetica,sans-serif;font-size:13px;color:#64748b;">Full datasheets for every grade are on <a href="https://www.terratechbharat.com/products?utm_source=email&amp;utm_medium=outreach&amp;utm_campaign=intro" style="color:#253F70;">our product pages</a>.</p>
    </td>
  </tr>

  <!-- CTA -->
  <tr>
    <td class="pad" style="padding:28px 32px 8px 32px;font-family:Arial,Helvetica,sans-serif;font-size:15px;line-height:1.6;color:#1e293b;">
      Send us the grade, quantity and site location, and we'll quote for full-truck or container delivery.
    </td>
  </tr>
  <tr>
    <td class="pad" style="padding:8px 32px 8px 32px;">
      <table role="presentation" cellpadding="0" cellspacing="0" border="0"><tr>
        <td bgcolor="#253F70" style="border-radius:6px;">
          <a href="https://www.terratechbharat.com/quote?utm_source=email&amp;utm_medium=outreach&amp;utm_campaign=intro" style="display:inline-block;padding:14px 28px;font-family:Arial,Helvetica,sans-serif;font-size:16px;font-weight:bold;color:#ffffff;text-decoration:none;border-radius:6px;">Request a quote &rarr;</a>
        </td>
      </tr></table>
    </td>
  </tr>
  <tr>
    <td class="pad" style="padding:20px 32px 28px 32px;font-family:Arial,Helvetica,sans-serif;font-size:15px;line-height:1.6;color:#1e293b;">
      Regards,<br><strong>Akshay</strong>, TerraTechBharat
    </td>
  </tr>

  <!-- Footer -->
  <tr>
    <td class="pad" style="border-top:1px solid #e2e8f0;padding:20px 32px 28px 32px;font-family:Arial,Helvetica,sans-serif;font-size:13px;line-height:1.6;color:#475569;">
      India <a href="tel:+917069330051" style="color:#475569;text-decoration:none;">+91 70693 30051</a> &middot; UAE <a href="tel:+971585526607" style="color:#475569;text-decoration:none;">+971 58 552 6607</a> &middot; <a href="mailto:info@terratechbharat.com" style="color:#253F70;text-decoration:none;">info@terratechbharat.com</a><br>
      <span style="font-size:12px;color:#94a3b8;">TerraTechBharat, 35/10, Opp. Kamal Estate, Uttam Dairy Road, Sukhram Nagar Rd, Rakhial, Ahmedabad, Gujarat 380021, India.<br>Don't want these emails? <a href="{{unsubscribe_url}}" style="color:#94a3b8;text-decoration:underline;">Unsubscribe</a>.</span>
    </td>
  </tr>

</table>
</td></tr>
</table>
</body>
</html>
$tpl$);
