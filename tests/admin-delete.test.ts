import { describe, expect, it } from "vitest";
import { readFileSync } from "node:fs";
import { deleteAccountRemote } from "@/lib/admin";
describe("excluir paciente/profissional no admin", () => {
  it("chama RPC com tipo, id e justificativa", async () => {
    const calls: unknown[] = [];
    const sb = { rpc: async (fn: string, args: unknown) => { calls.push([fn, args]); return { error: null }; } };
    expect(await deleteAccountRemote(sb as never, "patient", "id-1", "teste duplicado")).toEqual({ ok: true });
    expect(calls).toEqual([["admin_delete_account", { p_kind: "patient", p_id: "id-1", p_reason: "teste duplicado" }]]);
  });
  it("propaga bloqueio de histórico do banco", async () => {
    const sb = { rpc: async () => ({ error: { message: "exclusão bloqueada: existem 2 consulta(s)" } }) };
    expect(await deleteAccountRemote(sb as never, "professional", "id-2", "x")).toEqual({ ok: false, error: "exclusão bloqueada: existem 2 consulta(s)" });
  });
  it("migration exige superadmin, justificativa, auditoria e bloqueia histórico", () => {
    const sql = readFileSync("supabase/migrations/20261225082000_admin_excluir_paciente_profissional.sql", "utf8");
    expect(sql).toContain("admin_require('users:delete')");
    expect(sql).toContain("justificativa obrigatória");
    expect(sql).toContain("admin_audit");
    expect(sql).toContain("exclusão bloqueada");
    expect(sql).toContain("delete from auth.users");
  });
});
