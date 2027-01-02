-- Auth puede volver a escribir los datos de alta al confirmar el correo.
-- La aceptación vive en private.account_privacy. No conservar el código en la identidad.
create function private.strip_beta_metadata() returns trigger
language plpgsql set search_path = '' as $$
begin
  if tg_table_name = 'users' then
    new.raw_user_meta_data := new.raw_user_meta_data - 'invitation' - 'adult' - 'terms_version';
  elsif new.provider = 'email' then
    new.identity_data := new.identity_data - 'invitation' - 'adult' - 'terms_version';
  end if;
  return new;
end $$;
revoke all on function private.strip_beta_metadata() from public, anon, authenticated;

create trigger strip_beta_metadata before update of raw_user_meta_data on auth.users
  for each row execute function private.strip_beta_metadata();
create trigger strip_beta_metadata before insert or update of identity_data on auth.identities
  for each row execute function private.strip_beta_metadata();
