import { describe, expect, it } from "vitest";
import { transporteADSeguro } from "@/lib/ad-transport.server";
function request(
  url: string,
  peer: string,
  headers: Record<string, string> = {},
  encrypted = false,
) {
  return Object.assign(new Request(url, { headers }), {
    runtime: { node: { req: { socket: { remoteAddress: peer, encrypted } } } },
  });
}
describe("Transporte de credenciales AD", () => {
  it("permite localhost directo y TLS real", () => {
    expect(transporteADSeguro(request("http://localhost:8080", "127.0.0.1"))).toBe(true);
    expect(transporteADSeguro(request("http://localhost:8080", "::1"))).toBe(true);
    expect(transporteADSeguro(request("https://inventario.test", "172.18.150.1", {}, true))).toBe(
      true,
    );
  });
  it("rechaza HTTP de la LAN incluso con Host o cabeceras proxy falsificados", () => {
    expect(transporteADSeguro(request("http://172.18.150.154:8080", "172.18.150.1"))).toBe(false);
    expect(
      transporteADSeguro(
        request("https://inventario.test", "172.18.150.1", { "x-forwarded-proto": "https" }),
      ),
    ).toBe(false);
    expect(transporteADSeguro(request("http://localhost:8080", "172.18.150.1"))).toBe(false);
  });
  it("solo admite terminación TLS por un proxy en loopback con origen HTTPS", () => {
    expect(
      transporteADSeguro(
        request("http://inventario.test", "127.0.0.1", {
          origin: "https://inventario.test",
          "x-forwarded-proto": "https",
        }),
      ),
    ).toBe(true);
    expect(
      transporteADSeguro(
        request("http://inventario.test", "127.0.0.1", {
          origin: "http://inventario.test",
          "x-forwarded-proto": "https",
        }),
      ),
    ).toBe(false);
    expect(
      transporteADSeguro(
        request("http://localhost:8080", "127.0.0.1", { origin: "http://inventario.test" }),
      ),
    ).toBe(false);
  });
  it("rechaza conexiones sin contexto de transporte", () => {
    expect(transporteADSeguro(new Request("https://inventario.test"))).toBe(false);
  });
});
