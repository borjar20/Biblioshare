-- Compartir un recuerdo en el feed con texto y con las fotos que su autor decide mostrar.
-- 1) experience_publish acepta un texto opcional (posts.body, mismas reglas que posts_body_check).
--    p_body tiene default: la app anterior, que llama solo con p_id, sigue funcionando.
--    Si la publicación ya existe, el texto no se toca (publicar sigue siendo idempotente).
-- 2) get_experience_feed_photos: hasta 5 fotos por experiencia con share_with_profile y visibles
--    para quien mira, la portada primero. Solo fotos compartidas, también para el autor: la
--    tarjeta del feed muestra a todos lo mismo que verán sus seguidores.
drop function public.experience_publish(uuid);
create function public.experience_publish(p_id uuid,p_body text default null) returns jsonb
language plpgsql security definer set search_path='' as $$
declare e public.experiences; post uuid; target uuid; created boolean:=false; v_body text:=nullif(btrim(coalesce(p_body,'')),'');
begin
  if v_body is not null and char_length(v_body)>2000 then raise exception 'invalid body' using errcode='22023'; end if;
  e:=private.experience_lock(p_id);
  if e.creator_id<>auth.uid() or e.audience<>'profile' then raise exception 'public owner required' using errcode='42501'; end if;
  select id into post from public.posts where kind='experience' and anchor_type='experience' and anchor_id=p_id;
  if post is not null and not private.moderation_available('post',post) then raise exception 'publication unavailable' using errcode='42501'; end if;
  if post is null then
    insert into private.moderation_operations values(txid_current()) on conflict do nothing;
    insert into public.posts(author_id,kind,anchor_type,anchor_id,body) values(auth.uid(),'experience','experience',p_id,v_body) returning id into post;
    delete from private.moderation_operations where transaction_id=txid_current();
    if post is null then raise exception 'publication unavailable' using errcode='42501'; end if;
    created:=true;
  end if;
  select id into target from public.interaction_targets where kind='post' and source_id=post;
  return jsonb_build_object('id',post,'experienceId',p_id,'actorId',auth.uid(),'targetId',target,'created',created);
end $$;
revoke all on function public.experience_publish(uuid,text) from public,anon;
grant execute on function public.experience_publish(uuid,text) to authenticated;

create function public.get_experience_feed_photos(p_ids uuid[]) returns jsonb
language plpgsql stable security definer set search_path='' as $$
declare result jsonb;
begin
  if p_ids is null or cardinality(p_ids)>100 then raise exception 'invalid batch' using errcode='22023'; end if;
  select coalesce(jsonb_agg(jsonb_build_object('experienceId',x.experience_id,'id',x.id) order by x.experience_id,x.rn),'[]'::jsonb) into result
  from (
    select p.experience_id,p.id,row_number() over (partition by p.experience_id order by (p.id=e.cover_photo_id) desc,p.created_at,p.id) rn
    from public.experience_photos p join public.experiences e on e.id=p.experience_id
    where p.experience_id=any(p_ids) and p.share_with_profile and private.can_view_experience_photo(p.id)
  ) x where x.rn<=5;
  return result;
end $$;
revoke all on function public.get_experience_feed_photos(uuid[]) from public;
grant execute on function public.get_experience_feed_photos(uuid[]) to anon,authenticated;
