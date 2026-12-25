"use client";
import Link from "next/link";
import Icon from "@/components/Icon";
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
import { getSupabase } from "@/lib/supabase";
import { CONSENT_VERSION, maskCpf, maskPhone, normalizePregnancy } from "@/lib/patient-health";

const UFS = ["AC","AL","AP","AM","BA","CE","DF","ES","GO","MA","MT","MS","MG","PA","PB","PR","PE","PI","RJ","RN","RS","RO","RR","SC","SP","SE","TO"];
// Perfil médico exclusivo: CRM + RQE opcional. Sem outros conselhos.

// Cadastro separado por perfil. O banco cria paciente ativo (sem aprovação)
// ou profissional pendente; nunca cria administrador a partir do cliente.
export default function RegisterForm({ kind }: { kind: "patient" | "professional" }) {
  const router = useRouter();
  const professional = kind === "professional";
  const [form, setForm] = useState({
    name: "", email: "", password: "", confirmPassword: "", phone: "",
    birthDate: "", cpf: "", allergies: "", sex: "" as "" | "homem" | "mulher",
    pregnant: null as boolean | null, pregnancyMonths: "",
    emergencyName: "", emergencyPhone: "",
    privacyConsent: false, dataProcessingConsent: false,
    category: "Médico(a)", councilType: "CRM",
    councilNumber: "", councilState: "SP", rqeNumber: "",
    lgpdConsent: false, telemedicineConsent: false, termsConsent: false,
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
          category: professional ? "Médico(a)" : null,
          rqe_number: professional ? (form.rqeNumber.trim() || null) : null,
          lgpd_consent: professional ? form.lgpdConsent : form.privacyConsent,
          telemedicine_consent: professional ? null : form.dataProcessingConsent,
          terms_consent: form.termsConsent, privacy_notice_consent: professional ? null : form.privacyConsent,
          data_processing_consent: professional ? null : form.dataProcessingConsent,
          consent_version: CONSENT_VERSION,
          biological_sex: professional ? null : form.sex,
          is_pregnant: professional ? null : normalizePregnancy({sex:form.sex,pregnant:form.pregnant,months:form.pregnancyMonths}).pregnant,
          pregnancy_months: professional ? null : (normalizePregnancy({sex:form.sex,pregnant:form.pregnant,months:form.pregnancyMonths}).months || null),
          emergency_contact_name: professional ? null : form.emergencyName.trim(),
          emergency_contact_phone: professional ? null : form.emergencyPhone.replace(/\D/g, ""),
          user_agent: typeof navigator !== "undefined" ? navigator.userAgent.slice(0, 300) : null,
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
          category: "Médico(a)", council, modalities,
          specialty_id: specialty.id, specialty_ids: specialtyIds,
          council_type: form.councilType, council_number: form.councilNumber.trim(),
          council_state: form.councilState,
        }).eq("user_id", data.user.id);
      } else {
        const preg = normalizePregnancy({ sex: form.sex, pregnant: form.pregnant, months: form.pregnancyMonths });
        await sb.from("patients").update({
          birth_date: form.birthDate, cpf: form.cpf.replace(/\D/g, ""),
          allergies: form.allergies.trim() || null, biological_sex: preg.sex || null,
          is_pregnant: preg.pregnant, pregnancy_months: preg.months || null,
          emergency_contact_name: form.emergencyName.trim(),
          emergency_contact_phone: form.emergencyPhone.replace(/\D/g, ""),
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
          {professional ? "Cadastro de médico" : "Cadastro de paciente"}
        </p>
        <h1 className="mt-2 text-3xl font-extrabold">
          {professional ? "Trabalhe como médico no Connect Med" : "Crie sua conta de paciente"}
        </h1>
        <p className="mt-2 text-slate-600">
          {professional
            ? "Perfil exclusivo para médicos com CRM (RQE opcional). Você acompanha a aprovação; atendimentos só após aprovação da Superadministradora."
            : "Preencha seus dados e entre direto: paciente não precisa de aprovação."}
        </p>

        <form className="mt-7 grid gap-4 sm:grid-cols-2" onSubmit={submit}>
          <div className="sm:col-span-2"><label className="label">Nome completo</label>
            <input className="input" autoComplete="name" value={form.name} onChange={(e) => set("name", e.target.value)} placeholder="Seu nome" /></div>
          <div><label className="label">E-mail</label>
            <input className="input" type="email" autoComplete="email" value={form.email} onChange={(e) => set("email", e.target.value)} placeholder="voce@email.com" /></div>
          <div><label className="label">Telefone / WhatsApp</label>
            <input className="input" type="tel" autoComplete="tel" value={form.phone} onChange={(e) => set("phone", maskPhone(e.target.value))} placeholder="(85) 99999-9999" /></div>
          <div><label className="label">Criar senha</label>
            <input className="input" type="password" autoComplete="new-password" value={form.password} onChange={(e) => set("password", e.target.value)} placeholder="8+ caracteres, letras e números" /></div>
          {!professional && <div><label className="label">Confirmar senha</label>
            <input className="input" type="password" autoComplete="new-password" value={form.confirmPassword} onChange={(e) => set("confirmPassword", e.target.value)} /></div>}

          {!professional && (
            <>
              <div><label className="label">Data de nascimento</label>
                <input className="input" type="date" autoComplete="bday" value={form.birthDate} onChange={(e) => set("birthDate", e.target.value)} /></div>
              <div><label className="label">CPF</label>
                <input className="input" inputMode="numeric" value={form.cpf} onChange={(e) => set("cpf", maskCpf(e.target.value))} placeholder="000.000.000-00" /></div>
              <div><label className="label">Sexo biológico</label>
                <select className="input" value={form.sex} onChange={(e) => setForm(c => ({...c, sex: e.target.value as ""|"homem"|"mulher", pregnant: null, pregnancyMonths: ""}))}>
                  <option value="">Selecione</option><option value="homem">Homem</option><option value="mulher">Mulher</option></select></div>
              {form.sex === "mulher" && <div><label className="label">É gestante?</label>
                <select className="input" value={form.pregnant === null ? "" : form.pregnant ? "sim" : "nao"} onChange={(e) => setForm(c => ({...c, pregnant: e.target.value === "" ? null : e.target.value === "sim", pregnancyMonths: ""}))}>
                  <option value="">Selecione</option><option value="sim">Sim</option><option value="nao">Não</option></select></div>}
              {form.sex === "mulher" && form.pregnant && <div><label className="label">Quantos meses?</label>
                <select className="input" value={form.pregnancyMonths} onChange={(e) => set("pregnancyMonths", e.target.value)}>
                  <option value="">Selecione</option>{[1,2,3,4,5,6,7,8,9].map(m => <option key={m} value={m}>{m} {m===1?"mês":"meses"}</option>)}
                  <option value="nao_sabe">Não sabe</option></select></div>}
              <div><label className="label">Nome do contato de emergência</label>
                <input className="input" value={form.emergencyName} onChange={(e) => set("emergencyName", e.target.value)} /></div>
              <div><label className="label">Número do contato de emergência</label>
                <input className="input" type="tel" value={form.emergencyPhone} onChange={(e) => set("emergencyPhone", maskPhone(e.target.value))} placeholder="(85) 99999-9999" /></div>
              <div className="sm:col-span-2"><label className="label">Alergias conhecidas (opcional)</label>
                <input className="input" value={form.allergies} onChange={(e) => set("allergies", e.target.value)} placeholder="Ex.: dipirona, penicilina ou nenhuma" /></div>
            </>
          )}

          {professional && (
            <>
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
                        <Icon name={specialty.icon} className="size-4" /> {specialty.name}{selected ? " (selecionada)" : ""}
                      </button>
                    );
                  })}
                </div>
              </div>
              <div><label className="label">Conselho</label><input className="input" value="CRM" readOnly aria-label="Conselho CRM" /></div>
              <div className="grid grid-cols-[1fr_92px] gap-3">
                <div><label className="label">Número do registro</label>
                  <input className="input" value={form.councilNumber} onChange={(e) => set("councilNumber", e.target.value)} placeholder="123.456" /></div>
                <div><label className="label">RQE (opcional)</label>
                  <input className="input" value={form.rqeNumber} onChange={(e) => set("rqeNumber", e.target.value)} placeholder="Registro de especialista" /></div>
                <div><label className="label">UF</label>
                  <select className="input" value={form.councilState} onChange={(e) => set("councilState", e.target.value)}>
                    {UFS.map((uf) => <option key={uf}>{uf}</option>)}
                  </select></div>
              </div>
            </>
          )}

          {professional && <>
            <label className="flex gap-2 text-sm sm:col-span-2"><input type="checkbox" checked={form.lgpdConsent} onChange={(e)=>setForm(c=>({...c,lgpdConsent:e.target.checked}))} /> Aceito o consentimento LGPD.</label>
            <label className="flex gap-2 text-sm sm:col-span-2"><input type="checkbox" checked={form.termsConsent} onChange={(e)=>setForm(c=>({...c,termsConsent:e.target.checked}))} /> Aceito os termos de uso e políticas da plataforma.</label></>}
          {!professional && <div className="grid gap-3 sm:col-span-2">
            {([
              ["termsConsent","Aceite dos termos de uso","Uso da plataforma de teleconsulta, regras de agendamento, pagamento, cancelamento e responsabilidades do paciente e do médico."],
              ["privacyConsent","Ciência do aviso de privacidade","Como coletamos, usamos, guardamos e protegemos seus dados, seus direitos LGPD e canais de contato do encarregado."],
              ["dataProcessingConsent","Informações sobre o tratamento de dados pessoais","Dados de saúde são sensíveis: são tratados para atendimento médico, com acesso restrito ao médico vinculado e registro de consentimento."],
            ] as const).map(([key,label,text]) => (
              <div key={key} className="text-sm">
                <label className="flex gap-2"><input type="checkbox" checked={form[key]} onChange={(e)=>setForm(c=>({...c,[key]:e.target.checked}))} /> {label} (versão {CONSENT_VERSION})</label>
                <details className="ml-6 mt-1 text-slate-600"><summary className="cursor-pointer font-semibold text-brand">Ler texto</summary><p className="mt-1">{text} Texto final sujeito a revisão jurídica.</p></details>
              </div>))}
          </div>}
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
            {professional ? "Sou paciente" : "Sou médico"}
          </Link>
        </p>
      </div>
    </div>
  );
}
