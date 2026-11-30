-- Cada persona gestiona los permisos de sus fotos (decisiones.md 2026-11-30).
-- Las fotos de quien crea el recuerdo nacen con share_with_profile=true, así que siguen la
-- audiencia del recuerdo: con «Quien pueda ver mi perfil» las ve quien ve el recuerdo y, con
-- «Solo yo» o «Acompañantes aceptados», can_view_experience ya las limita. El creador puede
-- desmarcar una para dejarla solo en el grupo (experience_set_photo_sharing, sin cambios).
-- Las fotos de los acompañantes siguen naciendo solo para el grupo: su permiso es suyo.
create or replace function public.experience_reserve_photo(p_id uuid,p_moment_id uuid default null,p_mime text default null) returns jsonb
language plpgsql security definer set search_path='' as $$
declare photo uuid:=gen_random_uuid(); path text; ext text; e public.experiences;
begin
  e:=private.experience_lock(p_id);
  if not private.can_contribute_experience(p_id) then raise exception 'member required' using errcode='42501'; end if;
  ext:=case p_mime when 'image/jpeg' then 'jpg' when 'image/png' then 'png' when 'image/webp' then 'webp' end;
  if ext is null or (p_moment_id is not null and not exists(select 1 from public.experience_moments where id=p_moment_id and experience_id=p_id)) then raise exception 'invalid image' using errcode='22023'; end if;
  if (select count(*) from public.experience_photos where experience_id=p_id)>=40 then raise exception 'photo limit' using errcode='PT429'; end if;
  path:=p_id::text||'/'||auth.uid()::text||'/'||photo::text||'.'||ext;
  insert into public.experience_photos(id,experience_id,moment_id,author_id,storage_path,mime_type,share_with_profile)
    values(photo,p_id,p_moment_id,auth.uid(),path,p_mime,auth.uid()=e.creator_id);
  return jsonb_build_object('id',photo,'path',path,'experienceId',p_id);
end $$;

-- Backfill: las fotos del creador pasan a seguir la audiencia. Hasta ahora nadie podía
-- distinguir un «no» explícito del valor por defecto; en prod (2026-11-30) eran 9 fotos de un
-- único recuerdo, todas con el valor por defecto.
update public.experience_photos p set share_with_profile=true
  from public.experiences e
  where e.id=p.experience_id and p.author_id=e.creator_id and not p.share_with_profile;
