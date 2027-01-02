-- Quien bloquea mantiene acceso a la ficha para poder desbloquear.
-- La persona bloqueada deja de ver la identidad incluso si compartían club.
create or replace function private.visible_identity(target uuid) returns boolean
language sql stable security definer set search_path = '' as $$
  select auth.uid() is not null and (
    auth.uid() = target or (
      not exists (
        select 1 from public.user_blocks
        where blocker_id = target and blocked_id = auth.uid()
      ) and (
        exists (
          select 1 from private.account_privacy
          where user_id = target and erasure_requested_at is null
        ) or exists (
          select 1 from public.follows
          where (follower_id = target and followee_id = auth.uid())
             or (status = 'accepted' and followee_id = target and follower_id = auth.uid())
        )
      )
    )
  )
$$;
