-- Desplegar junto con la revisión de cuentas. Conserva obras, publicaciones y relaciones.
alter table public.profiles alter column is_public set default false;
alter table public.post_preferences alter column autopost_finished set default false,
  alter column autopost_watched set default false;

create table private.account_privacy (
  user_id uuid primary key references auth.users(id) on delete cascade,
  terms_version text,
  accepted_at timestamptz,
  erasure_requested_at timestamptz,
  check ((accepted_at is null) = (terms_version is null))
);
alter table private.account_privacy enable row level security;
revoke all on private.account_privacy from public, anon, authenticated;

-- Beta privada. El código solo se muestra al emitirlo y no queda en Auth.

create table private.beta_invitations (
  email_hash bytea primary key,
  code_hash bytea not null unique,
  expires_at timestamptz not null
);
alter table private.beta_invitations enable row level security;
revoke all on private.beta_invitations from public,anon,authenticated;

create function public.manage_beta_invitation(p_email text,p_revoke boolean) returns text
language plpgsql security definer set search_path='' as $$
declare
  address text := lower(btrim(p_email));
  fingerprint bytea := sha256(convert_to(address,'UTF8'));
  code text := gen_random_uuid()::text;
begin
  if auth.role() is distinct from 'service_role' and not exists (select 1 from public.profiles p join private.account_privacy a using(user_id)
    where p.user_id=auth.uid() and p.role='admin' and a.erasure_requested_at is null)
    then raise exception 'Acceso denegado' using errcode='42501'; end if;
  if address is null or length(address)>254 or address !~ '^[^@[:space:]]+@[^@[:space:]]+[.][^@[:space:]]+$'
    then raise exception 'Correo no válido'; end if;
  delete from private.beta_invitations where expires_at<=now();
  if p_revoke then
    delete from private.beta_invitations where email_hash=fingerprint;
    return case when found then 'revoked' else 'absent' end;
  end if;
  if exists(select 1 from auth.users where lower(email)=address) then return 'existing'; end if;
  insert into private.beta_invitations(email_hash,code_hash,expires_at)
    values (fingerprint,sha256(convert_to(code,'UTF8')),now()+interval '7 days')
    on conflict(email_hash) do update set code_hash=excluded.code_hash,expires_at=excluded.expires_at;
  return code;
end $$;

create function public.valid_beta_invitation(p_email text,p_code text) returns boolean
language sql stable security definer set search_path='' as $$
  select exists(select 1 from private.beta_invitations
    where email_hash=sha256(convert_to(lower(btrim(p_email)),'UTF8'))
    and code_hash=sha256(convert_to(p_code,'UTF8')) and expires_at>now())
$$;

-- El borrado y el alta comparten la transacción. Dos altas no pueden usar el mismo código.
create function private.require_beta_invitation() returns trigger language plpgsql
security definer set search_path='' as $$
begin
  if new.raw_user_meta_data->>'terms_version' is distinct from '2026-12-15'
     or new.raw_user_meta_data->'adult' is distinct from 'true'::jsonb then
    raise exception 'Acepta las condiciones de la beta';
  end if;
  delete from private.beta_invitations
    where email_hash=sha256(convert_to(lower(btrim(new.email)),'UTF8'))
      and code_hash=sha256(convert_to(new.raw_user_meta_data->>'invitation','UTF8'))
      and expires_at>now();
  if not found then raise exception 'Invitación no válida'; end if;
  new.raw_user_meta_data := new.raw_user_meta_data - 'invitation' - 'terms_version' - 'adult';
  return new;
end $$;

create function private.capture_declaration() returns trigger language plpgsql
security definer set search_path='' as $$
begin
  insert into private.account_privacy(user_id,terms_version,accepted_at)
    values(new.id,'2026-12-15',now());
  return new;
end $$;
create trigger require_beta_invitation before insert on auth.users
  for each row execute function private.require_beta_invitation();
create trigger capture_declaration after insert on auth.users
  for each row execute function private.capture_declaration();
-- Con el trigger ya puesto ninguna alta queda sin registro. Aquí entran las cuentas previas.
insert into private.account_privacy(user_id) select id from auth.users on conflict do nothing;

revoke all on function private.require_beta_invitation(),public.manage_beta_invitation(text,boolean),
  public.valid_beta_invitation(text,text) from public,anon,authenticated;
grant execute on function public.manage_beta_invitation(text,boolean) to authenticated,service_role;


create function public.my_privacy_status() returns text language sql stable
security definer set search_path = '' as $$
  select case when erasure_requested_at is not null then 'erasure' else 'active' end
    from private.account_privacy where user_id=auth.uid()
$$;

-- Antes de reabrir la visibilidad se exige una decisión en Ajustes.
update public.profiles set is_public=false where is_public;
update public.post_preferences set autopost_finished=false, autopost_watched=false,
  autopost_started=false, autopost_dropped=false
  where autopost_finished or autopost_watched or autopost_started or autopost_dropped;

create function public.request_my_erasure() returns void language plpgsql
security definer set search_path = '' as $$
begin
  if auth.uid() is null then raise exception 'Sesión necesaria'; end if;
  insert into private.account_privacy(user_id,erasure_requested_at) values(auth.uid(),now())
    on conflict(user_id) do update set erasure_requested_at=coalesce(account_privacy.erasure_requested_at,now());
  update public.profiles set is_public=false where user_id=auth.uid();
  update public.post_preferences set autopost_finished=false,autopost_watched=false,
    autopost_started=false,autopost_dropped=false where user_id=auth.uid();
  update public.push_devices set enabled=false where user_id=auth.uid();
  delete from public.push_subscriptions where user_id=auth.uid();
end $$;

create function private.guard_visibility() returns trigger language plpgsql
security definer set search_path = '' as $$
declare active boolean;
begin
  select erasure_requested_at is null into active from private.account_privacy
    where user_id=new.user_id for share;
  if active is not true then
    if tg_table_name='push_devices' then
      if new.enabled then raise exception 'Avisos desactivados'; end if;
    elsif tg_table_name='profiles' then
      if new.is_public or tg_op='INSERT' then raise exception 'Perfil protegido'; end if;
    elsif new.autopost_finished or new.autopost_watched or new.autopost_started or new.autopost_dropped then
      raise exception 'Publicación protegida';
    end if;
  end if;
  return new;
end $$;
create trigger guard_device_activation before insert or update of enabled on public.push_devices
  for each row execute function private.guard_visibility();
create trigger guard_profile_visibility before insert or update of is_public on public.profiles
  for each row execute function private.guard_visibility();
create trigger guard_automatic_posts before insert or update on public.post_preferences
  for each row execute function private.guard_visibility();

-- Incluye al destinatario de una solicitud para que pueda reconocer al solicitante.
create function private.visible_identity(target uuid) returns boolean language sql stable
security definer set search_path = '' as $$
  select auth.uid()=target or exists (
    select 1 from private.account_privacy where user_id=target and auth.uid() is not null and erasure_requested_at is null
  ) or exists (
    select 1 from public.follows where (follower_id=target and followee_id=auth.uid())
      or (status='accepted' and followee_id=target and follower_id=auth.uid())
  )
$$;
create or replace view public.profile_identities with (security_barrier=true) as
  select user_id,username,display_name,avatar_url,bio,is_public,created_at from public.profiles
  where private.visible_identity(user_id);

create policy "contacto protegido" on public.follows as restrictive for insert to authenticated
  with check (private.visible_identity(followee_id));

revoke all on function private.capture_declaration(), private.guard_visibility(),
  private.visible_identity(uuid), public.my_privacy_status(),
  public.request_my_erasure() from public,anon,authenticated;
grant execute on function private.visible_identity(uuid) to anon,authenticated;
grant execute on function public.my_privacy_status(),
  public.request_my_erasure() to authenticated;

-- Lista positiva de columnas. No incluir tokens, credenciales, contactos ni pruebas de terceros.
create function public.export_my_data() returns jsonb language sql stable
security definer set search_path = '' as $$
  select jsonb_build_object(
    'account', (select jsonb_build_object('id',id,'email',email,'created_at',created_at) from auth.users where id=auth.uid()),
    'privacy', (select jsonb_build_object('accepted_at',accepted_at,
      'terms_version',terms_version,'erasure_requested_at',erasure_requested_at)
      from private.account_privacy where user_id=auth.uid()),
    'collection_items', (select coalesce(jsonb_agg(i),'[]') from public.collection_items i
      join public.collections c on c.id=i.collection_id where c.user_id=auth.uid()),
    'profiles', (select coalesce(jsonb_agg(r),'[]') from
      (select username,display_name,bio,avatar_url,interests,daily_goal_minutes,is_public,created_at,onboarded_at,hide_dropped from public.profiles where user_id=auth.uid()) r),
    'passes', (select coalesce(jsonb_agg(r),'[]') from
      (select id,item_type,item_id,started_on,finished_on,rating,review,review_is_spoiler,status,position,is_active,planned_on,dropped_reason,dropped_reason_note,edition_id,created_at,updated_at from public.passes where user_id=auth.uid()) r),
    'library_entries', (select coalesce(jsonb_agg(r),'[]') from
      (select item_type,item_id,notes from public.library_entries where user_id=auth.uid()) r),
    'notes', (select coalesce(jsonb_agg(r),'[]') from
      (select id,item_type,item_id,pass_id,session_id,kind,body,position,is_favorite,created_at,is_public from public.notes where user_id=auth.uid()) r),
    'progress_sessions', (select coalesce(jsonb_agg(r),'[]') from
      (select id,session_date,duration_minutes,position,note,pass_id,started_at from public.progress_sessions where user_id=auth.uid()) r),
    'episode_watches', (select coalesce(jsonb_agg(r),'[]') from
      (select series_id,season_number,episode_number,rating,review,watched_on,pass_id from public.episode_watches where user_id=auth.uid()) r),
    'collections', (select coalesce(jsonb_agg(r),'[]') from
      (select id,name,description,visibility,position,created_at from public.collections where user_id=auth.uid()) r),
    'posts', (select coalesce(jsonb_agg(r),'[]') from
      (select id,kind,anchor_type,anchor_id,body,is_spoiler,created_at from public.posts where author_id=auth.uid()) r),
    'comments', (select coalesce(jsonb_agg(r),'[]') from
      (select id,body,created_at,edited_at,audio_duration_ms from public.comments where author_id=auth.uid()) r),
    'margin_notes', (select coalesce(jsonb_agg(r),'[]') from
      (select id,item_type,item_id,chapter_label,body,audience,created_at from public.margin_notes where author_id=auth.uid()) r),
    'reactions', (select coalesce(jsonb_agg(r),'[]') from
      (select kind,interaction_target_id,created_at from public.reactions where user_id=auth.uid()) r),
    'follows', (select coalesce(jsonb_agg(r),'[]') from
      (select followee_id,status,created_at,notify_events from public.follows where follower_id=auth.uid()) r),
    'user_blocks', (select coalesce(jsonb_agg(r),'[]') from
      (select blocked_id,created_at from public.user_blocks where blocker_id=auth.uid()) r),
    'club_members', (select coalesce(jsonb_agg(r),'[]') from
      (select club_id,role,status,joined_at from public.club_members where user_id=auth.uid()) r),
    'club_posts', (select coalesce(jsonb_agg(r),'[]') from
      (select club_id,body,kind,created_at from public.club_posts where author_id=auth.uid()) r),
    'clubs', (select coalesce(jsonb_agg(r),'[]') from
      (select id,name,description,visibility,created_at from public.clubs where owner_id=auth.uid()) r),
    'club_activities', (select coalesce(jsonb_agg(r),'[]') from
      (select id,title,description,kind,starts_on,ends_on,created_at from public.club_activities where created_by=auth.uid()) r),
    'club_activity_items', (select coalesce(jsonb_agg(r),'[]') from
      (select activity_id,item_type,item_id,position,created_at from public.club_activity_items where added_by=auth.uid()) r),
    'club_activity_checkpoints', (select coalesce(jsonb_agg(r),'[]') from
      (select activity_id,label,position,due_on from public.club_activity_checkpoints where created_by=auth.uid()) r),
    'experiences', (select coalesce(jsonb_agg(r),'[]') from
      (select id,title,starts_on,ends_on,audience,state from public.experiences where creator_id=auth.uid()) r),
    'experience_participants', (select coalesce(jsonb_agg(r),'[]') from
      (select experience_id,invitation_state,share_identity from public.experience_participants where user_id=auth.uid()) r),
    'experience_moment_reviews', (select coalesce(jsonb_agg(r),'[]') from
      (select experience_id,moment_id,body,rating,share_with_profile from public.experience_moment_reviews where author_id=auth.uid()) r),
    'experience_photos', (select coalesce(jsonb_agg(r),'[]') from
      (select id,moment_id,experience_id,created_at,share_with_profile,mime_type from public.experience_photos where author_id=auth.uid()) r),
    'notification_preferences', (select coalesce(jsonb_agg(r),'[]') from
      (select web_push_enabled,android_push_enabled,category_social,category_clubs,category_progress,category_pet,category_system from public.notification_preferences where user_id=auth.uid()) r),
    'post_preferences', (select coalesce(jsonb_agg(r),'[]') from
      (select autopost_started,autopost_finished,autopost_dropped,autopost_watched from public.post_preferences where user_id=auth.uid()) r),
    'release_subscriptions', (select coalesce(jsonb_agg(r),'[]') from
      (select release_id,active,created_at,updated_at from public.release_subscriptions where user_id=auth.uid()) r),
    'pet_state', (select coalesce(jsonb_agg(r),'[]') from
      (select name,class,hatched_at,last_level,last_stage,companion_hidden from public.pet_state where user_id=auth.uid()) r)
  ) || jsonb_build_object(
    'archive_imports', (select coalesce(jsonb_agg(r),'[]') from
      (select id,created_at,announce,is_public,state from public.archive_imports where user_id=auth.uid()) r),
    'challenges', (select coalesce(jsonb_agg(r),'[]') from
      (select archived_at,start_date,criteria,target_count,id,created_at,end_date,item_type,name from public.challenges where user_id=auth.uid()) r),
    'club_activity_checkpoint_reads', (select coalesce(jsonb_agg(r),'[]') from
      (select reached_at,checkpoint_id from public.club_activity_checkpoint_reads where user_id=auth.uid()) r),
    'club_activity_opinions', (select coalesce(jsonb_agg(r),'[]') from
      (select created_at,item_id,rating,comment,activity_id,item_type from public.club_activity_opinions where user_id=auth.uid()) r),
    'club_activity_participants', (select coalesce(jsonb_agg(r),'[]') from
      (select joined_at,activity_id from public.club_activity_participants where user_id=auth.uid()) r),
    'club_activity_placements', (select coalesce(jsonb_agg(r),'[]') from
      (select activity_id,created_at,position,tier,item_id,item_type from public.club_activity_placements where user_id=auth.uid()) r),
    'club_event_followers', (select coalesce(jsonb_agg(r),'[]') from
      (select activity_id,followed_at,reminded_at,reminder_due_at,remind_minutes_before from public.club_event_followers where user_id=auth.uid()) r),
    'club_poll_votes', (select coalesce(jsonb_agg(r),'[]') from
      (select option_id,post_id,voted_at from public.club_poll_votes where user_id=auth.uid()) r),
    'club_reads', (select coalesce(jsonb_agg(r),'[]') from
      (select club_id,last_read_at from public.club_reads where user_id=auth.uid()) r),
    'comparison_groups', (select coalesce(jsonb_agg(r),'[]') from
      (select created_at,updated_at,id,name,revision from public.comparison_groups where owner_id=auth.uid()) r),
    'experience_favorites', (select coalesce(jsonb_agg(r),'[]') from
      (select experience_id,moment_id from public.experience_favorites where user_id=auth.uid()) r),
    'home_choices', (select coalesce(jsonb_agg(r),'[]') from
      (select item_type,body,day,kind,item_id from public.home_choices where user_id=auth.uid()) r),
    'joint_viewing_members', (select coalesce(jsonb_agg(r),'[]') from
      (select status,viewing_id,pass_id,invited_at,responded_at from public.joint_viewing_members where user_id=auth.uid()) r),
    'pending_import_rows', (select coalesce(jsonb_agg(r),'[]') from
      (select item_type,status,created_at,resolved_at,id from public.pending_import_rows where user_id=auth.uid()) r),
    'pet_acorn_ledger', (select coalesce(jsonb_agg(r),'[]') from
      (select amount,created_at,id from public.pet_acorn_ledger where user_id=auth.uid()) r),
    'pet_battles', (select coalesce(jsonb_agg(r),'[]') from
      (select kind,id,enemy_id,ruleset_version,status,inputs,created_at,resolved_at,adventure_day,attempt,reward from public.pet_battles where user_id=auth.uid()) r),
    'pet_cosmetics', (select coalesce(jsonb_agg(r),'[]') from
      (select acquired_at,cosmetic_id from public.pet_cosmetics where user_id=auth.uid()) r),
    'pet_daily_missions', (select coalesce(jsonb_agg(r),'[]') from
      (select slot,target,completed_at,created_at,xp,item_type,item_id,item_title,id,day from public.pet_daily_missions where user_id=auth.uid()) r),
    'pet_loadout', (select coalesce(jsonb_agg(r),'[]') from
      (select updated_at,amulet_battle_id,weapon_battle_id from public.pet_loadout where user_id=auth.uid()) r),
    'pet_nudges', (select coalesce(jsonb_agg(r),'[]') from
      (select day,created_at,streak,kind from public.pet_nudges where user_id=auth.uid()) r),
    'push_devices', (select coalesce(jsonb_agg(r),'[]') from
      (select device_name,platform,enabled,app_version,created_at from public.push_devices where user_id=auth.uid()) r),
    'notifications', (select coalesce(jsonb_agg(r),'[]') from
      (select type,target_type,read_at,created_at from public.notifications where user_id=auth.uid()) r),
    'release_deliveries', (select coalesce(jsonb_agg(r),'[]') from
      (select available_at,release_id,created_at,accepted_at,reason,state from public.release_deliveries where user_id=auth.uid()) r),
    'saga_follows', (select coalesce(jsonb_agg(r),'[]') from
      (select saga_id,created_at from public.saga_follows where user_id=auth.uid()) r),
    'saga_optional_skips', (select coalesce(jsonb_agg(r),'[]') from
      (select saga_id,item_type,item_id,created_at from public.saga_optional_skips where user_id=auth.uid()) r),
    'saga_route_choices', (select coalesce(jsonb_agg(r),'[]') from
      (select route_slug,saga_id,created_at from public.saga_route_choices where user_id=auth.uid()) r),
    'user_celebrations', (select coalesce(jsonb_agg(r),'[]') from
      (select created_at,displayed_at,last_triggered_at,first_triggered_at,event_type from public.user_celebrations where user_id=auth.uid()) r),
    'wrap_up_shares', (select coalesce(jsonb_agg(r),'[]') from
      (select kind,period_start,period_end,created_at from public.wrap_up_shares where user_id=auth.uid()) r),
    'wrap_ups', (select coalesce(jsonb_agg(r),'[]') from
      (select seen_at,generated_at,intensity,period_end,period_start,kind from public.wrap_ups where user_id=auth.uid()) r)
  ) where auth.uid() is not null
$$;
revoke all on function public.export_my_data() from public,anon,authenticated;
grant execute on function public.export_my_data() to authenticated;

-- No revelar disponibilidad de alias a visitantes sin invitación.
create function public.check_beta_signup(p_email text,p_code text,p_username text)
returns text language sql stable security definer set search_path='' as $$
  select case when not public.valid_beta_invitation(p_email,p_code) then 'invalid'
    when exists(select 1 from public.profiles where username=p_username) then 'taken'
    else 'valid' end
$$;
revoke all on function public.check_beta_signup(text,text,text) from public,anon,authenticated;
grant execute on function public.check_beta_signup(text,text,text) to anon,authenticated;

create function public.pending_erasures() returns table(account_id uuid, requested_at timestamptz)
language sql stable security definer set search_path = '' as $$
  select user_id, erasure_requested_at from private.account_privacy
  where erasure_requested_at is not null and exists (
    select 1 from public.profiles where user_id=auth.uid() and role='admin'
  ) order by erasure_requested_at
$$;
revoke all on function public.pending_erasures() from public,anon,authenticated;
grant execute on function public.pending_erasures() to authenticated;

-- El proxy solo guía la navegación. La API tampoco debe aceptar nuevas publicaciones
-- o interacciones de cuentas pendientes de baja.
do $policies$
declare t text;
begin
  foreach t in array array['posts','comments','club_posts','margin_notes','reactions','follows','push_subscriptions','push_devices'] loop
    execute format('create policy "cuenta revisada" on public.%I as restrictive for insert to authenticated
      with check ((select public.my_privacy_status()) = ''active'')', t);
  end loop;
end $policies$;

-- Solo para el operador. La salida no incluye correos, credenciales ni rutas.
create function public.erasure_preflight(p_account uuid) returns jsonb
language sql stable security definer set search_path = '' as $$
  select jsonb_build_object(
    'requested', a.erasure_requested_at,
    'privileged', exists(select 1 from public.profiles where user_id=p_account and role<>'user'),
    'clubs', exists(select 1 from public.clubs where owner_id=p_account)
      or exists(select 1 from public.club_posts where author_id=p_account)
      or exists(select 1 from public.club_activities where created_by=p_account)
      or exists(select 1 from public.club_activity_items where added_by=p_account)
      or exists(select 1 from public.club_activity_checkpoints where created_by=p_account),
    'files', exists(select 1 from storage.objects o where o.owner_id=p_account::text
      or o.owner=p_account or p_account::text=any(string_to_array(o.name,'/'))
      or exists(select 1 from public.comments c where c.author_id=p_account and c.audio_path=o.name)
      or exists(select 1 from public.experience_photos p where p.author_id=p_account and p.storage_path=o.name))
  ) from private.account_privacy a where a.user_id=p_account and a.erasure_requested_at is not null
$$;
revoke all on function public.erasure_preflight(uuid) from public,anon,authenticated;
grant execute on function public.erasure_preflight(uuid) to service_role;

-- Los datos personales de la comunidad se leen con sesión. El catálogo conserva sus permisos.
do $beta$
declare rel record;
begin
  for rel in select c.relname,c.relrowsecurity from pg_class c
    where c.relnamespace='public'::regnamespace and c.relkind in ('r','v','p')
      and (c.relname like 'club\_%' or c.relname like 'experience\_%' or c.relname in (
        'profiles','passes','pass_reviews','notes','library_entries','collections','collection_items',
        'comments','follows','posts','reactions','interaction_targets','user_blocks','progress_sessions',
        'play_games','play_players','wrap_up_shares','episode_watches','challenges','experiences',
        'clubs','joint_viewings','joint_viewing_members','saga_follows','saga_optional_skips','saga_route_choices'
      ))
  loop
    if rel.relrowsecurity then
      execute format('create policy "beta privada" on public.%I as restrictive for select to anon using(false)',rel.relname);
    else
      execute format('revoke select on public.%I from anon',rel.relname);
    end if;
  end loop;
end $beta$;

-- Mantener la media de perfiles públicos sin exponer los pases al cliente anónimo de caché.
create function public.community_rating_counts(p_kind public.item_type,p_item uuid)
returns table(score smallint,votes bigint)
language sql stable security definer set search_path='' as $$
  select latest.rating,count(*) from (
    select distinct on (p.user_id) p.rating
    from public.passes p join public.profiles u on u.user_id=p.user_id
    where u.is_public and p.item_type=p_kind and p.item_id=p_item
      and p.status='completed' and p.rating is not null
    order by p.user_id,p.finished_on desc nulls last,p.created_at desc,p.id desc
  ) latest group by latest.rating
$$;
revoke all on function public.community_rating_counts(public.item_type,uuid) from public;
grant execute on function public.community_rating_counts(public.item_type,uuid) to anon,authenticated;
