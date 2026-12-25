"use client";
import { useCallback, useEffect, useRef, useState } from "react";
import Icon from "@/components/Icon";
import {
  attachmentDownloadUrl, connectionQuality, documentLabel, formatElapsed,
  listAttachments, listPatientDocuments, uploadAttachment,
  type PatientAttachment,
} from "@/lib/patient-panel";
import type { PrescriptionSummary } from "@/lib/prescriptions";

// Painel lateral do PACIENTE dentro da sala: 3 abas simples, vídeo é o foco.
// Chat/anexos, Documentos (só signed/revoked, com PDF e código) e Resumo
// (médico, CRM/UF, tempo, queixa). Rodapé: conexão, câmera/mic, reconectar,
// suporte e aviso de emergência. Nunca mostra rascunho, nota interna ou CID.
export interface RoomMessage { from: string; text: string; mine?: boolean }

interface Props {
  appointmentId: string;
  professionalName: string;
  professionalCouncil?: string;
  specialtyName?: string;
  reason: string;
  seconds: number;
  callStatus: string;
  rttMs: number | null;
  messages: RoomMessage[];
  draft: string;
  onDraft: (v: string) => void;
  onSendChat: () => void;
  cam: boolean;
  mic: boolean;
  onToggleCam: () => void;
  onToggleMic: () => void;
  onReconnect: () => void;
  devices: { cameras: MediaDeviceInfo[]; mics: MediaDeviceInfo[] };
  onSelectDevice: (kind: "video" | "audio", deviceId: string) => void;
}

type Tab = "chat" | "docs" | "resumo";

export default function PatientRoomPanel(p: Props) {
  const [tab, setTab] = useState<Tab>("chat");
  const [open, setOpen] = useState(true);
  const [docs, setDocs] = useState<PrescriptionSummary[]>([]);
  const [attachments, setAttachments] = useState<PatientAttachment[]>([]);
  const [attachError, setAttachError] = useState("");
  const [uploading, setUploading] = useState(false);
  const fileRef = useRef<HTMLInputElement>(null);
  const quality = connectionQuality(p.callStatus, p.rttMs);

  const loadDocs = useCallback(() => {
    listPatientDocuments(p.appointmentId).then(setDocs).catch(() => {});
  }, [p.appointmentId]);
  const loadAttachments = useCallback(() => {
    listAttachments(p.appointmentId).then((rows) => { setAttachments(rows); setAttachError(""); })
      .catch((e: Error) => setAttachError(e.message));
  }, [p.appointmentId]);

  // Documentos atualizam sozinhos quando o médico assina (polling curto,
  // mesmo padrão do resto do sistema; sem inventar evento inexistente).
  useEffect(() => {
    loadDocs(); loadAttachments();
    const t = setInterval(() => { loadDocs(); loadAttachments(); }, 10000);
    return () => clearInterval(t);
  }, [loadDocs, loadAttachments]);

  async function onFile(file: File | undefined) {
    if (!file) return;
    setUploading(true); setAttachError("");
    try {
      const saved = await uploadAttachment(p.appointmentId, file);
      setAttachments((rows) => [saved, ...rows]);
    } catch (e) {
      setAttachError(e instanceof Error ? e.message : "Não foi possível enviar o anexo.");
    } finally {
      setUploading(false);
      if (fileRef.current) fileRef.current.value = "";
    }
  }

  async function openAttachment(id: string) {
    try {
      const url = await attachmentDownloadUrl(id);
      window.open(url, "_blank", "noopener");
    } catch (e) {
      setAttachError(e instanceof Error ? e.message : "Não foi possível abrir o anexo.");
    }
  }

  const initials = p.professionalName.replace(/^(Dra?\.?|)\s*/i, "")
    .split(" ").map((w) => w[0]).slice(0, 2).join("");

  if (!open) {
    return (
      <button
        type="button"
        className="btn-ghost !bg-white border border-[#e5e7eb] !py-2.5 !px-4 text-sm self-start inline-flex items-center gap-2 shadow-sm"
        onClick={() => setOpen(true)}
      >
        <Icon name="chat" className="size-4 text-brand" />
        Abrir chat
      </button>
    );
  }

  return (
    <aside className="card overflow-y-auto !p-3.5 sm:!p-4 !bg-white border border-[#e5e7eb] flex flex-col min-h-72 max-lg:fixed max-lg:inset-x-3 max-lg:bottom-3 max-lg:z-40 max-lg:max-h-[60vh] max-lg:shadow-2xl max-lg:border max-lg:border-[#e5e7eb]">
      <div className="flex items-center gap-2 shrink-0">
        <div className="rounded-full border border-[#e5e7eb] !bg-[#fff2f5] flex-1 min-w-0 overflow-x-auto no-scrollbar" role="tablist" aria-label="Painel da consulta">
          {([["chat", "Chat"], ["docs", `Documentos${docs.length ? ` (${docs.length})` : ""}`], ["resumo", "Resumo"]] as [Tab, string][]).map(([key, label]) => (
            <button key={key} role="tab" aria-selected={tab === key} onClick={() => setTab(key)}
              className={`whitespace-nowrap rounded-full px-3 py-1.5 text-xs font-semibold transition ${tab === key ? "bg-brand text-white" : "text-brand-dark hover:bg-white"}`}>
              {label}
            </button>
          ))}
        </div>
        <button
          type="button"
          className="shrink-0 inline-flex items-center gap-1 rounded-full bg-slate-100 hover:bg-[#fff2f5] text-slate-700 px-2.5 py-1.5 text-xs font-semibold transition"
          onClick={() => setOpen(false)}
          aria-label="Fechar chat"
        >
          <Icon name="x" className="size-3.5" />
          <span>Fechar</span>
        </button>
      </div>

      {tab === "chat" && (
        <>
          <div className="flex-1 overflow-auto grid gap-2.5 content-start mt-3 pr-1">
            {p.messages.map((m, i) => (
              <div key={i} className={`rounded-2xl px-3.5 py-2.5 text-sm max-w-[90%] ${m.mine ? "bg-brand text-white justify-self-end" : "bg-brand-soft"}`}>
                <strong className="block text-xs opacity-80">{m.from}</strong>{m.text}
              </div>
            ))}
            {attachments.map((a) => (
              <button key={a.id} onClick={() => openAttachment(a.id)}
                className="rounded-2xl px-3.5 py-2.5 text-sm text-left bg-white border border-[#fbd4da] max-w-[90%]">
                <span className="inline-flex items-center gap-1.5"><Icon name="paperclip" className="size-4" /> {a.fileName}</span>
                <span className="block text-xs text-slate-500">
                  {a.mine ? "Enviado por você" : "Recebido"} · {(a.sizeBytes / 1024).toFixed(0)} KB · toque para abrir
                </span>
              </button>
            ))}
          </div>
          {attachError && <p className="text-xs text-amber-700 mt-2">{attachError}</p>}
          <div className="flex gap-2 mt-3">
            <input ref={fileRef} type="file" className="hidden"
              accept="image/jpeg,image/png,image/webp,application/pdf"
              onChange={(e) => onFile(e.target.files?.[0])} />
            <button className="btn-ghost !px-3.5 !py-2.5" disabled={uploading}
              onClick={() => fileRef.current?.click()} aria-label="Enviar foto ou exame">
              {uploading ? "…" : <Icon name="paperclip" className="size-4" />}
            </button>
            <input className="input !py-2.5" value={p.draft} onChange={(e) => p.onDraft(e.target.value)}
              onKeyDown={(e) => e.key === "Enter" && p.onSendChat()} placeholder="Escreva uma mensagem…" />
            <button className="btn !px-4" onClick={p.onSendChat} aria-label="Enviar"><Icon name="send" className="size-4" /></button>
          </div>
          <p className="text-[11px] text-slate-400 mt-2">Foto ou PDF até 10 MB, visível só para você e o médico desta consulta.</p>
        </>
      )}

      {tab === "docs" && (
        <div className="flex-1 overflow-auto grid gap-3 content-start mt-3 pr-1">
          {docs.length === 0 && (
            <p className="text-sm text-slate-500">Nenhum documento emitido ainda. Quando o médico assinar a receita, pedido de exame ou atestado, ele aparece aqui.</p>
          )}
          {docs.map((d) => (
            <article key={d.id} className="rounded-2xl bg-white border border-[#fbd4da] p-3.5">
              <strong className="text-sm">{documentLabel(d.recipeType)} — {d.professionalName}</strong>
              <p className="text-xs text-slate-500 mt-0.5">
                {d.council}{d.signedAt ? ` · ${new Date(d.signedAt).toLocaleString("pt-BR")}` : ""}
              </p>
              {d.status === "revoked"
                ? <span className="chip !bg-red-100 !text-red-700 mt-2">REVOGADO</span>
                : <span className="chip mt-2">Assinado</span>}
              {d.verificationCode && (
                <p className="text-xs mt-2">Código de verificação: <strong>{d.verificationCode}</strong>{" "}
                  <a className="text-brand font-semibold" href={`/verificar/${d.verificationCode}`} target="_blank" rel="noopener">verificar</a>
                </p>
              )}
              <a className="btn !py-2 text-sm mt-3 inline-block" href={`/api/prescricoes/${d.id}/pdf`}>Baixar PDF</a>
            </article>
          ))}
        </div>
      )}

      {tab === "resumo" && (
        <div className="flex-1 overflow-auto mt-3 pr-1">
          <div className="flex items-center gap-3">
            <span className="grid place-items-center size-14 rounded-full bg-brand text-white text-lg font-display font-extrabold">{initials}</span>
            <div>
              <strong className="block">{p.professionalName}</strong>
              <span className="text-sm text-slate-600">{p.specialtyName ?? "Teleconsulta"}</span>
              {p.professionalCouncil && <span className="block text-sm text-slate-600">{p.professionalCouncil}</span>}
            </div>
          </div>
          <dl className="grid gap-2.5 mt-5 text-sm">
            <div><dt className="text-slate-500 text-xs">Tempo de consulta</dt><dd className="font-semibold">{formatElapsed(p.seconds)}</dd></div>
            {p.reason && <div><dt className="text-slate-500 text-xs">Queixa informada por você</dt><dd>{p.reason}</dd></div>}
          </dl>
          <p className="text-xs text-slate-500 bg-brand-soft rounded-2xl px-3.5 py-3 mt-5">
            Em situação grave, o atendimento online não substitui o pronto-socorro. Ligue <strong>192 (SAMU)</strong>.
          </p>
        </div>
      )}

      <div className="border-t border-[#fbd4da] mt-2.5 pt-2.5 grid gap-1.5 text-[11px] text-slate-600 shrink-0">
        <div className="flex flex-wrap items-center gap-1.5">
          <span className={`chip !py-1 !px-2.5 !text-[11px] ${quality.level === "fraca" ? "!bg-red-100 !text-red-700" : quality.level === "regular" ? "!bg-amber-100 !text-amber-700" : ""}`}>
            <span className="inline-flex items-center gap-1"><Icon name="signal" className="size-3.5" /> {quality.label}</span>
          </span>
          <button className="btn-ghost !py-1 !px-2.5 text-[11px]" onClick={p.onToggleMic}>{p.mic ? "Mudo" : "Ligar mic"}</button>
          <button className="btn-ghost !py-1 !px-2.5 text-[11px]" onClick={p.onToggleCam}>{p.cam ? "Desligar câm." : "Ligar câm."}</button>
          <button className="btn-ghost !py-1 !px-2.5 text-[11px]" onClick={p.onReconnect}><span className="inline-flex items-center gap-1"><Icon name="refresh" className="size-3.5" /> Reconectar</span></button>
        </div>
        {(p.devices.cameras.length > 1 || p.devices.mics.length > 1) && (
          <div className="flex flex-wrap gap-1.5">
            {p.devices.cameras.length > 1 && (
              <select className="input !py-1 !px-2 text-[11px] !w-auto" aria-label="Câmera"
                onChange={(e) => p.onSelectDevice("video", e.target.value)}>
                {p.devices.cameras.map((d, i) => <option key={d.deviceId} value={d.deviceId}>{d.label || `Câmera ${i + 1}`}</option>)}
              </select>
            )}
            {p.devices.mics.length > 1 && (
              <select className="input !py-1 !px-2 text-[11px] !w-auto" aria-label="Microfone"
                onChange={(e) => p.onSelectDevice("audio", e.target.value)}>
                {p.devices.mics.map((d, i) => <option key={d.deviceId} value={d.deviceId}>{d.label || `Microfone ${i + 1}`}</option>)}
              </select>
            )}
          </div>
        )}
        <p className="text-slate-500 leading-snug">Precisa de ajuda? Use o suporte no painel após a consulta. Emergência: <strong>192 (SAMU)</strong>.</p>
      </div>
    </aside>
  );
}
