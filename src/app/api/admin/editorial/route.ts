
import { rpcAdmin } from "@/lib/backoffice-server";
import { clampPage } from "@/lib/backoffice";
export async function GET(r:Request){const u=new URL(r.url);const p=clampPage(u.searchParams.get("limit"),u.searchParams.get("offset"));
 return rpcAdmin(r,"editorial:read","admin_editorial_list",{p_limit:p.limit,p_offset:p.offset,p_query:u.searchParams.get("q")??""});}
export async function POST(r:Request){const b=await r.json().catch(()=>({}));
 if(b.action==="transition")return rpcAdmin(r,b.to==="APPROVED"?"editorial:approve":"editorial:write","admin_editorial_transition",{p_id:b.id,p_to:b.to,p_reason:b.reason??""});
 return rpcAdmin(r,"editorial:write","admin_editorial_upsert",{p_id:b.id??null,p_title:String(b.title??"").slice(0,200),p_category:String(b.category??"geral").slice(0,60),p_specialty_id:b.specialtyId??null,p_body:String(b.body??"").slice(0,50000),p_reason:String(b.reason??"").slice(0,500)});}
