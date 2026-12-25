
import { requireBackoffice, adminJson } from "@/lib/backoffice-server";
export async function GET(r:Request){const c=await requireBackoffice(r,"ops:read");if("error"in c)return c.error;
 return adminJson({role:c.role,name:c.profile?.name,totp:{status:"pendente",note:"2FA TOTP ainda não ligado: exige enrollment no Supabase Auth/MFA e migration aplicada. Nenhum bypass em produção."}});}
