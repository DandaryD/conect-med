"use client";
import { specialtyById } from "@/lib/data";
import { notify, updateState, useDemoState } from "@/lib/store";
import { formatBRL, formatDateBR, splitPayment, STATUS_LABEL } from "@/lib/utils";

// Painel administrativo: aprovar profissionais, acompanhar consultas e financeiro.
export default function Admin() {
  const state = useDemoState();
  const pending = state.professionals.filter((p) => !p.approved);
  const paid = state.payments.filter((p) => p.status === "paid");
  const gross = paid.reduce((s, p) => s + p.amountCents, 0);
  const fees = paid.reduce((s, p) => s + splitPayment(p.amountCents).platformFeeCents, 0);

  function setApproval(id: string, approved: boolean, name: string) {
    updateState((s) => ({ ...s, professionals: s.professionals.map((p) => p.id === id ? { ...p, approved } : p) }));
    notify(approved ? "Profissional aprovado ✅" : "Profissional suspenso", `${name} ${approved ? "já aparece para agendamento" : "foi removido da vitrine"}.`, "/admin");
  }

  return (
    <div className="py-12">
      <h1 className="text-3xl font-extrabold">Administração</h1>
      <p className="text-slate-600 mt-1">Aprovações, consultas e financeiro do conect.MED.</p>

      <div className="grid sm:grid-cols-2 lg:grid-cols-4 gap-4 mt-8">
        {[
          ["Profissionais", String(state.professionals.length)],
          ["Aguardando aprovação", String(pending.length)],
          ["Consultas", String(state.appointments.length)],
          ["Receita bruta (demo)", formatBRL(gross)],
        ].map(([label, value]) => (
          <div key={label} className="card !p-5"><p className="text-sm text-slate-500">{label}</p><p className="font-display text-2xl font-extrabold text-brand mt-1">{value}</p></div>
        ))}
      </div>

      <h2 className="text-xl font-extrabold mt-10">Profissionais aguardando aprovação ({pending.length})</h2>
      <div className="grid gap-3 mt-4">
        {pending.map((p) => (
          <article key={p.id} className="card !p-5 flex flex-wrap items-center gap-4">
            <div className="flex-1 min-w-52">
              <strong>{p.name}</strong>
              <p className="text-sm text-slate-600">{specialtyById(p.specialtyId)?.name} · {p.council} · {formatBRL(p.priceCents)}/consulta</p>
            </div>
            <button className="btn !py-2.5 text-sm" onClick={() => setApproval(p.id, true, p.name)}>✓ Aprovar</button>
          </article>
        ))}
        {pending.length === 0 && <div className="card text-slate-600">Nenhum profissional aguardando. Cadastre um em <a className="text-brand font-semibold" href="/cadastrar">/cadastrar</a> para testar o fluxo.</div>}
      </div>

      <h2 className="text-xl font-extrabold mt-10">Todos os profissionais</h2>
      <div className="card !p-0 overflow-x-auto mt-4">
        <table className="w-full text-sm min-w-[640px]">
          <thead><tr className="text-left text-slate-500 border-b border-violet-100">
            <th className="p-4">Nome</th><th className="p-4">Especialidade</th><th className="p-4">Registro</th><th className="p-4">Preço</th><th className="p-4">Status</th><th className="p-4">Ação</th>
          </tr></thead>
          <tbody>
            {state.professionals.map((p) => (
              <tr key={p.id} className="border-b border-violet-50 last:border-0">
                <td className="p-4 font-semibold">{p.name} {p.online && <span className="text-emerald-500">●</span>}</td>
                <td className="p-4">{specialtyById(p.specialtyId)?.name}</td>
                <td className="p-4">{p.council}</td>
                <td className="p-4">{formatBRL(p.priceCents)}</td>
                <td className="p-4"><span className={`chip ${p.approved ? "!bg-emerald-100 !text-emerald-800" : "!bg-amber-100 !text-amber-800"}`}>{p.approved ? "Aprovado" : "Pendente"}</span></td>
                <td className="p-4"><button className="text-brand font-semibold cursor-pointer" onClick={() => setApproval(p.id, !p.approved, p.name)}>{p.approved ? "Suspender" : "Aprovar"}</button></td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>

      <div className="grid lg:grid-cols-2 gap-6 mt-10 items-start">
        <section>
          <h2 className="text-xl font-extrabold">Consultas recentes</h2>
          <div className="grid gap-3 mt-4">
            {state.appointments.slice(0, 8).map((a) => (
              <article key={a.id} className="card !p-4 text-sm flex items-center gap-3">
                <div className="flex-1 min-w-0">
                  <strong>{a.patientName}</strong> → {state.professionals.find((p) => p.id === a.professionalId)?.name}
                  <p className="text-slate-600">{specialtyById(a.specialtyId)?.name} · {formatDateBR(a.date)} às {a.time}</p>
                </div>
                <span className="chip">{STATUS_LABEL[a.status]}</span>
              </article>
            ))}
          </div>
        </section>
        <section>
          <h2 className="text-xl font-extrabold">Financeiro</h2>
          <div className="card mt-4">
            <dl className="grid gap-2.5 text-sm">
              <div className="flex justify-between"><dt>Receita bruta</dt><dd className="font-bold">{formatBRL(gross)}</dd></div>
              <div className="flex justify-between"><dt>Taxa da plataforma (10%)</dt><dd className="font-bold text-brand">{formatBRL(fees)}</dd></div>
              <div className="flex justify-between"><dt>Repasse aos profissionais</dt><dd className="font-bold">{formatBRL(gross - fees)}</dd></div>
              <div className="flex justify-between"><dt>Pagamentos aprovados</dt><dd className="font-bold">{paid.length}</dd></div>
            </dl>
            <hr className="border-violet-100 my-4" />
            <ul className="grid gap-2 text-sm">
              {state.payments.slice(0, 8).map((p) => (
                <li key={p.id} className="flex justify-between gap-3">
                  <span className="text-slate-600">{p.method === "pix" ? "⚡ Pix" : "💳 Cartão"} · {p.provider === "demo" ? "demo" : "Mercado Pago"}</span>
                  <strong>{formatBRL(p.amountCents)}</strong>
                  <span className="chip">{STATUS_LABEL[p.status]}</span>
                </li>
              ))}
              {state.payments.length === 0 && <li className="text-slate-500">Nenhum pagamento ainda.</li>}
            </ul>
          </div>
        </section>
      </div>
    </div>
  );
}
