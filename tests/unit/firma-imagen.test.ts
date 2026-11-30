import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { prepararImagenFirma } from "@/lib/firma-imagen";

describe("carga de imagen de firma", () => {
  const drawImage = vi.fn();
  const revoke = vi.fn();
  let ancho = 600;
  let alto = 180;
  let fallaLectura = false;

  beforeEach(() => {
    ancho = 600;
    alto = 180;
    fallaLectura = false;
    vi.stubGlobal("URL", {
      createObjectURL: vi.fn(() => "blob:imagen"),
      revokeObjectURL: revoke,
    });
    vi.stubGlobal(
      "Image",
      class {
        naturalWidth = ancho;
        naturalHeight = alto;
        onload: (() => void) | null = null;
        onerror: (() => void) | null = null;
        set src(_value: string) {
          queueMicrotask(() => (fallaLectura ? this.onerror?.() : this.onload?.()));
        }
      },
    );
    vi.stubGlobal("document", {
      createElement: vi.fn(() => ({
        width: 0,
        height: 0,
        getContext: () => ({ drawImage }),
        toDataURL: () => "data:image/png;base64,AAAA",
      })),
    });
    drawImage.mockClear();
    revoke.mockClear();
  });
  afterEach(() => vi.unstubAllGlobals());

  const archivo = (type: string, size = 1024) => ({ type, size }) as File;

  it.each(["image/png", "image/jpeg"])(
    "normaliza %s a PNG y libera el archivo temporal",
    async (type) => {
      await expect(prepararImagenFirma(archivo(type))).resolves.toBe("data:image/png;base64,AAAA");
      expect(drawImage).toHaveBeenCalledOnce();
      expect(revoke).toHaveBeenCalledWith("blob:imagen");
    },
  );

  it("rechaza formatos y archivos demasiado grandes", async () => {
    await expect(prepararImagenFirma(archivo("application/pdf"))).rejects.toThrow(/PNG o JPG/);
    await expect(prepararImagenFirma(archivo("image/png", 8_000_001))).rejects.toThrow(/8 MB/);
    expect(drawImage).not.toHaveBeenCalled();
  });

  it("rechaza dimensiones abusivas y archivos que no se decodifican", async () => {
    ancho = 5000;
    await expect(prepararImagenFirma(archivo("image/png"))).rejects.toThrow(/4096/);
    expect(revoke).toHaveBeenCalledOnce();
    ancho = 600;
    fallaLectura = true;
    await expect(prepararImagenFirma(archivo("image/jpeg"))).rejects.toThrow(/No se pudo leer/);
    expect(revoke).toHaveBeenCalledTimes(2);
  });
});
