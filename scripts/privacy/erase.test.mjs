import { test } from "node:test";
import assert from "node:assert/strict";
import { processErasure } from "./process-erasure.mjs";

const id = "00000000-0000-4000-8000-000000000001";
const host = "example.invalid";
const clean = { requested: "fecha", files: false, clubs: false, privileged: false };
function fixture(data) {
  const deletions = [];
  return {
    deletions,
    rpc: async () => ({ data }),
    auth: { admin: {
      getUserById: async () => deletions.length ? { error: { code: "user_not_found" } } : { data: { user: { id } } },
      deleteUser: async (...args) => { deletions.push(args); return {}; },
    } },
  };
}

test("por defecto simula y una confirmación ajena no borra", async () => {
  const client = fixture(clean);
  assert.match(await processErasure(client, host, id), /Simulación/);
  await assert.rejects(processErasure(client, host, id, "otro"));
  assert.deepEqual(client.deletions, []);
});

test("sin petición, con archivos, privilegios o clubes detiene la baja", async () => {
  for (const data of [null, {}, ...["files", "clubs", "privileged"].map(key => ({ ...clean, [key]: true }))]) {
    const client = fixture(data);
    await assert.rejects(processErasure(client, host, id, host + "/" + id + "/fecha"));
    assert.deepEqual(client.deletions, []);
  }
});

test("con confirmación completa solicita borrado definitivo y verifica Auth", async () => {
  const client = fixture(clean);
  await processErasure(client, host, id, host + "/" + id + "/fecha");
  assert.deepEqual(client.deletions, [[id, false]]);
});
