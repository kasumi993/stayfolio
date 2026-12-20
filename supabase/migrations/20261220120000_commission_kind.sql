-- A fourth kind of property, "À la commission": the owner runs the place and
-- I take a percentage on the bookings I take part in (brought, managed or
-- both). The app only tracks what I earn and what the owner owes me.
alter table public.properties drop constraint if exists properties_kind_check;
alter table public.properties add constraint properties_kind_check
  check (kind in ('owned', 'partnership', 'managed', 'commission'));

-- My rates on such a property: for bringing a guest, for managing the stay.
-- Bringing and managing the same stay earns both.
alter table public.properties
  add column rate_brought numeric not null default 0.10 check (rate_brought between 0 and 1),
  add column rate_managed numeric not null default 0.05 check (rate_managed between 0 and 1);

-- What I did for a booking. null = the property's usual commission (a rule).
alter table public.bookings
  add column role text check (role in ('brought', 'managed', 'both'));

-- Such a property is my own business: no member link ever opens it.
create or replace function public.member_by_token(p_token text)
returns public.members
language sql
stable
security definer
set search_path = ''
as $$
  select m.* from public.members m
  join public.properties p on p.id = m.property_id and p.owner_id = m.owner_id
  where p_token is not null and length(p_token) >= 40 and m.token = p_token and p.kind <> 'commission';
$$;
revoke all on function public.member_by_token(text) from public, anon, authenticated;
