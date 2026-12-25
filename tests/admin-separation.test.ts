import { existsSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";

const read = (path: string) => readFileSync(join(process.cwd(), path), "utf8");

describe("painel administrativo separado da telemedicina", () => {
  it("admin tem raiz própria, só admin, sem ECG/cabeçalho/rodapé/plantão", () => {
    const layout = read("src/app/(admin)/layout.tsx");
    expect(layout).toContain("<html");
    expect(layout).toContain('roles={["admin"]}');
    expect(layout).toContain("AdminShell");
    for (const forbidden of ["EcgBackground", "Header", "Footer", "ShiftProvider", "ShiftPanel"]) {
      expect(layout).not.toContain(forbidden);
    }
    expect(existsSync(join(process.cwd(), "src/app/(admin)/admin/page.tsx"))).toBe(true);
    expect(existsSync(join(process.cwd(), "src/app/layout.tsx"))).toBe(false);
  });

  it("telemedicina mantém sua raiz com ECG, cabeçalho, rodapé e plantão", () => {
    const layout = read("src/app/(telemedicina)/layout.tsx");
    for (const expected of ["EcgBackground", "<Header />", "<Footer />", "ShiftProvider", "<ShiftPanel />"]) {
      expect(layout).toContain(expected);
    }
    expect(layout).not.toContain("AdminShell");
  });
});
