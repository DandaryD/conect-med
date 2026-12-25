import {rpcAdmin} from "@/lib/backoffice-server";
import {clampPage} from "@/lib/backoffice";
export async function GET(r:Request){const u=new URL(r.url);const p=clampPage(u.searchParams.get("limit"),u.searchParams.get("offset"));return rpcAdmin(r,"ops:read","admin_ops_snapshot",{p_limit:p.limit,p_offset:p.offset,p_query:u.searchParams.get("q")??""});}
