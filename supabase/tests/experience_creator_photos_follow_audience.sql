-- Cada persona gestiona sus fotos (migración 20261130130000): las del creador siguen la audiencia
-- del recuerdo y se pueden ocultar; las de un acompañante nacen solo para el grupo.
begin;
create temporary table xca(k text primary key,id uuid not null default gen_random_uuid());
insert into xca(k) values('owner'),('member'),('outsider'),('root'),('memberrow'),('ownphoto'),('memberphoto');
grant select,update on xca to anon,authenticated;
insert into auth.users(id) select id from xca where k in ('owner','member','outsider');
insert into public.profiles(user_id,username,is_public) select id,'xca_'||left(replace(id::text,'-',''),15),true from xca where k in ('owner','member','outsider');
set local role authenticated;
select set_config('request.jwt.claim.sub',(select id::text from xca where k='owner'),true);
update xca set id=(public.experience_create('{"title":"[TEST] creator photos","kind":"concert","state":"lived"}')->>'id')::uuid where k='root';
update xca set id=(public.experience_invite((select id from xca where k='root'),(select id from xca where k='member'))->>'id')::uuid where k='memberrow';
update xca set id=(public.experience_reserve_photo((select id from xca where k='root'),null,'image/png')->>'id')::uuid where k='ownphoto';
select set_config('request.jwt.claim.sub',(select id::text from xca where k='member'),true);
select public.experience_respond_invitation((select id from xca where k='memberrow'),'accept');
update xca set id=(public.experience_reserve_photo((select id from xca where k='root'),null,'image/png')->>'id')::uuid where k='memberphoto';
reset role;
do $$ begin
  if not (select share_with_profile from public.experience_photos where id=(select id from xca where k='ownphoto')) then raise exception 'FAIL creator photo born hidden'; end if;
  if (select share_with_profile from public.experience_photos where id=(select id from xca where k='memberphoto')) then raise exception 'FAIL companion photo born shared'; end if;
end $$;
-- Fixture de bytes: solo metadatos, la transacción no guarda ningún objeto real.
insert into storage.objects(bucket_id,name,metadata) select 'experience-photos',storage_path,jsonb_build_object('size',100,'mimetype',mime_type) from public.experience_photos where experience_id=(select id from xca where k='root');
set local role authenticated;
select set_config('request.jwt.claim.sub',(select id::text from xca where k='owner'),true);
select public.experience_finish_photo((select id from xca where k='ownphoto'));
select set_config('request.jwt.claim.sub',(select id::text from xca where k='member'),true);
select public.experience_finish_photo((select id from xca where k='memberphoto'));
-- Recuerdo privado: un tercero no ve ni la foto del creador.
select set_config('request.jwt.claim.sub',(select id::text from xca where k='outsider'),true);
do $$ begin
  if public.experience_can_read_photo((select id from xca where k='ownphoto')) then raise exception 'FAIL private memory photo'; end if;
end $$;
select set_config('request.jwt.claim.sub',(select id::text from xca where k='owner'),true);
select public.experience_update((select id from xca where k='root'),(select revision from public.experiences where id=(select id from xca where k='root')),'{"title":"[TEST] creator photos","state":"lived","shape":"single","audience":"profile"}');
-- Visible en el perfil: el tercero ve la del creador sin más pasos y no la del acompañante.
select set_config('request.jwt.claim.sub',(select id::text from xca where k='outsider'),true);
do $$ begin
  if not public.experience_can_read_photo((select id from xca where k='ownphoto')) then raise exception 'FAIL creator photo does not follow audience'; end if;
  if public.experience_can_read_photo((select id from xca where k='memberphoto')) then raise exception 'FAIL companion photo without consent'; end if;
end $$;
-- El creador oculta su foto: vuelve a ser solo del grupo.
select set_config('request.jwt.claim.sub',(select id::text from xca where k='owner'),true);
select public.experience_set_photo_sharing((select id from xca where k='ownphoto'),false);
select set_config('request.jwt.claim.sub',(select id::text from xca where k='outsider'),true);
do $$ begin
  if public.experience_can_read_photo((select id from xca where k='ownphoto')) then raise exception 'FAIL hidden creator photo'; end if;
end $$;
-- Y el creador no decide por el acompañante.
select set_config('request.jwt.claim.sub',(select id::text from xca where k='owner'),true);
do $$ begin
  begin perform public.experience_set_photo_sharing((select id from xca where k='memberphoto'),true); raise exception 'FAIL creator shared companion photo'; exception when insufficient_privilege then null; end;
end $$;
rollback;
