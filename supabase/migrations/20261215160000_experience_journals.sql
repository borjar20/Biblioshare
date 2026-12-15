-- El diario personal nunca se incluye en el álbum público ni en el feed.
create table private.experience_journals (
  experience_id uuid primary key references public.experiences(id) on delete cascade,
  body jsonb not null check (jsonb_typeof(body)='object' and octet_length(body::text)<=65536)
);
alter table private.experience_journals enable row level security;
revoke all on private.experience_journals from public, anon, authenticated;

create function public.experience_read_journal(p_id uuid) returns jsonb
language sql stable security definer set search_path = '' as $$
  select j.body from private.experience_journals j
  join public.experiences e on e.id=j.experience_id
  where e.id=p_id and e.creator_id=(select auth.uid())
$$;

-- Una sola transacción para la ficha, los momentos, los acompañantes sin cuenta y el diario.
create function public.experience_write_journal(p_input jsonb,p_body jsonb,p_id uuid default null,p_revision bigint default null)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare
  e uuid; m uuid; rev bigint; row_data jsonb; pos integer:=0; ids uuid[]:='{}';
  guest text; payload jsonb;
begin
  if auth.uid() is null then raise exception 'login required' using errcode='42501'; end if;
  if jsonb_typeof(p_body) is distinct from 'object' or octet_length(p_body::text)>65536
     or jsonb_array_length(p_body->'rows')>50 or jsonb_array_length(p_body->'guests')>29 then
    raise exception 'invalid journal' using errcode='22023';
  end if;
  if p_id is null then
    e:=(public.experience_create(p_input)->>'id')::uuid;
    select id into strict m from public.experience_moments where experience_id=e;
    for row_data in select value from jsonb_array_elements(p_body->'rows') loop
      select revision into rev from public.experiences where id=e;
      payload:=jsonb_build_object('kind',p_input->>'kind','title',row_data->>'title',
        'startsOn',p_input->>'startsOn','endsOn',p_input->>'endsOn');
      if pos=0 then payload:=payload||jsonb_build_object('id',m,'keepPlace',true); end if;
      m:=(public.experience_save_moment(e,rev,payload)->>'id')::uuid;
      ids:=array_append(ids,m);
      if row_data->>'favorite'='true' then perform public.experience_set_favorite(e,m); end if;
      if p_input->>'state'='lived' and (row_data->>'stars')::integer between 1 and 5 then
        perform public.experience_set_attendance(m,'attended',false);
        perform public.experience_save_moment_review(m,((row_data->>'stars')::integer*2)::smallint,null);
      end if;
      pos:=pos+1;
    end loop;
    for guest in select jsonb_array_elements_text(p_body->'guests') loop
      perform public.experience_add_guest(e,guest);
    end loop;
    p_body:=p_body||jsonb_build_object('momentIds',ids);
  else
    e:=p_id;
    perform public.experience_update(e,p_revision,p_input);
  end if;
  if not exists(select 1 from public.experiences where id=e and creator_id=auth.uid()) then
    raise exception 'owner required' using errcode='42501';
  end if;
  insert into private.experience_journals(experience_id,body) values(e,p_body-'guests')
    on conflict(experience_id) do update set body=excluded.body;
  return jsonb_build_object('id',e,'moments',ids);
end $$;
revoke all on function public.experience_read_journal(uuid), public.experience_write_journal(jsonb,jsonb,uuid,bigint) from public,anon;
grant execute on function public.experience_read_journal(uuid), public.experience_write_journal(jsonb,jsonb,uuid,bigint) to authenticated;
