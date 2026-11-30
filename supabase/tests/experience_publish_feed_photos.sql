-- experience_publish con texto y get_experience_feed_photos (migración 20261130120000).
begin;
create temporary table xpf(k text primary key,id uuid not null default gen_random_uuid());
insert into xpf(k) values('owner'),('visitor'),('root'),('post'),('hidden'),('shared'),('cover'),('s3'),('s4'),('s5'),('s6');
grant select,update on xpf to anon,authenticated;
insert into auth.users(id) select id from xpf where k in ('owner','visitor');
insert into public.profiles(user_id,username,is_public) select id,'xpf_'||left(replace(id::text,'-',''),15),true from xpf where k in ('owner','visitor');
set local role authenticated;
select set_config('request.jwt.claim.sub',(select id::text from xpf where k='owner'),true);
update xpf set id=(public.experience_create('{"title":"[TEST] feed photos","state":"lived","kind":"concert"}')->>'id')::uuid where k='root';
select public.experience_update((select id from xpf where k='root'),(select revision from public.experiences where id=(select id from xpf where k='root')),'{"title":"[TEST] feed photos","state":"lived","shape":"single","audience":"profile"}');
reset role;
-- Orden de created_at: hidden, shared, cover, s3..s6. «hidden» no se comparte.
insert into public.experience_photos(id,experience_id,author_id,storage_path,mime_type,status,share_with_profile,created_at)
  select id,(select id from xpf where k='root'),(select id from xpf where k='owner'),'xpf/'||id||'.png','image/png','ready',k<>'hidden',
    now()+(array_position(array['hidden','shared','cover','s3','s4','s5','s6'],k)||' seconds')::interval
  from xpf where k in ('hidden','shared','cover','s3','s4','s5','s6');
set local role authenticated;
select set_config('request.jwt.claim.sub',(select id::text from xpf where k='owner'),true);
select public.experience_set_cover((select id from xpf where k='root'),(select id from xpf where k='cover'));
do $$ begin
  begin perform public.experience_publish((select id from xpf where k='root'),repeat('x',2001)); raise exception 'FAIL long body'; exception when invalid_parameter_value then null; end;
end $$;
update xpf set id=(public.experience_publish((select id from xpf where k='root'),'  Qué noche  ')->>'id')::uuid where k='post';
do $$ begin
  if (select body from public.posts where id=(select id from xpf where k='post')) is distinct from 'Qué noche' then raise exception 'FAIL trimmed body'; end if;
  -- Idempotente: volver a publicar (con o sin texto, firma antigua incluida) no toca el post.
  if (public.experience_publish((select id from xpf where k='root'),'Otro')->>'id')::uuid<>(select id from xpf where k='post') then raise exception 'FAIL idempotency'; end if;
  if (public.experience_publish((select id from xpf where k='root'))->>'id')::uuid<>(select id from xpf where k='post') then raise exception 'FAIL old signature'; end if;
  if (select body from public.posts where id=(select id from xpf where k='post')) is distinct from 'Qué noche' then raise exception 'FAIL body overwritten'; end if;
  -- El autor ve lo mismo que sus seguidores: solo fotos compartidas, portada primero, máximo 5.
  if (select array_agg((x->>'id')::uuid order by ord) from jsonb_array_elements(public.get_experience_feed_photos(array[(select id from xpf where k='root')])) with ordinality t(x,ord))
    is distinct from (select array_agg(id order by array_position(array['cover','shared','s3','s4','s5'],k)) from xpf where k in ('cover','shared','s3','s4','s5')) then raise exception 'FAIL owner feed photos'; end if;
  begin perform public.get_experience_feed_photos(null); raise exception 'FAIL null batch'; exception when invalid_parameter_value then null; end;
end $$;
select set_config('request.jwt.claim.sub',(select id::text from xpf where k='visitor'),true);
do $$ begin
  if exists(select 1 from jsonb_array_elements(public.get_experience_feed_photos(array[(select id from xpf where k='root')])) x where (x->>'id')::uuid=(select id from xpf where k='hidden')) then raise exception 'FAIL hidden photo leaked'; end if;
  if (public.get_experience_feed_photos(array[(select id from xpf where k='root')])->0->>'id')::uuid<>(select id from xpf where k='cover') then raise exception 'FAIL visitor cover first'; end if;
end $$;
reset role;
-- Recuerdo que deja de ser visible en el perfil: el visitante no recibe ninguna foto.
update public.experiences set audience='participants' where id=(select id from xpf where k='root');
set local role authenticated;
select set_config('request.jwt.claim.sub',(select id::text from xpf where k='visitor'),true);
do $$ begin
  if jsonb_array_length(public.get_experience_feed_photos(array[(select id from xpf where k='root')]))<>0 then raise exception 'FAIL private memory photos'; end if;
end $$;
rollback;
