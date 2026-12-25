"use client";
import { useMemo, useState } from "react";
import { ProfessionalCard, SpecialtyCard } from "@/components/Cards";
import { SPECIALTIES, professionalSpecialtyNames } from "@/lib/data";
import { useApprovedProfessionals } from "@/lib/store";

// Busca de especialidades e profissionais aprovados.
export default function Especialidades() {
  const approvedProfessionals = useApprovedProfessionals();
  const [q, setQ] = useState("");
  const term = q.trim().toLowerCase();
  const specs = useMemo(() => SPECIALTIES.filter((s) => !term || s.name.toLowerCase().includes(term) || s.description.toLowerCase().includes(term)), [term]);
  const profs = approvedProfessionals.filter((p) => !term || p.name.toLowerCase().includes(term) || professionalSpecialtyNames(p).toLowerCase().includes(term));

  return (
    <div className="py-12">
      <h1 className="text-3xl md:text-4xl font-extrabold">Especialidades</h1>
      <p className="text-slate-600 mt-2">Escolha a área e agende com um profissional verificado.</p>
      <input className="input glass-search mt-6 max-w-xl" placeholder="Buscar especialidade ou profissional…" value={q} onChange={(e) => setQ(e.target.value)} />
      <div className="grid sm:grid-cols-2 lg:grid-cols-4 gap-4 mt-8">
        {specs.map((s) => <SpecialtyCard key={s.id} s={s} />)}
      </div>
      {specs.length === 0 && <p className="text-slate-500 mt-8">Nenhuma especialidade encontrada para “{q}”.</p>}
      <h2 className="text-2xl font-extrabold mt-14">Profissionais disponíveis</h2>
      <div className="grid md:grid-cols-3 gap-4 mt-6">
        {profs.map((p) => <ProfessionalCard key={p.id} p={p} />)}
      </div>
    </div>
  );
}
