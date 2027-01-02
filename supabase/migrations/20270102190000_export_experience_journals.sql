-- El diario personal de Experiencias llegó después de la descarga «mis datos» y
-- quedaba fuera de ella. Vive en `private`, así que el titular solo puede obtenerlo
-- por RPC. Se envuelve la función existente para no repetir su lista de columnas.
alter function public.export_my_data() rename to export_account_data;
alter function public.export_account_data() set schema private;
revoke all on function private.export_account_data() from public, anon, authenticated;

create function public.export_my_data() returns jsonb language sql stable
security definer set search_path = '' as $$
  select private.export_account_data() || jsonb_build_object('experience_journals', (
    select coalesce(jsonb_agg(jsonb_build_object('experience_id',j.experience_id,'body',j.body)),'[]')
    from private.experience_journals j
    join public.experiences e on e.id=j.experience_id
    where e.creator_id=auth.uid()
  )) where auth.uid() is not null
$$;
revoke all on function public.export_my_data() from public, anon, authenticated;
grant execute on function public.export_my_data() to authenticated;
