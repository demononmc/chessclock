create table public.results (
  id uuid primary key,
  user_id uuid not null default auth.uid() references auth.users on delete cascade,
  name text not null check (char_length(name) between 1 and 40),
  outcome text not null check (outcome in ('w','d','l')),
  tc text not null check (char_length(tc) <= 10),
  played_at timestamptz not null default now()
);
alter table public.results enable row level security;
create policy "anyone can read" on public.results for select using (true);
create policy "add your own" on public.results for insert to authenticated
  with check (auth.uid() = user_id);

create view public.leaderboard with (security_invoker = on) as
select user_id,
  (array_agg(name order by played_at desc))[1] as name,
  count(*) filter (where outcome = 'w') as w,
  count(*) filter (where outcome = 'd') as d,
  count(*) filter (where outcome = 'l') as l,
  count(*) filter (where outcome = 'w') + count(*) filter (where outcome = 'd') / 2.0 as points
from public.results group by user_id;

grant select on public.results, public.leaderboard to anon, authenticated;
grant insert on public.results to authenticated;
