-- Solo desarrollo o local. Identidades aleatorias, permisos reales, sin persistencia.
begin;
set local plpgsql.check_asserts = on;
do $beta$
declare
  owner_id_ uuid := gen_random_uuid();
  viewer uuid := gen_random_uuid();
  outsider uuid := gen_random_uuid();
  actor uuid;
  book uuid := gen_random_uuid();
  club uuid := gen_random_uuid();
  entry uuid := gen_random_uuid();
  outing uuid := gen_random_uuid();
  photo uuid := gen_random_uuid();
  voice uuid := gen_random_uuid();
  message uuid := gen_random_uuid();
  address text;
  code text;
begin
  perform set_config('request.jwt.claim.role','service_role',true);
  foreach actor in array array[owner_id_,viewer,outsider] loop
    address := actor::text || '@example.invalid';
    code := public.manage_beta_invitation(address,false);
    insert into auth.users(id,email,raw_user_meta_data)
      values(actor,address,jsonb_build_object('adult',true,'terms_version','2026-12-15','invitation',code));
    insert into public.profiles(user_id,username) values(actor,'qa_'||left(replace(actor::text,'-',''),16));
  end loop;
  insert into public.books(id,title) values(book,'[TEST] beta');
  insert into public.passes(id,user_id,item_type,item_id,is_active) values(entry,owner_id_,'book',book,true);
  insert into public.experiences(id,creator_id,title,audience) values(outing,owner_id_,'[TEST] beta','profile');
  insert into public.experience_photos(id,experience_id,author_id,storage_path,mime_type,status,share_with_profile)
    values(photo,outing,owner_id_,photo::text||'.png','image/png','ready',true);
  insert into public.clubs(id,slug,name,owner_id,visibility)
    values(club,'qa-'||club::text,'[TEST] beta',owner_id_,'private');
  insert into public.club_members(club_id,user_id,role,status)
    values(club,owner_id_,'owner','active'),(club,viewer,'member','active');
  insert into public.club_posts(id,club_id,author_id,kind,body) values(message,club,owner_id_,'text','[TEST]');
  insert into public.comments(id,author_id,interaction_target_id,body,audio_path,audio_duration_ms,audio_peaks)
    select voice,owner_id_,t.id,'',owner_id_::text||'/'||voice::text||'.webm',2000,'{}'::smallint[]
    from public.interaction_targets t where t.kind='club_post' and t.source_id=message;
  insert into public.follows(follower_id,followee_id,status) values(viewer,owner_id_,'pending');

  perform set_config('request.jwt.claim.role','authenticated',true);
  perform set_config('request.jwt.claim.sub',owner_id_::text,true);
  execute 'set local role authenticated';
  assert exists(select from public.passes where id=entry),'propietario';
  assert exists(select from public.profiles where user_id=owner_id_ and not is_public),'privado inicial';
  perform set_config('request.jwt.claim.sub',outsider::text,true);
  assert not exists(select from public.passes where id=entry),'tercero';
  assert not exists(select from public.club_posts where id=message),'fuera del club';
  assert not exists(select from public.comments where id=voice),'audio fuera del club';
  perform set_config('request.jwt.claim.sub',viewer::text,true);
  assert not exists(select from public.passes where id=entry),'solicitud pendiente';
  assert exists(select from public.club_posts where id=message),'miembro del club';
  assert exists(select from public.comments where id=voice),'audio miembro del club';
  execute 'reset role';
  update public.follows set status='accepted' where follower_id=viewer and followee_id=owner_id_;
  execute 'set local role authenticated';
  assert exists(select from public.passes where id=entry),'seguidor aceptado';
  perform set_config('request.jwt.claim.sub',owner_id_::text,true);
  update public.profiles set is_public=true where user_id=owner_id_;
  perform set_config('request.jwt.claim.sub',outsider::text,true);
  assert exists(select from public.passes where id=entry),'perfil público en beta';
  assert public.experience_can_read_photo(photo),'foto en beta';
  execute 'reset role';
  perform set_config('request.jwt.claim.sub','',true);
  perform set_config('request.jwt.claim.role','anon',true);
  execute 'set local role anon';
  assert not public.experience_can_read_photo(photo),'foto sin sesión';
  assert jsonb_array_length(public.get_experience_visible_photos(outing))=0,'lista de fotos sin sesión';
  assert not public.can_view_profile(owner_id_),'acceso sin sesión';
  assert not exists(select from public.passes where id=entry),'pase sin sesión';
  assert not exists(select from public.profile_identities where user_id=owner_id_),'alias sin sesión';
  execute 'reset role';
  perform set_config('request.jwt.claim.role','authenticated',true);
  perform set_config('request.jwt.claim.sub',owner_id_::text,true);
  execute 'set local role authenticated';
  insert into public.user_blocks(blocker_id,blocked_id) values(owner_id_,viewer);
  assert not exists(select from public.follows where follower_id=viewer and followee_id=owner_id_),'seguimiento tras bloqueo';
  perform set_config('request.jwt.claim.sub',viewer::text,true);
  assert not public.experience_can_read_photo(photo),'foto tras bloqueo';
  assert not exists(select from public.passes where id=entry),'pase tras bloqueo';
  assert not exists(select from public.club_posts where id=message),'mensaje tras bloqueo';
  assert not exists(select from public.comments where id=voice),'audio mensaje tras bloqueo';
  assert not exists(select from public.profiles where user_id=owner_id_),'perfil tras bloqueo';
  assert not exists(select from public.profile_identities where user_id=owner_id_),'identidad tras bloqueo';
  perform set_config('request.jwt.claim.sub',owner_id_::text,true);
  assert exists(select from public.profile_identities where user_id=viewer),'ficha para desbloquear';
  update public.profiles set is_public=false where user_id=owner_id_;
  delete from public.user_blocks where blocker_id=owner_id_ and blocked_id=viewer;
  perform set_config('request.jwt.claim.sub',viewer::text,true);
  assert exists(select from public.profile_identities where user_id=owner_id_),'alias tras desbloqueo';
  assert not exists(select from public.passes where id=entry),'desbloquear no restaura seguimiento';
  assert exists(select from public.club_posts where id=message),'club tras desbloqueo';
  assert exists(select from public.comments where id=voice),'audio club tras desbloqueo';
  execute 'reset role';
  delete from public.club_members where club_id=club and user_id=viewer;
  execute 'set local role authenticated';
  assert not exists(select from public.club_posts where id=message),'antiguo miembro';
  assert not exists(select from public.comments where id=voice),'audio antiguo miembro';
  execute 'reset role';
end $beta$;
select 'OK' as privacidad_beta;
rollback;
