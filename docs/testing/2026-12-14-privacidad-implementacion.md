# Beta privada y privacidad · Evidencia del 15 de diciembre de 2026

Migraciones aplicadas en desarrollo. Web probada en local. Producción sin cambios. La revisión previa y el manual operativo son documentos internos, fuera del repositorio.

## Comprobaciones realizadas

- 503 pruebas seleccionadas de privacidad, social, Supabase, perfiles, comunidad, redirecciones de perfil y ajustes. Se cubren la declaración, los accesos, la consulta del perfil con sesión y la autopublicación voluntaria.
- Chromium a 375 × 812, con npm run test:e2e -- --config playwright.legal.config.ts. La comunidad redirige al inicio de sesión. El formulario exige código, mayoría de edad y condiciones. No muestra selector de edad. El aviso legal y las denuncias son públicos y una descarga anónima devuelve 401. El servidor usó fuentes de respaldo al fallar Google Fonts.
- Supabase dev. Migración completa y pruebas dentro de BEGIN y ROLLBACK. Se conserva la cuenta anterior sin aceptación ficticia. Se comprueban permisos, caducidad, rotación, revocación, correo incorrecto, declaración ausente, canje único, metadatos, lectura anónima, exportación y baja. Resultado OK. Sin cambios en producción.
- node --test scripts/privacy/erase.test.mjs. Tres pruebas con cliente simulado, sin llamar al borrado real de Auth.
- npm run db:baseline regenera el fichero desde el manifiesto.

## Validación integrada del 15 de diciembre

- Aplicadas en dev las migraciones 20261214183000 y 20261215100000. Se conservaron las 13 cuentas, con 13 registros de privacidad y sin perfiles públicos ni autopublicación activa tras la primera migración.
- Auth reescribía datos ya retirados en el INSERT. La segunda migración limpia las posteriores escrituras de usuario e identidad de correo. Verificado con una cuenta sintética.
- Tras npm run build, ejecutar npm run test:e2e -- --config playwright.beta.config.ts con credenciales de dev y cuenta QA previa. Pasaron los cinco casos de Chromium sin barrido global. Incluyen generación y revocación desde administración, correo incorrecto, alta y bienvenida, acceso previo, rutas anónimas, copia JSON y baja. Un archivo real de prueba en Storage bloqueó la baja. Tras retirarlo se ejecutó el borrado de la cuenta sintética y la descarga devolvió 401. Al terminar quedaron 13 cuentas y cero invitaciones.
- Android en copia temporal con la URL del servidor local y sin modificar el destino del APK distribuido. Gradle assembleDebug y testDebugUnitTest completados con 64 pruebas en 14 clases. En emulador Android 11 (API 30) se instaló el APK y se abrió Tengo invitación desde el inicio de sesión. El formulario mostró el código, la declaración de 18 años y las condiciones. No se inició sesión en el emulador.
- Vitest completo con dos procesos, 6776 pruebas superadas en 680 ficheros. jsdom avisó de navegación entre documentos sin implementar.
- TypeScript y ESLint de los cambios sin errores. Pasaron 28 pruebas del bootstrap, 5 de limpieza de usuarios de QA y 3 del proceso de baja. Las pruebas del bootstrap no levantan la base local.

## Acceso entre cuentas · 15 de diciembre

En dev, antes de 20261215120000 la cuenta bloqueada aún leía la identidad de quien la bloqueó. Antes de 20261215121000 se autorizaba sin sesión una foto compartida en una experiencia de perfil público. Aplicadas ambas migraciones solo en desarrollo y repetida la prueba con éxito.

- Ejecutar supabase/tests/beta_privacy_access.sql en una conexión de ensayo. Las 30 aserciones usan tres cuentas invitadas y los roles anon y authenticated. Incluyen seguimiento pendiente y aceptado, perfil público y privado, bloqueo, desbloqueo, salida del club, visibilidad del comentario con audio y autorización de foto. El ensayo termina con ROLLBACK.
- Pasaron también experiences_access, experiences_own_photo_preview, experiences_social, experiences_target_planner y experiences_reviews, además de la parte de permisos y retirada de foto de experiences_photos. En desarrollo se omitió el tramo de límites y limpieza global. Las pruebas SQL usan metadatos sintéticos, sin transferir archivos.
- scripts/db/beta-fixtures.mjs prepara las altas SQL antiguas al ejecutar el verificador local. La tabla y la función son temporales. En desarrollo se envolvió la preparación en la misma transacción de cada ensayo. Pasaron 30 pruebas de npm run test:db:bootstrap. Docker estaba detenido y queda ejecutar npm run test:db:local con la base desechable y el procedimiento de clubes.

## Ensayo SQL histórico previo a la migración

Solo en una base desechable anterior a 20261214183000 y con reversión. No repetir en dev ya migrado. Ejecutar el bloque en una sola conexión, sustituyendo el comentario de migración por el contenido del fichero indicado. Las aserciones requieren plpgsql.check_asserts habilitado.

```sql
begin;
set local lock_timeout='2s';
do $seed$
declare a uuid:=gen_random_uuid();
begin
  insert into auth.users(id,email) values(a, a::text||'@example.invalid');
  insert into public.profiles(user_id,username,role) values(a,'qa_'||left(replace(a::text,'-',''),14),'admin');
  perform set_config('request.jwt.claim.sub',a::text,true);
end $seed$;
-- Insertar aquí supabase/migrations/20261214183000_account_privacy.sql
do $test$
declare a uuid:=auth.uid(); b uuid:=gen_random_uuid(); c text; older text;
  address text:=b::text||'@example.invalid'; meta jsonb; v jsonb;
begin
  assert public.my_privacy_status()='active';
  assert (select accepted_at is null from private.account_privacy where user_id=a);
  execute 'set local role authenticated';
  older:=public.manage_beta_invitation(address,false);
  assert public.manage_beta_invitation(address,true)='revoked';
  assert public.check_beta_signup(address,older,'alias')='invalid';
  older:=public.manage_beta_invitation(address,false);
  c:=public.manage_beta_invitation(upper(address),false);
  assert public.check_beta_signup(address,older,'alias')='invalid';
  assert public.check_beta_signup(address,c,'alias')<>'invalid';
  execute 'reset role';
  update private.beta_invitations set expires_at=now()-interval '1 second'
    where email_hash=sha256(convert_to(address,'UTF8'));
  assert public.check_beta_signup(address,c,'alias')='invalid';
  c:=public.manage_beta_invitation(address,false);
  meta:=jsonb_build_object('invitation',c,'adult',true,'terms_version','2026-12-15','username','beta');
  begin
    insert into auth.users(id,email,raw_user_meta_data) values(b,address,meta-'adult');
    raise exception 'alta sin declaración';
  exception when raise_exception then if sqlerrm<>'Acepta las condiciones de la beta' then raise; end if;
  end;
  begin
    insert into auth.users(id,email,raw_user_meta_data) values(b,address,meta-'invitation');
    raise exception 'alta sin código';
  exception when raise_exception then if sqlerrm<>'Invitación no válida' then raise; end if;
  end;
  begin
    insert into auth.users(id,email,raw_user_meta_data) values(b,'otro-'||address,meta);
    raise exception 'correo equivocado';
  exception when raise_exception then if sqlerrm<>'Invitación no válida' then raise; end if;
  end;
  insert into auth.users(id,email,raw_user_meta_data) values(b,address,meta);
  assert (select raw_user_meta_data=jsonb_build_object('username','beta') from auth.users where id=b);
  assert public.check_beta_signup(address,c,'alias')='invalid';
  perform set_config('request.jwt.claim.sub',b::text,true);
  execute 'set local role authenticated';
  assert public.my_privacy_status()='active';
  begin
    perform public.manage_beta_invitation(address,false);
    raise exception 'usuario sin rol';
  exception when insufficient_privilege then null;
  end;
  insert into public.profiles(user_id,username) values(b,'qa_'||left(replace(b::text,'-',''),14));
  assert not (select is_public from public.profiles where user_id=b);
  update public.profiles set is_public=true where user_id=b;
  execute 'reset role';
  perform set_config('request.jwt.claim.sub','',true);
  execute 'set local role anon';
  assert not exists(select 1 from public.profiles where user_id=b);
  assert not exists(select 1 from public.profile_identities where user_id=b);
  assert not exists(select 1 from public.community_rating_counts('book',b));
  execute 'reset role';
  perform set_config('request.jwt.claim.sub',b::text,true);
  execute 'set local role authenticated';
  v:=public.export_my_data();
  assert v->'account'->>'id'=b::text and jsonb_array_length(v->'profiles')=1;
  assert v->'privacy'->>'terms_version'='2026-12-15' and not (v::text like '%'||c||'%');
  assert not has_any_column_privilege('authenticated','private.beta_invitations','select,update,insert');
  assert not has_function_privilege('anon','public.manage_beta_invitation(text,boolean)','execute');
  perform public.request_my_erasure();
  perform public.request_my_erasure();
  assert public.my_privacy_status()='erasure';
  assert not (select is_public from public.profiles where user_id=b);
  execute 'reset role';
  assert public.erasure_preflight(b)->>'requested' is not null;
  assert public.erasure_preflight(b)->>'clubs'='false';
  insert into public.clubs(slug,name,owner_id,visibility)
    values('qa-'||left(b::text,8),'Ensayo de baja',b,'private');
  assert public.erasure_preflight(b)->>'clubs'='true';
  begin
    delete from auth.users where id=b;
    raise exception 'Se esperaba un impedimento por propiedad del club';
  exception when foreign_key_violation then null;
  end;
  delete from public.clubs where owner_id=b and slug='qa-'||left(b::text,8);
  assert public.erasure_preflight(b)->>'clubs'='false';
  delete from auth.users where id=b;
  assert not exists(select 1 from private.account_privacy where user_id=b);
  assert exists(select 1 from public.profiles where user_id=a);
end $test$;
select 'OK' as checks;
rollback;
```

## Ampliación del 15 de diciembre de 2026

Antes de la aplicación definitiva en desarrollo se ensayó la migración con un club privado sintético. La comprobación
administrativa detectó la propiedad, la clave externa impidió eliminar la cuenta y,
al retirar solo el club de prueba, el borrado directo en la transacción eliminó el perfil y
la declaración del titular y preservó la segunda cuenta. Se revirtió todo. No se llamó a
la API administrativa de borrado y no se tocó Storage real. Docker local estaba detenido.

Las 46 pruebas seleccionadas de privacidad, Storage y audio comprueban entre otras cosas
filtros por autor, paginación, acceso revocado y respuestas sin caché. Los dobles de prueba
no cubren transferencias de archivos reales a un dispositivo Android.

## Validación antes de publicar

1. Confirmar contacto, acuerdos, transferencias, licencias y plazos reales. Revisar la lectura indirecta por enlaces, imágenes, clubes y otras API. La beta limita el registro a adultos conocidos. La declaración al registrarse no verifica documentos.
2. Se probó el alta sin confirmación por correo. Ensayar la variante con confirmación, recuperación y enlaces de invitación. e2e/signup.spec.ts emite el código con la credencial administrativa de QA. Las altas sintéticas de Playwright usan e2e/support/beta.ts. Queda validar la suite completa y repetir la pérdida de acceso con descargas reales en navegador.
3. Probar el circuito de descarga con cuentas grandes, copias multimedia y borrado en Storage y Auth. La solicitud no equivale a la supresión. Comprobar plazos, respuestas y retirada de la solicitud con administración. El JSON no sustituye la respuesta integral de acceso.
4. Validar en Android con sesión las descargas, cachés locales, recepción push, enlaces externos y baja. Comprobar que ninguna interfaz registra de nuevo un dispositivo de una cuenta en baja.
5. Programar despliegue coordinado tras prueba con copia aislada. Respaldar preferencias y visibilidad, avisar a usuarios y medir tiempo de bloqueo de tablas. La migración reinicia todas las cuentas a privadas y desactiva publicaciones automáticas incluso si se habían activado expresamente. No borra publicaciones o seguidores. El código requiere las nuevas RPC. No publicar la interfaz aisladamente. Una reversión debe preservar elecciones y declaraciones posteriores, nunca reabrir perfiles en bloque.
