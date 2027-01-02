-- La visibilidad pública de la beta exige sesión también dentro de las RPC.
create or replace function public.can_view_profile(target_user_id uuid)
returns boolean language sql stable security definer set search_path = '' as $$
  select (select auth.uid()) is not null and (
    coalesce((select auth.uid()) = target_user_id, false)
    or (
      not public.users_are_blocked(target_user_id)
      and (
        public.profile_is_public(target_user_id)
        or exists (
          select 1 from public.follows f
          where f.follower_id = (select auth.uid())
            and f.followee_id = target_user_id
            and f.status = 'accepted'
        )
      )
    )
  );
$$;
comment on function public.can_view_profile(uuid) is
  'Con sesión, permite al titular, a seguidores aceptados o a cuentas de la beta si es público. Respeta bloqueos.';
