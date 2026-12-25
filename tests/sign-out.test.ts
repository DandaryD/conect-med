import { describe, expect, it, vi } from "vitest";
import { performSignOut, type SignOutClient } from "@/lib/sign-out";

// Regressão: sair do perfil travava em "Conferindo seu acesso…" porque o
// logout usava router.replace + router.refresh brigando com o AuthGuard.
// A saída tem que terminar sempre na tela de login do perfil, mesmo com
// erro ou travamento de rede na revogação da sessão.

function clientWith(
  impl: (scope: "global" | "local") => Promise<{ error: unknown }>,
): SignOutClient {
  return { auth: { signOut: ({ scope }) => impl(scope) } };
}

describe("performSignOut", () => {
  it("revoga global e vai direto ao login clínico", async () => {
    const scopes: string[] = [];
    const navigate = vi.fn();
    const clearLocalUser = vi.fn();
    await performSignOut({
      client: clientWith(async (scope) => { scopes.push(scope); return { error: null }; }),
      loginPath: "/entrar",
      clearLocalUser,
      navigate,
    });
    expect(scopes).toEqual(["global"]);
    expect(clearLocalUser).toHaveBeenCalledOnce();
    expect(navigate).toHaveBeenCalledWith("/entrar");
  });

  it("admin sai para /admin/entrar", async () => {
    const navigate = vi.fn();
    await performSignOut({
      client: clientWith(async () => ({ error: null })),
      loginPath: "/admin/entrar",
      clearLocalUser: vi.fn(),
      navigate,
    });
    expect(navigate).toHaveBeenCalledWith("/admin/entrar");
  });

  it("erro na revogação global cai para local e ainda navega", async () => {
    const scopes: string[] = [];
    const navigate = vi.fn();
    await performSignOut({
      client: clientWith(async (scope) => {
        scopes.push(scope);
        return { error: scope === "global" ? new Error("rede") : null };
      }),
      loginPath: "/entrar",
      clearLocalUser: vi.fn(),
      navigate,
    });
    expect(scopes).toEqual(["global", "local"]);
    expect(navigate).toHaveBeenCalledWith("/entrar");
  });

  it("revogação travada na rede não prende o usuário: timeout e navega", async () => {
    const navigate = vi.fn();
    await performSignOut({
      client: clientWith(() => new Promise(() => {})),
      loginPath: "/admin/entrar",
      clearLocalUser: vi.fn(),
      navigate,
      timeoutMs: 20,
    });
    expect(navigate).toHaveBeenCalledWith("/admin/entrar");
  });

  it("sem cliente configurado, limpa e navega mesmo assim", async () => {
    const navigate = vi.fn();
    const clearLocalUser = vi.fn();
    await performSignOut({
      client: null,
      loginPath: "/entrar",
      clearLocalUser,
      navigate,
    });
    expect(clearLocalUser).toHaveBeenCalledOnce();
    expect(navigate).toHaveBeenCalledWith("/entrar");
  });
});
