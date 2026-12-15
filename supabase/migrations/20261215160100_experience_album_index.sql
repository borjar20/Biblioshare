-- Índice de sellos de momentos a los que asistió la cuenta y aspecto de sus propias entradas.
create function public.experience_album_index(p_ids uuid[]) returns jsonb
language sql stable security definer set search_path = '' as $$
  with earned as (
    select distinct on (m.kind) m.kind, e.id, e.title, coalesce(m.starts_on,e.starts_on) as d
    from public.experience_participants p
    join public.experience_moment_participants a on a.participant_id=p.id and a.experience_id=p.experience_id
    join public.experience_moments m on m.id=a.moment_id
    join public.experiences e on e.id=m.experience_id
    where p.user_id=auth.uid() and p.invitation_state='accepted' and a.attendance_state='attended'
      and e.state='lived' and private.can_contribute_experience(e.id)
    order by m.kind, coalesce(m.starts_on,e.starts_on) desc nulls last,e.created_at desc,e.id
  )
  select jsonb_build_object(
   'stamps',(select jsonb_object_agg(kind,jsonb_build_object('id',id,'title',title,'date',coalesce(d::text,''))) from earned),
   'looks',(select jsonb_object_agg(e.id,jsonb_build_object('ink',j.body->'ink','crop',j.body->'crop','picture',j.body->'picture'))
    from private.experience_journals j join public.experiences e on e.id=j.experience_id
    where e.creator_id=auth.uid() and e.id=any(p_ids[1:20])))
$$;
revoke all on function public.experience_album_index(uuid[]) from public,anon;
grant execute on function public.experience_album_index(uuid[]) to authenticated;
