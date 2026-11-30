import { beforeEach, describe, expect, it, vi } from "vitest";
import { crearSupabaseMock, type SupabaseMock } from "../helpers/supabase-mock";
import { crearPng, pngDataUrl } from "../helpers/png";

const h = vi.hoisted(() => ({
  admin: null as unknown as { client: Record<string, unknown> },
  authenticate: vi.fn(),
  audit: vi.fn(),
  secure: true,
  available: true,
  currentBinding: "juaespva",
}));

vi.mock("@/integrations/supabase/client.server", () => ({
  supabaseAdmin: new Proxy({}, { get: (_t, p) => h.admin.client[p as string] }),
}));
vi.mock("@/lib/ad-client.server", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@/lib/ad-client.server")>()),
  accesoADDisponible: () => h.available,
  autenticarAD: h.authenticate,
}));
vi.mock("@/lib/ad-transport.server", () => ({ transporteADSeguro: () => h.secure }));
vi.mock("@/lib/firmas.server", () => ({
  clientIp: () => "127.0.0.1",
  registrarAuditoria: h.audit,
}));
vi.mock("@tanstack/react-start/server", () => ({
  getRequest: () => new Request("http://localhost:8080"),
}));

import { actualizarNombre, borrarMiFirma, guardarMiFirma } from "@/lib/ajustes.functions";

const ID = "a0000000-0000-4000-8000-000000000001";
let admin: SupabaseMock;
const context = () => ({
  userId: ID,
  supabase: crearSupabaseMock({
    onRpc: (name) => (name === "is_staff" ? { data: true } : undefined),
  }).client,
});
const call = (fn: unknown, data: unknown) =>
  (fn as (opts: unknown) => Promise<Record<string, unknown>>)({ data, context: context() });

beforeEach(() => {
  vi.clearAllMocks();
  h.secure = true;
  h.available = true;
  h.currentBinding = "juaespva";
  admin = crearSupabaseMock({
    onQuery: (q) =>
      q.table === "ad_identidades"
        ? { data: h.currentBinding ? { usuario_ad: h.currentBinding } : null }
        : undefined,
  });
  h.admin = admin as unknown as typeof h.admin;
});

describe("confirmación corporativa de firma", () => {
  it("rechaza la clave de otra cuenta sin modificar la firma", async () => {
    const r = await call(borrarMiFirma, {
      credenciales: { usuarioAD: "rodholca", passwordAD: "clave-de-prueba" },
    });
    expect(r).toHaveProperty("error");
    expect(h.authenticate).not.toHaveBeenCalled();
    expect(admin.find("profiles", "update")).toHaveLength(0);
  });

  it("rechaza una contraseña AD inválida y audita el intento", async () => {
    h.authenticate.mockRejectedValueOnce(new Error("AD rechazó"));
    const r = await call(borrarMiFirma, {
      credenciales: { usuarioAD: "JUAESPVA", passwordAD: "clave-de-prueba" },
    });
    expect(r).toHaveProperty("error");
    expect(h.authenticate).toHaveBeenCalledWith("juaespva", "clave-de-prueba");
    expect(h.audit).toHaveBeenCalledWith(
      expect.anything(),
      ID,
      "sesion",
      "REAUTH_FALLIDA",
      ID,
      expect.stringContaining("AD"),
    );
    expect(admin.find("profiles", "update")).toHaveLength(0);
  });

  it("desvincula la firma solo tras confirmar la propia cuenta AD", async () => {
    const r = await call(borrarMiFirma, {
      credenciales: { usuarioAD: "JUAESPVA", passwordAD: "clave-de-prueba" },
    });
    expect(r).toEqual({ ok: true });
    expect(h.authenticate).toHaveBeenCalledWith("juaespva", "clave-de-prueba");
    expect(admin.find("profiles", "update")[0]?.payload).toEqual({ firma_path: null });
  });

  it("guarda la firma solo tras confirmar la propia cuenta AD", async () => {
    const r = await call(guardarMiFirma, {
      firma: pngDataUrl(crearPng()),
      credenciales: { usuarioAD: "JUAESPVA", passwordAD: "clave-de-prueba" },
    });
    expect(r).toEqual({ ok: true });
    expect(h.authenticate).toHaveBeenCalledWith("juaespva", "clave-de-prueba");
    expect(admin.storageUpload).toHaveBeenCalledOnce();
    expect(admin.find("profiles", "update")[0]?.payload).toEqual({
      firma_path: expect.stringContaining(`firmas-usuarios/${ID}-`),
    });
  });

  it("bloquea el nombre también para clientes que conservan la pantalla anterior", async () => {
    const r = await call(actualizarNombre, { nombre: "Otro nombre" });
    expect(r).toEqual({ error: "El nombre completo no se puede modificar por trazabilidad." });
    expect(admin.find("profiles", "update")).toHaveLength(0);
  });
});
