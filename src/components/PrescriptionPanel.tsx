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

  // Estado independente da seção Medicamentos
  const [medQuery, setMedQuery] = useState("");
  const [medResults, setMedResults] = useState<MedicationCatalogItem[]>([]);
  const [selectedMed, setSelectedMed] = useState<MedicationCatalogItem | null>(null);
  const [medFreeText, setMedFreeText] = useState(false);
  const [medName, setMedName] = useState("");
  const [medDosage, setMedDosage] = useState("");
  const [medQuantity, setMedQuantity] = useState("");

  // Estado independente da aba Exames
  const [examName, setExamName] = useState("");
  const [examIndication, setExamIndication] = useState("");
  const [examInstructions, setExamInstructions] = useState("");

  const [revokeReason, setRevokeReason] = useState("");
  const searchTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const searchAbort = useRef<AbortController | null>(null);

  useEffect(() => {
    return () => {
      if (searchTimer.current) clearTimeout(searchTimer.current);
      searchAbort.current?.abort();
    };
  }, []);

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
    setMedQuery(value);
    setSelectedMed(null);
    if (searchTimer.current) clearTimeout(searchTimer.current);
    searchAbort.current?.abort();
    if (value.trim().length < 2) { setMedResults([]); return; }
    searchTimer.current = setTimeout(async () => {
      const controller = new AbortController();
      searchAbort.current = controller;
      try {
        const response = await fetch(
          `/api/medicamentos/busca?q=${encodeURIComponent(value)}`,
          { signal: controller.signal },
        );
        const body = await response.json().catch(() => ({ items: [] }));
        if (!controller.signal.aborted) {
          setMedResults(Array.isArray(body.items) ? body.items : []);
        }
      } catch (err) {
        if ((err as { name?: string })?.name !== "AbortError") {
          setMedResults([]);
        }
      }
    }, 250);
  }

  function pickMedication(med: MedicationCatalogItem) {
    setSelectedMed(med);
    setMedFreeText(false);
    setMedName(med.commercial_name);
    setMedQuery(`${med.commercial_name} — ${med.presentation}`);
    setMedResults([]);
    if (med.default_dosage_reference) setMedDosage(med.default_dosage_reference);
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

  function buildPendingMedication() {
    const useManual = medFreeText || !selectedMed;
    const resolvedName = (
      medFreeText ? medName : selectedMed?.commercial_name ?? medQuery
    ).trim();
    return {
      itemKind: "medication" as const,
      catalogMedicationId: useManual ? null : selectedMed?.id ?? null,
      freeText: useManual,
      name: resolvedName,
      dosageText: medDosage.trim(),
      quantity: medQuantity.trim(),
      instructions: undefined,
    };
  }

  function buildPendingExam() {
    return {
      itemKind: "exam" as const,
      catalogMedicationId: null,
      freeText: true,
      name: examName.trim(),
      dosageText: examIndication.trim(),
      quantity: "",
      instructions: examInstructions.trim() || undefined,
    };
  }

  function clearMedicationFields() {
    setMedQuery("");
    setMedResults([]);
    setMedName("");
    setMedDosage("");
    setMedQuantity("");
    setSelectedMed(null);
    setMedFreeText(false);
  }

  function clearExamFields() {
    setExamName("");
    setExamIndication("");
    setExamInstructions("");
  }

  async function saveItemToDraft(
    sb: NonNullable<ReturnType<typeof getSupabase>>,
    item: ReturnType<typeof buildPendingMedication> | ReturnType<typeof buildPendingExam>,
  ): Promise<string | null> {
    if (!prescription) return "Rascunho não encontrado.";
    const validation = validatePrescriptionItem(item);
    if (validation) return validation;
    const { error: rpcError } = await sb.rpc("add_prescription_item", {
      p_prescription_id: prescription.id,
      p_item_kind: item.itemKind,
      p_catalog_medication_id: item.catalogMedicationId,
      p_free_text: item.freeText,
      p_name: item.name,
      p_active_ingredient: item.freeText ? null : selectedMed?.active_ingredient ?? null,
      p_presentation: item.freeText ? null : selectedMed?.presentation ?? null,
      p_dosage_text: item.dosageText,
      p_route: null,
      p_frequency: null,
      p_duration: null,
      p_quantity: item.quantity || null,
      p_continuous_use: false,
      p_instructions: item.instructions ?? null,
    });
    return rpcError ? rpcError.message : null;
  }

  async function addMedicationItem() {
    if (!prescription) return;
    const sb = getSupabase();
    if (!sb) return;
    setBusy(true); setError(""); setNotice("");
    const err = await saveItemToDraft(sb, buildPendingMedication());
    if (err) { setError(err); setBusy(false); return; }
    clearMedicationFields();
    setNotice("Medicamento adicionado ao rascunho.");
    await load();
    setBusy(false);
  }

  async function addExamItem() {
    if (!prescription) return;
    const sb = getSupabase();
    if (!sb) return;
    setBusy(true); setError(""); setNotice("");
    const err = await saveItemToDraft(sb, buildPendingExam());
    if (err) { setError(err); setBusy(false); return; }
    if (prescription.items.length === 0 && recipeType === "simple") {
      setRecipeType("exam_request");
    }
    clearExamFields();
    setNotice("Exame adicionado ao rascunho.");
    await load();
    setBusy(false);
  }

  async function removeItem(itemId: string) {
    if (!prescription) return;
    const sb = getSupabase();
    if (!sb) return;
    const { error: rpcError } = await sb.rpc("delete_prescription_item", { p_item_id: itemId });
    if (rpcError) { setError(rpcError.message); return; }
    setPrescription({
      ...prescription,
      items: prescription.items.filter((item) => item.id !== itemId),
    });
    setNotice("Item removido do rascunho.");
  }

  async function sign() {
    if (!prescription) return;
    setBusy(true); setError(""); setNotice("Preparando documento…");
    const sb = getSupabase();
    if (!sb) { setBusy(false); setNotice(""); return; }

    // Inclui automaticamente qualquer medicamento e/ou exame preenchido
    // caso o médico clique direto em "Assinar e emitir".
    let currentItemsCount = prescription.items.length;
    const pendingMed = buildPendingMedication();
    if (pendingMed.name) {
      setNotice("Salvando medicamento no rascunho…");
      const err = await saveItemToDraft(sb, pendingMed);
      if (err) { setError(err); setNotice(""); setBusy(false); return; }
      clearMedicationFields();
      currentItemsCount += 1;
    }

    const pendingExam = buildPendingExam();
    if (pendingExam.name) {
      setNotice("Salvando exame no rascunho…");
      const err = await saveItemToDraft(sb, pendingExam);
      if (err) { setError(err); setNotice(""); setBusy(false); return; }
      clearExamFields();
      currentItemsCount += 1;
    }

    if (currentItemsCount === 0) {
      setError("Preencha e adicione ao menos um medicamento ou exame antes de assinar e enviar ao paciente.");
      setNotice("");
      setBusy(false);
      return;
    }

    setNotice("Salvando orientações e tipo de receituário…");
    if (!(await saveHeader())) { setNotice(""); setBusy(false); return; }
    setNotice("Assinando e emitindo documento…");
    const response = await fetch(`/api/prescricoes/${prescription.id}/assinar`, { method: "POST" });
    const body = await response.json().catch(() => ({}));
    if (!response.ok) {
      setError(body.error ?? "Falha ao assinar.");
      setNotice("");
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
                    <span className="chip ml-2">
                      {item.itemKind === "exam" ? "Exame" : "Medicamento"}
                    </span>
                    {item.freeText && item.itemKind === "medication" && (
                      <span className="chip ml-1.5">item manual</span>
                    )}
                    <br />{item.dosageText}
                    {item.quantity ? ` · Qtd.: ${item.quantity}` : ""}
                    {item.instructions && (
                      <>
                        <br />
                        <span className="text-slate-600">Preparo/obs.: {item.instructions}</span>
                      </>
                    )}
                  </div>
                  <button className="text-red-600 font-semibold" onClick={() => removeItem(item.id)}>
                    Remover
                  </button>
                </li>
              ))}
            </ul>
          )}

          <section className="rounded-2xl border border-violet-100 bg-white/70 p-4 grid gap-3">
            <h4 className="text-sm font-extrabold text-slate-900">Medicamentos</h4>
            {!medFreeText ? (
              <div className="relative">
                <label className="label">Buscar medicamento (catálogo Anvisa)</label>
                <input
                  className="input glass-search"
                  value={medQuery}
                  onChange={(e) => onSearch(e.target.value)}
                  placeholder="Nome comercial ou princípio ativo…"
                />
                {medResults.length > 0 && (
                  <ul className="absolute z-10 mt-1 w-full card !p-2 grid gap-1 max-h-64 overflow-auto">
                    {medResults.map((med) => (
                      <li key={med.id}>
                        <button
                          type="button"
                          className="w-full text-left rounded-xl px-3 py-2 hover:bg-violet-50 text-sm"
                          onClick={() => pickMedication(med)}
                        >
                          <strong>{med.commercial_name}</strong> — {med.presentation}
                          <br /><span className="text-slate-500">{med.active_ingredient}</span>
                        </button>
                      </li>
                    ))}
                  </ul>
                )}
                {medQuery.trim().length >= 2 && !selectedMed && medResults.length === 0 && (
                  <p className="text-xs text-slate-500 mt-1.5">
                    Não encontrado no catálogo — será adicionado como item manual ao clicar em Adicionar.
                  </p>
                )}
                <button
                  type="button"
                  className="text-sm text-brand font-semibold mt-2"
                  onClick={() => {
                    setMedFreeText(true);
                    setSelectedMed(null);
                    setMedName(medQuery.trim());
                  }}
                >
                  Digitar item livre (manipulado / fora do catálogo)
                </button>
              </div>
            ) : (
              <div className="grid gap-1">
                <label className="text-sm">Medicamento (item manual)
                  <input
                    className="input mt-1"
                    value={medName}
                    onChange={(e) => setMedName(e.target.value)}
                    placeholder="Nome e apresentação"
                  />
                </label>
                <button
                  type="button"
                  className="text-sm text-brand font-semibold text-left"
                  onClick={() => {
                    setMedFreeText(false);
                    setMedQuery(medName.trim());
                  }}
                >
                  Voltar para busca no catálogo Anvisa
                </button>
              </div>
            )}

            <label className="text-sm">Posologia (revisada por você)
              <textarea
                className="input mt-1"
                rows={2}
                value={medDosage}
                onChange={(e) => setMedDosage(e.target.value)}
                placeholder="Ex.: 1 comprimido de 6/6h por 3 dias"
              />
              {selectedMed?.default_dosage_reference && (
                <span className="text-xs text-amber-700">
                  Referência de bula — revise e ajuste antes de emitir.
                </span>
              )}
            </label>

            <label className="text-sm">Quantidade
              <input
                className="input mt-1"
                value={medQuantity}
                onChange={(e) => setMedQuantity(e.target.value)}
                placeholder="Ex.: 1 caixa"
              />
            </label>

            <button type="button" className="btn-ghost !py-2.5 text-sm" disabled={busy} onClick={addMedicationItem}>
              Adicionar medicamento ao rascunho
            </button>
          </section>

          <section className="rounded-2xl border border-violet-100 bg-white/70 p-4 grid gap-3">
            <h4 className="text-sm font-extrabold text-slate-900">Exames</h4>
            <label className="text-sm">Exame solicitado
              <input
                className="input mt-1"
                value={examName}
                onChange={(e) => setExamName(e.target.value)}
                placeholder="Ex.: Hemograma completo"
              />
            </label>

            <label className="text-sm">Indicação clínica / justificativa
              <textarea
                className="input mt-1"
                rows={2}
                value={examIndication}
                onChange={(e) => setExamIndication(e.target.value)}
                placeholder="Ex.: Investigação de anemia / avaliação de rotina"
              />
            </label>

            <label className="text-sm">Preparo / observações (opcional)
              <input
                className="input mt-1"
                value={examInstructions}
                onChange={(e) => setExamInstructions(e.target.value)}
                placeholder="Ex.: Jejum de 8 horas"
              />
            </label>

            <button type="button" className="btn-ghost !py-2.5 text-sm" disabled={busy} onClick={addExamItem}>
              Adicionar exame ao rascunho
            </button>
          </section>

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
