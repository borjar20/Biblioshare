-- La carta es privada. Solo se puede escribir a quien ya sigue al remitente.
create table public.home_letters (
  id uuid primary key default gen_random_uuid(),
  sender_id uuid not null default auth.uid() references public.profiles(user_id) on delete cascade,
  recipient_id uuid not null references public.profiles(user_id) on delete cascade,
  item_type public.item_type not null,
  item_id uuid not null,
  body text not null check (char_length(btrim(body)) between 1 and 500),
  created_at timestamptz not null default now(),
  opened boolean not null default false,
  thanked boolean not null default false,
  check (sender_id <> recipient_id),
  unique(sender_id,recipient_id,item_type,item_id)
);
create index home_letters_inbox on public.home_letters(recipient_id,created_at desc);
create index home_letters_sent on public.home_letters(sender_id,created_at desc);
alter table public.home_letters enable row level security;
revoke all on public.home_letters from public,anon,authenticated;
grant select,insert(recipient_id,item_type,item_id,body),update(opened,thanked),delete on public.home_letters to authenticated;
create policy letters_read on public.home_letters for select to authenticated using (
  (sender_id=(select auth.uid()) and not public.users_are_blocked(recipient_id)) or
  (recipient_id=(select auth.uid()) and not public.users_are_blocked(sender_id))
);
create policy letters_send on public.home_letters for insert to authenticated with check (
  sender_id=(select auth.uid()) and not public.users_are_blocked(recipient_id)
  and exists(select from public.follows where follower_id=recipient_id and followee_id=(select auth.uid()) and status='accepted')
  and case item_type
    when 'book' then exists(select from public.books where id=item_id)
    when 'movie' then exists(select from public.movies where id=item_id)
    when 'series' then exists(select from public.series where id=item_id)
    else false end
);
create policy letters_receive on public.home_letters for update to authenticated
  using(recipient_id=(select auth.uid()) and not public.users_are_blocked(sender_id))
  with check(recipient_id=(select auth.uid()) and not public.users_are_blocked(sender_id));
create policy letters_remove on public.home_letters for delete to authenticated
  using (recipient_id=(select auth.uid()) or sender_id=(select auth.uid()));

-- Cada respuesta y voto tiene su propio registro. Solo lo ve el círculo de seguidores aceptados.
create table public.home_choices (
  user_id uuid not null default auth.uid() references public.profiles(user_id) on delete cascade,
  day date not null default (now() at time zone 'Europe/Madrid')::date,
  kind text not null check(kind in ('answer','duel')),
  item_id uuid not null,
  item_type public.item_type not null,
  body text not null default '' check(char_length(body)<=240 and (kind='answer' or body='')),
  primary key(user_id,day,kind)
);
create index home_choices_day on public.home_choices(day,kind);
alter table public.home_choices enable row level security;
revoke all on public.home_choices from public,anon,authenticated;
grant select,insert(day,kind,item_type,item_id,body),update(day,kind,item_type,item_id,body),delete on public.home_choices to authenticated;
create policy choices_read on public.home_choices for select to authenticated using (
  user_id=(select auth.uid()) or
  (not public.users_are_blocked(user_id) and exists(select from public.follows where follower_id=(select auth.uid()) and followee_id=user_id and status='accepted'))
);
create policy choices_mine on public.home_choices for all to authenticated
  using(user_id=(select auth.uid()) and day=(now() at time zone 'Europe/Madrid')::date)
  with check(user_id=(select auth.uid()) and day=(now() at time zone 'Europe/Madrid')::date
    and case item_type
      when 'book' then exists(select from public.books where id=item_id)
      when 'movie' then exists(select from public.movies where id=item_id)
      when 'series' then exists(select from public.series where id=item_id)
      else false end);
