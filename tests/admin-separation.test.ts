import { existsSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";

const read = (path: string) => readFileSync(join(process.cwd(), path), "utf8");

describe("painel administrativo separado da telemedicina", () => {
  it("admin tem raiz própria, só admin, sem ECG/cabeçalho/rodapé/plantão", () => {
    const layout = read("src/app/(admin)/layout.tsx");
    const panelLayout = read("src/app/(admin)/(painel)/layout.tsx");
    expect(layout).toContain("<html");
    expect(panelLayout).toContain('roles={["admin"]}');
    expect(panelLayout).toContain("AdminShell");
    for (const forbidden of ["EcgBackground", "Header", "Footer", "ShiftProvider", "ShiftPanel"]) {
      expect(layout).not.toContain(forbidden);
    }
    expect(existsSync(join(process.cwd(), "src/app/(admin)/(painel)/admin/page.tsx"))).toBe(true);
    expect(existsSync(join(process.cwd(), "src/app/(admin)/admin/entrar/page.tsx"))).toBe(true);
    expect(read("src/app/(admin)/admin/entrar/page.tsx")).toContain('audience="admin"');
    expect(read("src/app/(telemedicina)/entrar/page.tsx")).toContain('audience="clinical"');
    // Sair do admin vai direto ao login administrativo (constante de rota,
    // navegação direta via performSignOut — sem travar no guard).
    expect(read("src/components/AdminShell.tsx")).toContain("ADMIN_LOGIN_PATH");
    expect(read("src/components/AdminShell.tsx")).toContain("performSignOut");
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
