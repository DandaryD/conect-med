
import { NextResponse } from "next/server";
import { getSupabaseServer } from "./supabase-server";
import { backofficeRoleOf, hasBackofficePermission, type BackofficePermission } from "./backoffice";
// Fronteira /api/admin: sessão Supabase + role=admin + RBAC deny-by-default.
// Token de paciente/médico cai aqui com 403; sem sessão, 401.
export async function requireBackoffice(request:Request,permission:BackofficePermission){
 const sb=await getSupabaseServer();
 if(!sb)return{error:NextResponse.json({error:"Configuração incompleta."},{status:503})};
 const{data:{user}}=await sb.auth.getUser();
 if(!user)return{error:NextResponse.json({error:"Autenticação obrigatória."},{status:401})};
 const{data:profile}=await sb.from("users").select("role,status,admin_role,name,email").eq("id",user.id).maybeSingle();
 const role=profile?.role==="admin"&&profile.status==="active"?backofficeRoleOf(profile.admin_role??"superadmin"):null;
 if(!role||!hasBackofficePermission(role,permission))return{error:NextResponse.json({error:"Sem permissão administrativa."},{status:403})};
 if(request.method!=="GET"){
   const origin=request.headers.get("origin");
   if(origin&&origin!==new URL(request.url).origin)return{error:NextResponse.json({error:"Origem não permitida."},{status:403})};
 }
 return{sb,user,profile,role};
}
export const adminJson=(data:unknown,status=200)=>NextResponse.json(data,{status,headers:{"Cache-Control":"private, no-store","X-Content-Type-Options":"nosniff","Referrer-Policy":"no-referrer"}});
export async function rpcAdmin(request:Request,permission:BackofficePermission,fn:string,args:Record<string,unknown>={}){
 const ctx=await requireBackoffice(request,permission); if("error"in ctx)return ctx.error;
 const{data,error}=await ctx.sb.rpc(fn,args);
 if(error)return adminJson({error:error.message||"Falha no backoffice. Migration aplicada?"},400);
 return adminJson({data});
}
