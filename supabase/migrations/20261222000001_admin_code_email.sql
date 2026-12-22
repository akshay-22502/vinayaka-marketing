-- Where a team member's emailed codes go (sign-in code and the list/export data codes).
-- Blank (the default) keeps the old behaviour: the code goes to admin_security.login_code_email,
-- the super admin's address, who passes it on. Set by a super admin in Admin > Team > person; the
-- existing "Super admins change team members" policy already covers the column.
alter table public.admins
  add column if not exists code_email text not null default ''
    constraint admins_code_email_valid check (
      code_email = '' or (length(code_email) <= 200 and code_email ~ '^[^@\s]+@[^@\s]+\.[^@\s]+$')
    );
