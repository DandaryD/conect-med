
// Backoffice separado: RBAC próprio, deny-by-default. Papéis legados do
// users.admin_role são mapeados; médico/paciente nunca têm permissão admin.
export const BACKOFFICE_ROLES=["SUPER_ADMIN"] as const; // perfil único: Superadministradora
export type BackofficeRole=typeof BACKOFFICE_ROLES[number];
export const BACKOFFICE_PERMISSIONS=["ops:read","users:read","editorial:read","editorial:write","editorial:approve","catalog:read","catalog:write","prescriptions:read","audit:read","finance:read"] as const;
export type BackofficePermission=typeof BACKOFFICE_PERMISSIONS[number];
const MAP:Record<string,BackofficeRole>={superadmin:"SUPER_ADMIN",SUPER_ADMIN:"SUPER_ADMIN"};
export const backofficeRoleOf=(r?:string|null):BackofficeRole|null=>r?MAP[r]??null:null;
const PERMS:Record<BackofficeRole,BackofficePermission[]>={SUPER_ADMIN:[...BACKOFFICE_PERMISSIONS]};
export const hasBackofficePermission=(role:BackofficeRole|null,p:BackofficePermission)=>!!role&&PERMS[role].includes(p);
export const maskEmail=(e?:string|null)=>{if(!e||!e.includes("@"))return"—";const[a,b]=e.split("@");return `${a.slice(0,2)}***@${b}`};
export const maskPhone=(v?:string|null)=>{const d=(v??"").replace(/\D/g,"");return d.length>=8?`***${d.slice(-4)}`:"—"};
export const EDITORIAL_STATES=["DRAFT","CLINICAL_REVIEW","CHANGES_REQUESTED","APPROVED","PUBLISHED","ARCHIVED"] as const;
export type EditorialState=typeof EDITORIAL_STATES[number];
const NEXT:Record<EditorialState,EditorialState[]>={DRAFT:["CLINICAL_REVIEW","ARCHIVED"],CLINICAL_REVIEW:["CHANGES_REQUESTED","APPROVED"],CHANGES_REQUESTED:["CLINICAL_REVIEW","ARCHIVED"],APPROVED:["PUBLISHED","ARCHIVED"],PUBLISHED:["ARCHIVED"],ARCHIVED:[]};
export const canTransitionEditorial=(a:EditorialState,b:EditorialState)=>NEXT[a].includes(b);
const SECRET=/password|senha|token|secret|totp|pdf|hash/i;
export function sanitizeAuditState(v:unknown):unknown{
 if(Array.isArray(v))return v.map(sanitizeAuditState);
 if(v&&typeof v==="object")return Object.fromEntries(Object.entries(v as Record<string,unknown>).filter(([k])=>!SECRET.test(k)).map(([k,x])=>[k,sanitizeAuditState(x)]));
 return v;
}
export const clampPage=(limit?:string|null,offset?:string|null)=>({limit:Math.min(100,Math.max(1,Number(limit)||25)),offset:Math.max(0,Number(offset)||0)});
