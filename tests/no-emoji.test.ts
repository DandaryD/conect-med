// Regressão: nenhum emoji na interface do Connect Med (pedido de Sudo).
// Ícones são SVG via src/components/Icon.tsx; texto é texto limpo.
import { readdirSync, readFileSync, statSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";

const EMOJI = /[\u{1F000}-\u{1FAFF}\u2600-\u27BF\uFE0F\u2B00-\u2BFF]/u;

function files(dir: string): string[] {
  return readdirSync(dir).flatMap((name) => {
    const path = join(dir, name);
    return statSync(path).isDirectory() ? files(path) : [path];
  });
}

describe("sem emojis no sistema", () => {
  it("nenhum arquivo de src/ contém emoji", () => {
    const offenders = files(join(process.cwd(), "src"))
      .filter((f) => /\.(ts|tsx|css)$/.test(f))
      .filter((f) => EMOJI.test(readFileSync(f, "utf8")));
    expect(offenders).toEqual([]);
  });
});
