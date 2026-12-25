// Saída da conta dos três perfis (paciente, médico e Superadministradora).
//
// Correção do travamento em "Conferindo seu acesso…": antes o botão Sair
// fazia router.replace(login) seguido de router.refresh(), e o AuthGuard
// também reagia ao evento SIGNED_OUT com outro router.replace. O refresh
// cancelava a navegação, a tela protegida continuava montada com
// allowed=false e nenhuma revalidação acontecia — guard travado para sempre.
//
// Agora a saída termina sempre com navegação direta (window.location.replace)
// para a tela de login do perfil. Isso desmonta a área protegida de verdade,
// limpa o histórico (voltar não reabre o painel) e não depende do roteador
// interno. Se a revogação global travar na rede, o timeout cai para a saída
// local, que limpa os cookies deste navegador; em nenhum caso o usuário
// fica preso na tela de conferência.

export type SignOutClient = {
  auth: {
    signOut: (options: { scope: "global" | "local" }) =>
      Promise<{ error: unknown }>;
  };
};

export type PerformSignOutOptions = {
  client: SignOutClient | null;
  /** Tela de login do perfil: /entrar (clínico) ou /admin/entrar (admin). */
  loginPath: string;
  /** Limpa o usuário guardado localmente (store). */
  clearLocalUser: () => void;
  /** Navegação final; injetável para teste. Padrão: location.replace. */
  navigate?: (path: string) => void;
  /** Tempo máximo esperando cada tentativa de signOut. */
  timeoutMs?: number;
};

const DEFAULT_TIMEOUT_MS = 4000;

function withTimeout<T>(promise: Promise<T>, timeoutMs: number): Promise<T> {
  return new Promise<T>((resolve, reject) => {
    const timer = setTimeout(
      () => reject(new Error("signOut demorou demais")),
      timeoutMs,
    );
    promise.then(
      (value) => { clearTimeout(timer); resolve(value); },
      (error) => { clearTimeout(timer); reject(error); },
    );
  });
}

export async function performSignOut({
  client,
  loginPath,
  clearLocalUser,
  navigate = (path) => window.location.replace(path),
  timeoutMs = DEFAULT_TIMEOUT_MS,
}: PerformSignOutOptions): Promise<void> {
  try {
    if (client) {
      // Global revoga os refresh tokens da conta em todos os aparelhos.
      let failed = false;
      try {
        const { error } = await withTimeout(
          client.auth.signOut({ scope: "global" }),
          timeoutMs,
        );
        failed = Boolean(error);
      } catch {
        failed = true;
      }
      if (failed) {
        // Segunda tentativa: só limpa a sessão deste navegador. Mesmo se
        // ela também falhar, a navegação abaixo acontece do mesmo jeito.
        try {
          await withTimeout(client.auth.signOut({ scope: "local" }), timeoutMs);
        } catch {
          // Sem sessão local para limpar ou rede fora: segue para o login.
        }
      }
    }
  } finally {
    clearLocalUser();
    navigate(loginPath);
  }
}
