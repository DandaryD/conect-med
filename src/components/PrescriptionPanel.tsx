"use client";
import { useCallback, useEffect, useRef, useState } from "react";
import Icon from "@/components/Icon";
import { getSupabase } from "@/lib/supabase";
import {
  RECIPE_TYPE_LABELS,
  validatePrescriptionItem,
  type MedicationCatalogItem,
  type Prescription,
  type RecipeType,
} from "@/lib/prescriptions";

// Painel de prescrição do médico: rascunho durante a consulta, busca no
// catálogo Anvisa com autocomplete + item livre, assinatura ao finalizar.
// Prescrição 100% manual — a posologia de referência da bula é editável
// e exige revisão do médico antes de emitir.
export default function PrescriptionPanel({
  appointmentId,
  appointmentStatus,
  embedded = false,
  onSigned,
}: {
  appointmentId: string;
  appointmentStatus: string;
  embedded?: boolean;
  onSigned?: (prescription: Prescription) => void;
}) {
  const [prescription, setPrescription] = useState<Prescription | null>(null);
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");
  const [recipeType, setRecipeType] = useState<RecipeType>("simple");
  const [notes, setNotes] = useState("");
  const [cid, setCid] = useState("");

  const [query, setQuery] = useState("");
  const [results, setResults] = useState<MedicationCatalogItem[]>([]);
  const [selectedMed, setSelectedMed] = useState<MedicationCatalogItem | null>(null);
  const [freeText, setFreeText] = useState(false);
  const [itemKind, setItemKind] = useState<"medication" | "exam">("medication");
  const [itemName, setItemName] = useState("");
  const [dosage, setDosage] = useState("");
  const [quantity, setQuantity] = useState("");
  const [revokeReason, setRevokeReason] = useState("");
  const searchTimer = useRef<ReturnType<typeof setTimeout> | null>(null);

  const load = useCallback(async () => {
    const sb = getSupabase();
    if (!sb) { setLoading(false); return; }
    const { data, error: listError } = await sb.rpc("list_my_prescriptions");
    if (listError) {
      setError("Prescrições ainda não disponíveis (migration pendente no banco).");
      setLoading(false);
      return;
    }
    const mine = (Array.isArray(data) ? data : []).filter(
      (row: { appointmentId: string }) => row.appointmentId === appointmentId,
    );
    const current = mine.find((row: { status: string }) => row.status === "draft")
      ?? mine[0];
    if (current) {
      const { data: detail } = await sb.rpc("get_prescription", {
        p_prescription_id: current.id,
      });
      if (detail) {
        const loaded = detail as Prescription;
        setPrescription(loaded);
        setRecipeType(loaded.recipeType);
        setNotes(loaded.clinicalNotes ?? "");
        setCid(loaded.cidCode ?? "");
      }
    }
    setLoading(false);
  }, [appointmentId]);

  useEffect(() => { load(); }, [load]);

  async function createDraft() {
    const sb = getSupabase();
    if (!sb) return;
    setBusy(true); setError("");
    const { data, error: rpcError } = await sb.rpc("create_prescription_draft", {
      p_appointment_id: appointmentId,
      p_recipe_type: recipeType,
    });
    if (rpcError) { setError(rpcError.message); setBusy(false); return; }
    const { data: detail } = await sb.rpc("get_prescription", { p_prescription_id: data });
    if (detail) setPrescription(detail as Prescription);
    setNotice("Rascunho criado. O paciente não vê nada até você assinar.");
    setBusy(false);
  }

  function onSearch(value: string) {
    setQuery(value);
    setSelectedMed(null);
    if (searchTimer.current) clearTimeout(searchTimer.current);
    if (value.trim().length < 2) { setResults([]); return; }
    searchTimer.current = setTimeout(async () => {
      const response = await fetch(`/api/medicamentos/busca?q=${encodeURIComponent(value)}`);
      const body = await response.json().catch(() => ({ items: [] }));
      setResults(Array.isArray(body.items) ? body.items : []);
    }, 250);
  }

  function pickMedication(med: MedicationCatalogItem) {
    setSelectedMed(med);
    setFreeText(false);
    setItemName(med.commercial_name);
    setQuery(`${med.commercial_name} — ${med.presentation}`);
    setResults([]);
    if (med.default_dosage_reference) setDosage(med.default_dosage_reference);
  }

  async function saveHeader(): Promise<boolean> {
    if (!prescription) return false;
    const sb = getSupabase();
    if (!sb) return false;
    const { data, error: rpcError } = await sb.rpc("update_prescription_draft", {
      p_prescription_id: prescription.id,
      p_version: prescription.version,
      p_recipe_type: recipeType,
      p_clinical_notes: notes,
      p_cid_code: cid.trim(),
    });
    if (rpcError) { setError(rpcError.message); return false; }
    setPrescription({ ...prescription, version: data as number, recipeType, clinicalNotes: notes || null, cidCode: cid.trim() || null });
    return true;
  }

  async function addItem() {
    if (!prescription) return;
    const item = {
      itemKind,
      catalogMedicationId: freeText ? null : selectedMed?.id ?? null,
      freeText: itemKind === "exam" ? true : freeText,
      name: itemName,
      dosageText: dosage,
      quantity,
    };
    const validation = validatePrescriptionItem(item);
    if (validation) { setError(validation); return; }
    const sb = getSupabase();
    if (!sb) return;
    setBusy(true); setError("");
    const { error: rpcError } = await sb.rpc("add_prescription_item", {
      p_prescription_id: prescription.id,
      p_item_kind: itemKind,
      p_catalog_medication_id: item.catalogMedicationId,
      p_free_text: item.freeText,
      p_name: itemName,
      p_active_ingredient: selectedMed?.active_ingredient ?? null,
      p_presentation: selectedMed?.presentation ?? null,
      p_dosage_text: dosage,
      p_route: null,
      p_frequency: null,
      p_duration: null,
      p_quantity: quantity || null,
      p_continuous_use: false,
      p_instructions: null,
    });
    if (rpcError) { setError(rpcError.message); setBusy(false); return; }
    setQuery(""); setItemName(""); setDosage(""); setQuantity("");
    setSelectedMed(null); setFreeText(false);
    setNotice("Item adicionado ao rascunho.");
    await load();
    setBusy(false);
  }

  async function removeItem(itemId: string) {
    const sb = getSupabase();
    if (!sb) return;
    const { error: rpcError } = await sb.rpc("delete_prescription_item", { p_item_id: itemId });
    if (rpcError) { setError(rpcError.message); return; }
    await load();
  }

  async function sign() {
    if (!prescription) return;
    setBusy(true); setError(""); setNotice("");
    const sb = getSupabase();
    if (!sb) { setBusy(false); return; }

    // Se o médico preencheu um medicamento/exame mas clicou direto em
    // "Assinar e emitir", inclui o item automaticamente antes de assinar.
    let currentItemsCount = prescription.items.length;
    if (itemName.trim()) {
      const pending = {
        itemKind,
        catalogMedicationId: freeText ? null : selectedMed?.id ?? null,
        freeText: itemKind === "exam" ? true : freeText,
        name: itemName,
        dosageText: dosage,
        quantity,
      };
      const validation = validatePrescriptionItem(pending);
      if (validation) { setError(validation); setBusy(false); return; }
      const { error: itemError } = await sb.rpc("add_prescription_item", {
        p_prescription_id: prescription.id,
        p_item_kind: itemKind,
        p_catalog_medication_id: pending.catalogMedicationId,
        p_free_text: pending.freeText,
        p_name: itemName,
        p_active_ingredient: selectedMed?.active_ingredient ?? null,
        p_presentation: selectedMed?.presentation ?? null,
        p_dosage_text: dosage,
        p_route: null,
        p_frequency: null,
        p_duration: null,
        p_quantity: quantity || null,
        p_continuous_use: false,
        p_instructions: null,
      });
      if (itemError) { setError(itemError.message); setBusy(false); return; }
      setQuery(""); setItemName(""); setDosage(""); setQuantity("");
      setSelectedMed(null); setFreeText(false);
      currentItemsCount += 1;
    }

    if (currentItemsCount === 0) {
      setError("Preencha e adicione ao menos um medicamento ou exame antes de assinar e enviar ao paciente.");
      setBusy(false);
      return;
    }

    if (!(await saveHeader())) { setBusy(false); return; }
    const response = await fetch(`/api/prescricoes/${prescription.id}/assinar`, { method: "POST" });
    const body = await response.json().catch(() => ({}));
    if (!response.ok) {
      setError(body.error ?? "Falha ao assinar.");
      setBusy(false);
      return;
    }
    const signed = body.prescription as Prescription;
    setPrescription(signed);
    setNotice("Receita/exame assinado e enviado. O paciente já pode baixar na aba Documentos ou no painel dele.");
    onSigned?.(signed);
    setBusy(false);
  }

  async function revoke() {
    if (!prescription) return;
    const sb = getSupabase();
    if (!sb) return;
    setBusy(true); setError("");
    const { error: rpcError } = await sb.rpc("revoke_prescription", {
      p_prescription_id: prescription.id,
      p_reason: revokeReason,
    });
    if (rpcError) { setError(rpcError.message); setBusy(false); return; }
    setNotice("Receita revogada. Para corrigir, crie um novo rascunho e emita outra.");
    await load();
    setBusy(false);
  }

  if (loading) return <p className="text-sm text-slate-500 mt-4">Carregando prescrição…</p>;
  const canPrescribe = ["in_progress", "completed"].includes(appointmentStatus);

  return (
    <div className={embedded ? "" : "mt-6 border-t border-violet-100 pt-5"}>
      <h3 className="flex items-center gap-2 font-extrabold"><Icon name="pill" className="size-5 text-brand" /> Prescrição e rascunho</h3>
      {error && <p className="text-sm text-red-600 mt-2">{error}</p>}
      {notice && <p className="text-sm text-emerald-700 mt-2">{notice}</p>}

      {!prescription && (
        <div className="mt-3">
          <p className="text-sm text-slate-600">
            Monte o rascunho durante a consulta e assine ao finalizar.
            O paciente só vê a receita depois de assinada.
          </p>
          <button className="btn !py-2.5 text-sm mt-3" disabled={busy || !canPrescribe} onClick={createDraft}>
            Criar rascunho de prescrição
          </button>
          {!canPrescribe && (
            <p className="text-xs text-slate-400 mt-2">Disponível durante ou após a consulta.</p>
          )}
        </div>
      )}

      {prescription && prescription.status === "draft" && (
        <div className="grid gap-3 mt-3">
          <div className="grid sm:grid-cols-2 gap-3">
            <label className="text-sm">Tipo de receituário
              <select className="input mt-1" value={recipeType}
                onChange={(e) => setRecipeType(e.target.value as RecipeType)}>
                {Object.entries(RECIPE_TYPE_LABELS).map(([value, label]) => (
                  <option key={value} value={value}>{label}</option>
                ))}
              </select>
            </label>
            <label className="text-sm">CID (opcional)
              <input className="input mt-1" value={cid} onChange={(e) => setCid(e.target.value)}
                placeholder="Opcional — ex.: J06.9" maxLength={16} />
            </label>
          </div>

          {prescription.items.length > 0 && (
            <ul className="grid gap-2">
              {prescription.items.map((item, index) => (
                <li key={item.id} className="rounded-2xl bg-violet-50 px-4 py-3 text-sm flex gap-3">
                  <div className="flex-1">
                    <strong>{index + 1}. {item.name}</strong>
                    {item.presentation ? ` — ${item.presentation}` : ""}
                    {item.freeText && <span className="chip ml-2">item manual</span>}
                    <br />{item.dosageText}
                    {item.quantity ? ` · Qtd.: ${item.quantity}` : ""}
                  </div>
                  <button className="text-red-600 font-semibold" onClick={() => removeItem(item.id)}>
                    Remover
                  </button>
                </li>
              ))}
            </ul>
          )}

          <div className="glass-segmented">
            <button className={itemKind === "medication" ? "btn !py-2 text-sm" : "btn-ghost !py-2 text-sm"}
              onClick={() => {
                setItemKind("medication");
                if (recipeType === "exam_request" && prescription.items.length === 0) setRecipeType("simple");
              }}>Medicamentos</button>
            <button className={itemKind === "exam" ? "btn !py-2 text-sm" : "btn-ghost !py-2 text-sm"}
              onClick={() => {
                setItemKind("exam");
                setFreeText(true);
                if (recipeType === "simple" && prescription.items.length === 0) setRecipeType("exam_request");
              }}>Exames</button>
          </div>

          {itemKind === "medication" && !freeText && (
            <div className="relative">
              <label className="label">Buscar medicamento (catálogo Anvisa)</label>
              <input className="input glass-search" value={query} onChange={(e) => onSearch(e.target.value)}
                placeholder="Nome comercial ou princípio ativo…" />
              {results.length > 0 && (
                <ul className="absolute z-10 mt-1 w-full card !p-2 grid gap-1 max-h-64 overflow-auto">
                  {results.map((med) => (
                    <li key={med.id}>
                      <button className="w-full text-left rounded-xl px-3 py-2 hover:bg-violet-50 text-sm"
                        onClick={() => pickMedication(med)}>
                        <strong>{med.commercial_name}</strong> — {med.presentation}
                        <br /><span className="text-slate-500">{med.active_ingredient}</span>
                      </button>
                    </li>
                  ))}
                </ul>
              )}
              <button className="text-sm text-brand font-semibold mt-2"
                onClick={() => { setFreeText(true); setSelectedMed(null); setItemName(""); }}>
                Digitar item livre (manipulado / fora do catálogo)
              </button>
            </div>
          )}

          {(freeText || itemKind === "exam") && (
            <label className="text-sm">{itemKind === "exam" ? "Exame solicitado" : "Medicamento (item manual)"}
              <input className="input mt-1" value={itemName} onChange={(e) => setItemName(e.target.value)}
                placeholder={itemKind === "exam" ? "Ex.: Hemograma completo" : "Nome e apresentação"} />
            </label>
          )}

          <label className="text-sm">
            {itemKind === "exam" ? "Orientação / justificativa" : "Posologia (revisada por você)"}
            <textarea className="input mt-1" rows={2} value={dosage}
              onChange={(e) => setDosage(e.target.value)}
              placeholder="Ex.: 1 comprimido de 6/6h por 3 dias" />
            {selectedMed?.default_dosage_reference && (
              <span className="text-xs text-amber-700">
                Referência de bula — revise e ajuste antes de emitir.
              </span>
            )}
          </label>
          <label className="text-sm">Quantidade
            <input className="input mt-1" value={quantity} onChange={(e) => setQuantity(e.target.value)}
              placeholder="Ex.: 1 caixa" />
          </label>
          <button className="btn-ghost !py-2.5 text-sm" disabled={busy} onClick={addItem}>
            Adicionar item ao rascunho
          </button>

          <label className="text-sm">Orientações gerais
            <textarea className="input mt-1" rows={2} value={notes}
              onChange={(e) => setNotes(e.target.value)} />
          </label>
          <div className="flex flex-wrap gap-2.5">
            <button className="btn !py-2.5 text-sm" disabled={busy} onClick={sign}>
              Assinar e emitir
            </button>
            <a className="btn-ghost !py-2.5 text-sm" href={`/api/prescricoes/${prescription.id}/pdf`}>
              Pré-visualizar PDF (rascunho)
            </a>
          </div>
          <p className="text-xs text-slate-400">
            Depois de assinada, a receita é imutável: correção exige revogar e emitir uma nova.
          </p>
        </div>
      )}

      {prescription && prescription.status !== "draft" && (
        <div className="grid gap-3 mt-3 text-sm">
          <p>
            Status: <strong>{prescription.status === "signed" ? "Assinada e emitida" : prescription.status === "revoked" ? "REVOGADA" : prescription.status}</strong>
            {prescription.verificationCode && <> · Código: <strong>{prescription.verificationCode}</strong></>}
          </p>
          {prescription.items.map((item, index) => (
            <p key={item.id} className="rounded-2xl bg-violet-50 px-4 py-3">
              <strong>{index + 1}. {item.name}</strong>{item.presentation ? ` — ${item.presentation}` : ""}
              <br />{item.dosageText}
            </p>
          ))}
          {prescription.content && prescription.items.length === 0 && (
            <p className="rounded-2xl bg-violet-50 px-4 py-3 whitespace-pre-line">{prescription.content}</p>
          )}
          <div className="flex flex-wrap gap-2.5">
            <a className="btn-ghost !py-2.5 text-sm" href={`/api/prescricoes/${prescription.id}/pdf`}>
              Baixar PDF
            </a>
            <button className="btn !py-2.5 text-sm" disabled={busy || !canPrescribe} onClick={createDraft}>
              {prescription.status === "revoked" ? "Nova prescrição" : "Nova receita / exame"}
            </button>
          </div>
          {prescription.status === "signed" && (
            <div className="flex flex-wrap gap-2">
              <input className="input flex-1 min-w-48" value={revokeReason}
                onChange={(e) => setRevokeReason(e.target.value)}
                placeholder="Motivo da revogação" />
              <button className="btn-ghost !py-2.5 text-sm !text-red-600 !border-red-200"
                disabled={busy} onClick={revoke}>
                Revogar receita
              </button>
            </div>
          )}
        </div>
      )}
    </div>
  );
}
