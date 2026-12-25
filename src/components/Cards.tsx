import Link from "next/link";
import Icon from "@/components/Icon";
import { professionalSpecialtyNames } from "@/lib/data";
import type { Professional, Specialty } from "@/lib/types";
import { formatBRL } from "@/lib/utils";

// Cartões reutilizáveis de especialidade e profissional.
export function SpecialtyCard({ s }: { s: Specialty }) {
  return (
    <Link href={`/agendar?especialidade=${s.id}`} className="card hover:-translate-y-0.5 hover:shadow-lg transition block">
      <span className="grid place-items-center size-12 rounded-2xl text-2xl" style={{ background: s.color }}><Icon name={s.icon} className="size-6" /></span>
      <h3 className="font-bold mt-3">{s.name}</h3>
      <p className="text-sm text-slate-600 mt-1 min-h-10">{s.description}</p>
      <p className="text-sm mt-3">a partir de <strong className="text-brand">{formatBRL(s.priceCents)}</strong></p>
    </Link>
  );
}

export function ProfessionalCard({ p }: { p: Professional }) {
  const initials = p.name.replace(/^(Dra?\.?|)\s*/i, "").split(" ").map((w) => w[0]).slice(0, 2).join("");
  return (
    <article className="card flex flex-col">
      <div className="flex items-start gap-3">
        <span className="relative grid place-items-center size-14 rounded-full bg-brand-soft text-brand-dark font-display font-extrabold">
          {initials}
          {p.online && <span className="absolute bottom-0 right-0 size-3.5 rounded-full bg-emerald-500 border-2 border-white" title="Online agora" />}
        </span>
        <div className="min-w-0">
          <h3 className="font-bold leading-tight">{p.name}</h3>
          <p className="text-sm text-slate-600">{professionalSpecialtyNames(p)} · {p.council}</p>
          <p className="text-sm mt-0.5">Nota {p.rating.toFixed(1).replace(".", ",")} <span className="text-slate-500">({p.reviews} avaliações)</span></p>
        </div>
      </div>
      <p className="text-sm text-slate-600 mt-3 flex-1">{p.bio}</p>
      <div className="flex items-center justify-between mt-4">
        <strong className="text-brand text-lg">{formatBRL(p.priceCents)}</strong>
        <Link href={`/agendar?especialidade=${p.specialtyId}&profissional=${p.id}`} className="btn !px-5 !py-2.5 text-sm">Agendar</Link>
      </div>
    </article>
  );
}
