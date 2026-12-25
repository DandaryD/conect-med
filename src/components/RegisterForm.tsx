"use client";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useState } from "react";
import { SPECIALTIES } from "@/lib/data";
import { fetchProfile, panelHrefFor, userFromProfile } from "@/lib/profile";
import {
  councilLabel,
  signUpErrorMessage,
  validatePatientRegistration,
  validateProfessionalRegistration,
} from "@/lib/registration";
import { updateState } from "@/lib/store";
import { getSupabase, supabaseConfigured } from "@/lib/supabase";
import { uid } from "@/lib/utils";

const UFS = ["AC","AL","AP","AM","BA","CE","DF","ES","GO","MA","MT","MS","MG","PA","PB","PR","PE","PI","RJ","RN","RS","RO","RR","SC","SP","SE","TO"];
const CATEGORIES = ["Médico(a)", "Psicólogo(a)", "Nutricionista", "Fisioterapeuta", "Fonoaudiólogo(a)", "Enfermeiro(a)", "Outro profissional de saúde"];
const COUNCILS = ["CRM", "CRP", "CRN", "CREFITO", "CRFa", "COREN", "CRO", "Outro"];

// Cadastro separado por perfil. O banco cria paciente ativo (sem aprovação)
// ou profissional pendente; nunca cria administrador a partir do cliente.
export default function RegisterForm({ kind }: { kind: "patient" | "professional" }) {
  const router = useRouter();
  const professional = kind === "professional";
  const [form, setForm] = useState({
    name: "", email: "", password: "", phone: "",
    birthDate: "", cpf: "", allergies: "",
    category: CATEGORIES[0], councilType: "CRM",
    councilNumber: "", councilState: "SP",
  });
  // Modalidades fixas da plataforma: videochamada e chat em toda consulta.
  const modalities = ["video", "chat"];
  const [error, setError] = useState("");
  const [info, setInfo] = useState("");
  const [busy, setBusy] = useState(false);
  const set = (key: string, value: string) => setForm((current) => ({ ...current, [key]: value }));
  // Especialidades em que o profissional atua: pode escolher mais de uma.
  const [specialtyIds, setSpecialtyIds] = useState<string[]>(["clinica-geral"]);
  const toggleSpecialty = (id: string) =>
    setSpecialtyIds((current) => current.includes(id) ? current.filter((x) => x !== id) : [...current, id]);

  async function submit(event: React.FormEvent) {
    event.preventDefault();
    setError(""); setInfo("");
    const validation = professional
      ? validateProfessionalRegistration({ ...form, specialtyIds, modalities })
      : validatePatientRegistration(form);
    if (validation) return setError(validation);
    const specialty = SPECIALTIES.find((item) => item.id === specialtyIds[0]) ?? SPECIALTIES[0];
    const council = councilLabel(form);

    if (!supabaseConfigured) {
      const userId = uid("usr");
      if (professional) {
        updateState((state) => ({
          ...state,
          user: { id: userId, name: form.name, email: form.email, role: "professional" },
          notifications: [],
          professionals: [...state.professionals, {
            id: uid("prof"), name: form.name, email: form.email, phone: form.phone,
            specialtyId: specialty.id, specialtyIds, council, bio: "",
            rating: 5, reviews: 0, priceCents: specialty.priceCents, approved: false,
            online: false, nextSlots: [], category: form.category, status: "pending",
            createdAt: new Date().toISOString(), modalities,
          }],
        }));
        router.replace("/profissional");
      } else {
        updateState((state) => ({
          ...state,
          user: { id: userId, name: form.name, email: form.email, role: "patient" },
          notifications: [],
          patients: [...state.patients, {
            id: uid("pat"), name: form.name, email: form.email, phone: form.phone,
            cpf: form.cpf || undefined, createdAt: new Date().toISOString(), status: "active",
          }],
        }));
        router.replace("/paciente");
      }
      return;
    }

    const sb = getSupabase();
    if (!sb) return setError("Cadastro indisponível no momento.");
    setBusy(true);
    const { data, error: signUpError } = await sb.auth.signUp({
      email: form.email,
      password: form.password,
      options: {
        emailRedirectTo: `${window.location.origin}/entrar`,
        data: {
          name: form.name.trim(),
          phone: form.phone.trim(),
          requested_role: kind,
          birth_date: professional ? null : form.birthDate,
          cpf: professional ? null : (form.cpf.replace(/\D/g, "") || null),
          allergies: professional ? null : (form.allergies.trim() || null),
          category: professional ? form.category : null,
          specialty_id: professional ? specialty.id : null,
          specialty_ids: professional ? specialtyIds.join(",") : null,
          council: professional ? council : null,
          council_type: professional ? form.councilType : null,
          council_number: professional ? form.councilNumber.trim() : null,
          council_state: professional ? form.councilState : null,
          modalities: professional ? modalities.join(",") : null,
          bio: null,
          price_cents: professional ? specialty.priceCents : null,
        },
      },
    });
    if (signUpError || !data.user) {
      setBusy(false);
      return setError(signUpErrorMessage(signUpError));
    }
    if (!data.session) {
      setBusy(false);
      setInfo(professional
        ? "Cadastro enviado para aprovação. Confirme o e-mail recebido e entre para acompanhar o status na tela do profissional."
        : "Conta criada sem necessidade de aprovação. Confirme o e-mail recebido e depois entre no Connect Med.");
      return;
    }

    try {
      // Segunda via para os dados específicos quando já existe sessão. As
      // colunas de papel/status/aprovação não têm grant para o cliente.
      await sb.from("users").update({ phone: form.phone.trim() }).eq("id", data.user.id);
      if (professional) {
        await sb.from("professionals").update({
          category: form.category, council, modalities,
          specialty_id: specialty.id, specialty_ids: specialtyIds,
          council_type: form.councilType, council_number: form.councilNumber.trim(),
          council_state: form.councilState,
        }).eq("user_id", data.user.id);
      } else {
        await sb.from("patients").update({
          birth_date: form.birthDate,
          cpf: form.cpf.replace(/\D/g, "") || null,
          allergies: form.allergies.trim() || null,
        }).eq("user_id", data.user.id);
      }
      const profile = await fetchProfile(sb as never, data.user.id, form.email);
      if (!profile) throw new Error("perfil ausente");
      const user = userFromProfile(data.user.id, form.email, profile);
      updateState((state) => ({ ...state, user, notifications: [] }));
      router.replace(panelHrefFor(user.role));
      router.refresh();
    } catch {
      await sb.auth.signOut();
      setError("Conta criada, mas o perfil ainda não foi liberado. Confirme o e-mail e tente entrar.");
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="mx-auto max-w-2xl py-14">
      <div className="card">
        <p className="text-sm font-bold uppercase tracking-wider text-brand">
          {professional ? "Cadastro profissional" : "Cadastro de paciente"}
        </p>
        <h1 className="mt-2 text-3xl font-extrabold">
          {professional ? "Trabalhe no Connect Med" : "Crie sua conta de paciente"}
        </h1>
        <p className="mt-2 text-slate-600">
          {professional
            ? "Preencha seus dados profissionais. Você poderá entrar e acompanhar a aprovação; os atendimentos são liberados somente após a aprovação da administração."
            : "Preencha seus dados e entre direto: paciente não precisa de aprovação."}
        </p>

        <form className="mt-7 grid gap-4 sm:grid-cols-2" onSubmit={submit}>
          <div className="sm:col-span-2"><label className="label">Nome completo</label>
            <input className="input" autoComplete="name" value={form.name} onChange={(e) => set("name", e.target.value)} placeholder="Seu nome" /></div>
          <div><label className="label">E-mail</label>
            <input className="input" type="email" autoComplete="email" value={form.email} onChange={(e) => set("email", e.target.value)} placeholder="voce@email.com" /></div>
          <div><label className="label">Telefone / WhatsApp</label>
            <input className="input" type="tel" autoComplete="tel" value={form.phone} onChange={(e) => set("phone", e.target.value)} placeholder="(85) 99999-9999" /></div>
          <div className="sm:col-span-2"><label className="label">Senha</label>
            <input className="input" type="password" autoComplete="new-password" value={form.password} onChange={(e) => set("password", e.target.value)} placeholder="Mínimo 8 caracteres" /></div>

          {!professional && (
            <>
              <div><label className="label">Data de nascimento</label>
                <input className="input" type="date" autoComplete="bday" value={form.birthDate} onChange={(e) => set("birthDate", e.target.value)} /></div>
              <div><label className="label">CPF (opcional)</label>
                <input className="input" inputMode="numeric" value={form.cpf} onChange={(e) => set("cpf", e.target.value)} placeholder="000.000.000-00" /></div>
              <div className="sm:col-span-2"><label className="label">Alergias conhecidas (opcional)</label>
                <input className="input" value={form.allergies} onChange={(e) => set("allergies", e.target.value)} placeholder="Ex.: dipirona, penicilina ou nenhuma" /></div>
            </>
          )}

          {professional && (
            <>
              <div><label className="label">Categoria profissional</label>
                <select className="input" value={form.category} onChange={(e) => set("category", e.target.value)}>
                  {CATEGORIES.map((category) => <option key={category}>{category}</option>)}
                </select></div>
              <div className="sm:col-span-2">
                <span className="label">Especialidades em que você atua</span>
                <p className="text-sm text-slate-500 mb-2">Escolha uma ou mais. Depois da aprovação, você aparece em cada especialidade escolhida.</p>
                <div className="flex flex-wrap gap-2" role="group" aria-label="Especialidades em que você atua">
                  {SPECIALTIES.map((specialty) => {
                    const selected = specialtyIds.includes(specialty.id);
                    return (
                      <button key={specialty.id} type="button" aria-pressed={selected}
                        onClick={() => toggleSpecialty(specialty.id)}
                        className={`rounded-full border px-3.5 py-2 text-sm font-semibold transition ${selected ? "border-brand bg-brand text-white" : "border-violet-200 bg-white text-slate-700 hover:border-brand"}`}>
                        {specialty.icon} {specialty.name}{selected ? " ✓" : ""}
                      </button>
                    );
                  })}
                </div>
              </div>
              <div><label className="label">Conselho</label>
                <select className="input" value={form.councilType} onChange={(e) => set("councilType", e.target.value)}>
                  {COUNCILS.map((council) => <option key={council}>{council}</option>)}
                </select></div>
              <div className="grid grid-cols-[1fr_92px] gap-3">
                <div><label className="label">Número do registro</label>
                  <input className="input" value={form.councilNumber} onChange={(e) => set("councilNumber", e.target.value)} placeholder="123.456" /></div>
                <div><label className="label">UF</label>
                  <select className="input" value={form.councilState} onChange={(e) => set("councilState", e.target.value)}>
                    {UFS.map((uf) => <option key={uf}>{uf}</option>)}
                  </select></div>
              </div>
            </>
          )}

          {error && <p className="rounded-2xl bg-red-50 px-4 py-2.5 text-sm text-red-600 sm:col-span-2">{error}</p>}
          {info && <p className="rounded-2xl bg-emerald-50 px-4 py-2.5 text-sm text-emerald-700 sm:col-span-2">{info}</p>}
          <button className="btn w-full sm:col-span-2" disabled={busy}>
            {professional ? "Enviar cadastro para aprovação" : "Criar conta de paciente"}
          </button>
        </form>

        <p className="mt-6 text-center text-sm">
          Já tem conta? <Link href="/entrar" className="font-semibold text-brand">Entrar</Link>
          {" · "}
          <Link href={professional ? "/cadastrar/paciente" : "/cadastrar/profissional"} className="font-semibold text-brand">
            {professional ? "Sou paciente" : "Sou profissional"}
          </Link>
        </p>
      </div>
    </div>
  );
}
