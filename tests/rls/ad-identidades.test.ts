import { afterAll, beforeAll, describe, expect, it } from "vitest";
import type { PGlite } from "@electric-sql/pglite";
import { createTestDatabase, withServiceRole, withUser } from "../helpers/pglite";
import { asignarRol, crearUsuario } from "../helpers/fixtures";

const ADMIN = "a0000000-0000-4000-8000-000000000001";
const AUX = "a0000000-0000-4000-8000-000000000002";
let db: PGlite;
beforeAll(async () => {
  db = await createTestDatabase();
  await crearUsuario(db, ADMIN, "admin@finesa.test", "Admin");
  await asignarRol(db, ADMIN, "admin");
  await crearUsuario(db, AUX, "aux@finesa.test", "Auxiliar");
  await asignarRol(db, AUX, "auxiliar", ADMIN);
  await withServiceRole(db, () =>
    db.query("insert into public.ad_identidades (usuario_ad, user_id) values ('auxiliar', $1)", [
      AUX,
    ]),
  );
});
afterAll(async () => {
  await db?.close();
});

describe("Vinculación AD protegida en Postgres", () => {
  it.each([ADMIN, AUX])(
    "un usuario autenticado no puede leer ni modificar vinculaciones: %s",
    async (id) => {
      await withUser(db, id, async () => {
        for (const sql of [
          "select * from public.ad_identidades",
          "update public.ad_identidades set user_id = 'a0000000-0000-4000-8000-000000000001'",
          "delete from public.ad_identidades",
          "insert into public.ad_identidades (usuario_ad, user_id) values ('intruso', 'a0000000-0000-4000-8000-000000000001')",
        ])
          await expect(db.exec(sql)).rejects.toThrow(/permission denied/);
      });
    },
  );
  it("anon no tiene permisos y la tabla tiene RLS sin políticas públicas", async () => {
    const result = await db.query<{
      readable: boolean;
      writable: boolean;
      rls: boolean;
      policies: number;
    }>(`
      select has_table_privilege('anon', 'public.ad_identidades', 'SELECT') as readable,
             has_table_privilege('anon', 'public.ad_identidades', 'INSERT') as writable,
             relrowsecurity as rls,
             (select count(*)::int from pg_policies where tablename = 'ad_identidades' and permissive = 'PERMISSIVE') as policies
      from pg_class where oid = 'public.ad_identidades'::regclass`);
    expect(result.rows[0]).toEqual({ readable: false, writable: false, rls: true, policies: 0 });
  });
  it("rechaza identidades ambiguas, duplicadas o sin cuenta existente", async () => {
    await expect(
      db.query("insert into public.ad_identidades (usuario_ad, user_id) values ('Auxiliar', $1)", [
        ADMIN,
      ]),
    ).rejects.toThrow(/check constraint/);
    await expect(
      db.query("insert into public.ad_identidades (usuario_ad, user_id) values ('alias', $1)", [
        AUX,
      ]),
    ).rejects.toThrow(/unique constraint/);
    await expect(
      db.query("insert into public.ad_identidades (usuario_ad, user_id) values ('auxiliar', $1)", [
        ADMIN,
      ]),
    ).rejects.toThrow(/unique constraint/);
    await expect(
      db.exec(
        "insert into public.ad_identidades (usuario_ad, user_id) values ('ausente', 'a0000000-0000-4000-8000-000000000099')",
      ),
    ).rejects.toThrow(/foreign key constraint/);
  });
  it("la vinculación conserva rol y ecosistema y puede desactivarse desde el servidor", async () => {
    const roles = await db.query(
      "select role, owner_id from public.user_roles where user_id = $1",
      [AUX],
    );
    expect(roles.rows).toEqual([{ role: "auxiliar", owner_id: ADMIN }]);
    await withServiceRole(db, async () => {
      await db.query("update public.ad_identidades set activo = false where user_id = $1", [AUX]);
      const bindings = await db.query(
        "select user_id from public.ad_identidades where usuario_ad = 'auxiliar' and activo = true",
      );
      expect(bindings.rows).toEqual([]);
    });
  });
});
