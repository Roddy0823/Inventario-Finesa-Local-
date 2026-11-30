import { after, test } from "node:test";
import assert from "node:assert/strict";
import { mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { dirname, join, resolve } from "node:path";
import { tmpdir } from "node:os";
import { readAdConfig } from "./ad-config.mjs";

const fixtures = mkdtempSync(join(tmpdir(), "finesa-ad-test-"));
after(() => {
  if (dirname(resolve(fixtures)) !== resolve(tmpdir()))
    throw new Error("Ruta de limpieza inesperada");
  rmSync(fixtures, { recursive: true, force: true });
});
test("AD es opcional y solo carga las variables permitidas sin transformar claves", () => {
  assert.deepEqual(readAdConfig(fixtures), {});
  writeFileSync(
    join(fixtures, "ad.env"),
    'AD_ENABLED=true\nAD_ALLOW_HTTP_FINESA=true\nAD_API_URL="https://ad.test/userinfo"\nAD_CIPHER="AES/CBC/PKCS5Padding"\nAD_AES_KEY=" key#with spaces "\nAD_AES_IV="0123456789abcdef"\nSUPABASE_URL=https://untrusted.test\nNODE_OPTIONS=unsafe\n',
  );
  assert.deepEqual(readAdConfig(fixtures), {
    AD_ENABLED: "true",
    AD_ALLOW_HTTP_FINESA: "true",
    AD_API_URL: "https://ad.test/userinfo",
    AD_CIPHER: "AES/CBC/PKCS5Padding",
    AD_AES_KEY: " key#with spaces ",
    AD_AES_IV: "0123456789abcdef",
  });
});
