import { existsSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { parseEnv } from "node:util";

export function readAdConfig(runtime) {
  const path = join(runtime, "ad.env");
  if (!existsSync(path)) return {};
  const config = parseEnv(readFileSync(path, "utf8"));
  return Object.fromEntries(
    ["AD_ENABLED", "AD_API_URL", "AD_CIPHER", "AD_AES_KEY", "AD_AES_IV", "AD_ALLOW_HTTP_FINESA"]
      .filter((key) => config[key] !== undefined)
      .map((key) => [key, config[key]]),
  );
}
