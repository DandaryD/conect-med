"use client";
import { useEffect, useRef, useState } from "react";
import {
  deleteExamFile, examSignedUrl, fetchHealthProfile, healthCompleteness,
  listExamFiles, maskCep, maskCpf, maskPhone, saveHealthProfile, uploadExamFile,
  type ExamFile, type HealthProfile,
} from "@/lib/patient-health";

const UFS = ["AC","AL","AP","AM","BA","CE","DF","ES","GO","MA","MT","MS","MG","PA","PB","PR","PE","PI","RJ","RN","RS","RO","RR","SC","SP","SE","TO"];
type Key = keyof HealthProfile;
export default function PatientHealthProfile() {
  const [p, setP] = useState<HealthProfile | null>(null);
  const [exams, setExams] = useState<ExamFile[]>([]);
  const [msg, setMsg] = useState(""); const [busy, setBusy] = useState(false);
  const [title, setTitle] = useState(""); const [examDate, setExamDate] = useState("");
  const videoRef = useRef<HTMLVideoElement>(null); const streamRef = useRef<MediaStream | null>(null);
  const [camera, setCamera] = useState(false);
  useEffect(() => { fetchHealthProfile().then(async (row) => {
    setP(row); if (row) setExams(await listExamFiles(row.patientId).catch(() => []));
  }).catch(() => setMsg("Não foi possível carregar seu perfil.")); }, []);
  useEffect(() => () => streamRef.current?.getTracks().forEach(t => t.stop()), []);
  if (!p) return <p className="text-slate-500 text-sm mt-4">{msg || "Carregando seu perfil…"}</p>;
  const set = (k: Key, v: string) => setP(c => c ? { ...c, [k]: v } : c);
  const field = (label: string, k: Key, props: Record<string,string> = {}) => (
    <label className="grid gap-1.5 text-sm font-semibold">{label}
      <input className="input" value={String(p[k] ?? "")} onChange={e => set(k, e.target.value)} {...props} /></label>);
  const yesNo = (label: string, k: Key, detail?: Key, detailLabel = "Detalhe") => (
    <div className="grid gap-2"><label className="grid gap-1.5 text-sm font-semibold">{label}
      <select className="input" value={String(p[k] ?? "")} onChange={e => set(k, e.target.value)}>
        <option value="">Selecione</option><option value="sim">Sim</option><option value="nao">Não</option></select></label>
      {detail && p[k] === "sim" && field(detailLabel, detail)}</div>);
  const choice = (label: string, k: Key, options: [string,string][], detail?: Key) => (
    <div className="grid gap-2"><label className="grid gap-1.5 text-sm font-semibold">{label}
      <select className="input" value={String(p[k] ?? "")} onChange={e => set(k, e.target.value)}>
        <option value="">Selecione</option>{options.map(([v,l]) => <option key={v} value={v}>{l}</option>)}</select></label>
      {detail && p[k] === "sim" && field("Detalhe (opcional)", detail)}</div>);
  async function save() { setBusy(true); setMsg("");
    try { await saveHealthProfile(p!); setMsg("Salvo."); }
    catch (e) { setMsg(e instanceof Error ? e.message : "Não foi possível salvar."); }
    finally { setBusy(false); } }
  async function lookupCep() {
    const cep = p!.cep.replace(/\D/g, ""); if (cep.length !== 8) return;
    try { const r = await fetch(`https://viacep.com.br/ws/${cep}/json/`); const d = await r.json();
      if (!d.erro) setP(c => c ? { ...c, state: d.uf || c.state, city: d.localidade || c.city,
        neighborhood: d.bairro || c.neighborhood, street: d.logradouro || c.street } : c);
    } catch { /* fallback silencioso: digitação manual */ } }
  async function send(file: File | undefined) { if (!file) return; setBusy(true); setMsg("");
    try { await uploadExamFile(p!.patientId, file, title, examDate);
      setExams(await listExamFiles(p!.patientId)); setTitle(""); setExamDate(""); setMsg("Exame enviado."); }
    catch (e) { setMsg(e instanceof Error ? e.message : "Não foi possível enviar."); }
    finally { setBusy(false); } }
  async function openCamera() {
    try { const stream = await navigator.mediaDevices.getUserMedia({ video: { facingMode: "environment" } });
      streamRef.current = stream; setCamera(true);
      requestAnimationFrame(() => { if (videoRef.current) videoRef.current.srcObject = stream; });
    } catch { setMsg("Câmera indisponível. Use Tirar foto ou Enviar arquivo."); } }
  function capture() { const v = videoRef.current; if (!v) return;
    const canvas = document.createElement("canvas"); canvas.width = v.videoWidth; canvas.height = v.videoHeight;
    canvas.getContext("2d")?.drawImage(v, 0, 0);
    canvas.toBlob(b => { if (b) void send(new File([b], "exame.jpg", { type: "image/jpeg" })); }, "image/jpeg", 0.9);
    streamRef.current?.getTracks().forEach(t => t.stop()); setCamera(false); }
  const pct = healthCompleteness(p);
  return <div className="grid gap-5 mt-4">
    <div className="card"><strong>{p.name}</strong><p className="text-sm text-slate-600">{p.email}
      {p.cpf ? ` · CPF ${maskCpf(p.cpf)}` : ""}{p.birthDate ? ` · Nascimento ${p.birthDate.split("-").reverse().join("/")}` : ""}</p>
      <p className="text-sm mt-3">Perfil preenchido: <strong>{pct}%</strong></p>
      <div className="h-2.5 rounded-full bg-violet-100 mt-1"><div className="h-full rounded-full bg-brand" style={{ width: `${pct}%` }} /></div>
      <div className="grid gap-4 sm:grid-cols-2 mt-5">
        <label className="grid gap-1.5 text-sm font-semibold">Celular / WhatsApp
          <input className="input" value={p.phone ?? ""} onChange={e => set("phone", maskPhone(e.target.value))} /></label>
        <label className="grid gap-1.5 text-sm font-semibold">Sexo biológico
          <select className="input" value={p.sex ?? ""} onChange={e => setP(c => c ? {...c, sex: e.target.value, pregnant: null, pregnancyMonths: null} : c)}>
            <option value="">Selecione</option><option value="homem">Homem</option><option value="mulher">Mulher</option></select></label>
        {p.sex === "mulher" && <label className="grid gap-1.5 text-sm font-semibold">É gestante?
          <select className="input" value={p.pregnant === null ? "" : p.pregnant ? "sim" : "nao"}
            onChange={e => setP(c => c ? {...c, pregnant: e.target.value === "" ? null : e.target.value === "sim", pregnancyMonths: null} : c)}>
            <option value="">Selecione</option><option value="sim">Sim</option><option value="nao">Não</option></select></label>}
        {p.sex === "mulher" && p.pregnant && <label className="grid gap-1.5 text-sm font-semibold">Quantos meses?
          <select className="input" value={p.pregnancyMonths ?? ""} onChange={e => set("pregnancyMonths", e.target.value)}>
            <option value="">Selecione</option>{[1,2,3,4,5,6,7,8,9].map(m => <option key={m} value={m}>{m}</option>)}
            <option value="nao_sabe">Não sabe</option></select></label>}
        {field("Nome do contato de emergência", "emergencyName")}
        <label className="grid gap-1.5 text-sm font-semibold">Número do contato de emergência
          <input className="input" value={p.emergencyPhone ?? ""} onChange={e => set("emergencyPhone", maskPhone(e.target.value))} /></label>
      </div></div>

    <section className="card"><h3 className="font-extrabold text-lg">Endereço</h3>
      <div className="grid gap-4 sm:grid-cols-2 mt-4">
        <label className="grid gap-1.5 text-sm font-semibold">CEP
          <input className="input" value={p.cep} onBlur={lookupCep} onChange={e => set("cep", maskCep(e.target.value))} placeholder="00000-000" /></label>
        <label className="grid gap-1.5 text-sm font-semibold">Estado (UF)
          <select className="input" value={p.state} onChange={e => set("state", e.target.value)}>
            <option value="">Selecione</option>{UFS.map(u => <option key={u}>{u}</option>)}</select></label>
        {field("Cidade","city")}{field("Bairro","neighborhood")}{field("Rua","street")}
        {field("Número","number")}{field("Complemento (opcional)","complement")}
      </div></section>

    <section className="card"><h3 className="font-extrabold text-lg">Histórico de saúde</h3>
      <div className="grid gap-4 sm:grid-cols-2 mt-4">
        {yesNo("Possui alguma doença preexistente?","preexisting","preexistingDetail","Quais?")}
        {yesNo("Possui alergias?","allergiesFlag","allergiesDetail","Quais?")}
        {yesNo("Utiliza medicamentos continuamente?","continuousMeds","continuousMedsDetail","Quais e dosagem, se souber")}
        {yesNo("Já realizou alguma cirurgia?","surgeries","surgeriesDetail","Quais / ano aproximado")}
        {yesNo("Possui alguma condição crônica?","chronic","chronicDetail","Qual?")}
        {yesNo("Existe histórico familiar de doenças?","familyHistory","familyHistoryDetail","Quais e parentesco")}
      </div></section>

    <section className="card"><h3 className="font-extrabold text-lg">Informações físicas</h3>
      <div className="grid gap-4 sm:grid-cols-2 mt-4">
        {field("Peso (kg)","weightKg",{inputMode:"decimal",placeholder:"Ex.: 72,5"})}
        {field("Altura (cm)","heightCm",{inputMode:"numeric",placeholder:"Ex.: 172"})}
        {field("Pressão sistólica (mmHg, opcional)","bpSystolic",{inputMode:"numeric"})}
        {field("Pressão diastólica (mmHg, opcional)","bpDiastolic",{inputMode:"numeric"})}
        {field("Data aproximada da medição (opcional)","bpMeasuredAt",{type:"date"})}
      </div></section>

    <section className="card"><h3 className="font-extrabold text-lg">Informações complementares</h3>
      <div className="grid gap-4 sm:grid-cols-2 mt-4">
        <label className="grid gap-1.5 text-sm font-semibold sm:col-span-2">Histórico de tratamentos de doenças anteriores
          <textarea className="input" rows={3} value={p.treatmentHistory} onChange={e => set("treatmentHistory", e.target.value)} /></label>
        {yesNo("Fez alguma cirurgia recente?","recentSurgery","recentSurgeryDetail","Qual?")}
        {p.recentSurgery === "sim" && field("Há quanto tempo?","recentSurgeryWhen")}
        {choice("É fumante?","smoker",[["nao","Não"],["ex_fumante","Ex-fumante"],["sim","Sim"]],"smokerDetail")}
        {choice("Faz uso de alguma substância ilícita?","illicitSubstance",[["nao","Não"],["prefere_nao_informar","Prefere não informar"],["sim","Sim"]],"illicitDetail")}
        {choice("Faz uso de bebida alcoólica?","alcohol",[["nao","Não"],["socialmente","Socialmente"],["frequentemente","Frequentemente"]])}
        <label className="grid gap-1.5 text-sm font-semibold sm:col-span-2">Informações adicionais sobre a saúde
          <textarea className="input" rows={3} value={p.additionalInfo} onChange={e => set("additionalInfo", e.target.value)} /></label>
        <label className="grid gap-1.5 text-sm font-semibold">Queixas e sintomas?
          <textarea className="input" rows={2} value={p.symptoms} onChange={e => set("symptoms", e.target.value)} /></label>
        {p.symptoms.trim() && field("Há quanto tempo?","symptomsDuration")}
        {yesNo("Sente dor?","pain","painLocation","Em qual local?")}
        {p.pain === "sim" && field("Escala de dor (0 a 10, opcional)","painScale",{inputMode:"numeric"})}
        {yesNo("Pratica atividade física?","physicalActivity","activityDetail","Qual?")}
        {p.physicalActivity === "sim" && field("Frequência (vezes por semana)","activityFrequency")}
      </div></section>

    <section className="card"><h3 className="font-extrabold text-lg">Exames anteriores</h3>
      <div className="grid gap-4 sm:grid-cols-2 mt-4">
        <label className="grid gap-1.5 text-sm font-semibold">Título / descrição
          <input className="input" value={title} onChange={e => setTitle(e.target.value)} placeholder="Ex.: Hemograma" /></label>
        <label className="grid gap-1.5 text-sm font-semibold">Data do exame (opcional)
          <input className="input" type="date" value={examDate} onChange={e => setExamDate(e.target.value)} /></label>
      </div>
      <div className="flex flex-wrap gap-3 mt-4">
        <label className="btn cursor-pointer">Tirar foto do exame
          <input className="hidden" type="file" accept="image/*" capture="environment" onChange={e => void send(e.target.files?.[0])} /></label>
        <button type="button" className="btn-ghost" onClick={openCamera}>Abrir câmera</button>
        <label className="btn-ghost cursor-pointer">Enviar arquivo
          <input className="hidden" type="file" accept=".pdf,.jpg,.jpeg,.png,.webp,application/pdf,image/jpeg,image/png,image/webp"
            onChange={e => void send(e.target.files?.[0])} /></label>
      </div>
      <p className="text-xs text-slate-500 mt-2">PDF, JPG, PNG ou WebP, até 10 MB. Arquivos privados, abertos por link temporário.</p>
      {camera && <div className="mt-4"><video ref={videoRef} autoPlay playsInline className="w-full max-w-md rounded-3xl" />
        <button type="button" className="btn mt-3" onClick={capture}>Capturar foto</button></div>}
      <div className="grid gap-3 mt-5">{exams.map(ex => <article key={ex.id} className="flex flex-wrap items-center gap-3 rounded-2xl border border-violet-100 p-4">
        <div className="flex-1 min-w-48"><strong>{ex.title || ex.fileName}</strong>
          <p className="text-sm text-slate-600">{ex.examDate ?? new Date(ex.createdAt).toLocaleDateString("pt-BR")} · {(ex.sizeBytes/1024).toFixed(0)} KB</p></div>
        <button className="btn !py-2 text-sm" onClick={async () => window.open(await examSignedUrl(ex.storagePath), "_blank", "noopener")}>Visualizar</button>
        <button className="btn-ghost !py-2 text-sm !text-red-600" onClick={async () => { await deleteExamFile(ex); setExams(x => x.filter(y => y.id !== ex.id)); }}>Excluir</button>
      </article>)}</div>
    </section>
    <div className="flex items-center gap-3"><button className="btn" disabled={busy} onClick={save}>Salvar perfil e saúde</button>
      {msg && <span className="text-sm text-slate-600" role="status">{msg}</span>}</div>
  </div>;
}
