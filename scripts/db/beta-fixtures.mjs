// Solo para los lotes de prueba del contenedor desechable. La tabla y su
// trigger viven en la conexión de psql. Auth conserva todos sus controles.
const prepare = `
create temporary table beta_fixture_users (
  id uuid primary key, aud text, role text, email text,
  created_at timestamptz, updated_at timestamptz
);
create function pg_temp.create_invited_fixture() returns trigger
language plpgsql security invoker set search_path = ''
as $fixture$
declare address text := coalesce(new.email, new.id::text || '@example.invalid');
  code text;
  previous_role text := current_setting('request.jwt.claim.role',true);
begin
  perform set_config('request.jwt.claim.role','service_role',true);
  code := public.manage_beta_invitation(address,false);
  perform set_config('request.jwt.claim.role',coalesce(previous_role,''),true);
  insert into auth.users(id,aud,role,email,created_at,updated_at,raw_user_meta_data)
  values(new.id,new.aud,new.role,address,new.created_at,new.updated_at,
    jsonb_build_object('adult',true,'terms_version','2026-12-15',
      'invitation',code));
  return new;
end $fixture$;
create trigger invite_fixture before insert on pg_temp.beta_fixture_users
  for each row execute function pg_temp.create_invited_fixture();
`;

export function withBetaFixtures(sql) {
  // Solo las dos formas históricas de alta sintética. Las pruebas que envían
  // metadatos o ensayan el propio control de acceso pasan sin modificar.
  const adapted = sql.replace(
    /\binsert\s+into\s+auth\.users(?=\s*\(\s*id\s*(?:,\s*aud\s*,\s*role\s*,\s*email\s*(?:,\s*created_at\s*,\s*updated_at\s*)?)?\))/gi,
    'insert into pg_temp.beta_fixture_users',
  );
  return adapted === sql ? sql : prepare + adapted;
}
