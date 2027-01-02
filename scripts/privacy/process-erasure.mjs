// Solo desde un equipo administrativo. Nunca se llama desde la web.
export async function processErasure(client, host, id, confirmation) {
  if (!/^[\da-f]{8}-(?:[\da-f]{4}-){3}[\da-f]{12}$/.test(id ?? "")) {
    throw Error("Indica el UUID de Administración en minúsculas.");
  }
  const check = async () => {
    const { data, error } = await client.rpc("erasure_preflight", { p_account: id });
    if (error) throw Error("No se pudo consultar la solicitud.");
    if (!data?.requested) throw Error("No consta una baja pendiente.");
    const blockers = ["privileged", "clubs", "files"].filter(key => data[key] !== false);
    if (blockers.length) throw Error("Revisión necesaria · " + blockers.join(", "));
    return [host, id, data.requested].join("/");
  };
  const expected = await check();
  if (!confirmation) return "Simulación sin borrado. Tras la revisión manual, confirma con " + expected;
  if (confirmation !== expected) throw Error("Proyecto, cuenta o fecha incorrectos.");
  const { data, error } = await client.auth.admin.getUserById(id);
  if (error || data?.user?.id !== id) throw Error("No se pudo verificar la cuenta.");
  if ((await check()) !== expected) throw Error("La solicitud ha cambiado.");
  const result = await client.auth.admin.deleteUser(id, false);
  if (result.error) throw Error("Auth no confirmó el borrado. Revisa dependencias antes de reintentar.");
  const after = await client.auth.admin.getUserById(id);
  if (after.error?.code !== "user_not_found") throw Error("Comprueba manualmente el resultado en Auth.");
  return "Cuenta eliminada en Auth. Completa la verificación de residuos y comunica el resultado.";
}
