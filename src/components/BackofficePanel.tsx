"use client";
import { useCallback, useEffect, useState } from "react";
// Backoffice denso, sem Liquid Glass: consome só /api/admin/* (RBAC no servidor).
export default function BackofficePanel({view}:{view:"ops"|"editorial"|"catalog"|"prescriptions"|"backoffice-audit"}){
 const [data,setData]=useState<unknown>(null);const [err,setErr]=useState("");
 const [title,setTitle]=useState("");const [body,setBody]=useState("");
 const path=view==="backoffice-audit"?"audit":view;
 const load=useCallback(async()=>{const r=await fetch(`/api/admin/${path}`);const j=await r.json().catch(()=>({}));
  if(!r.ok){setErr(j.error||"Indisponível. Migration do backoffice aplicada?");return;}setData(j.data);},[path]);
 useEffect(()=>{void load();},[load]);
 async function create(){const r=await fetch("/api/admin/editorial",{method:"POST",headers:{"content-type":"application/json"},body:JSON.stringify({title,body,category:"geral"})});
  const j=await r.json().catch(()=>({}));if(!r.ok){setErr(j.error||"Falha ao salvar.");return;}setTitle("");setBody("");void load();}
 return <div className="card mt-5 grid gap-4">
  <p className="text-sm text-slate-600">Backoffice separado via <code>/api/admin/{path}</code>. Sem conteúdo clínico privado nas listagens. 2FA TOTP: pendente de enrollment MFA, sem bypass.</p>
  {err&&<p className="text-sm text-red-700" role="alert">{err}</p>}
  {view==="editorial"&&<div className="grid gap-2"><input className="input" placeholder="Título do artigo" value={title} onChange={e=>setTitle(e.target.value)}/>
   <textarea className="input" rows={5} placeholder="Conteúdo em rascunho" value={body} onChange={e=>setBody(e.target.value)}/>
   <button className="btn w-fit" onClick={create}>Salvar rascunho</button></div>}
  <pre className="overflow-auto text-xs bg-slate-50 rounded-xl p-4">{data===null?"Carregando…":JSON.stringify(data,null,2)}</pre>
 </div>;
}
