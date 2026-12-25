import { describe,it,expect } from "vitest";
import { backofficeRoleOf,hasBackofficePermission,canTransitionEditorial,sanitizeAuditState,maskEmail } from "@/lib/backoffice";
describe("backoffice",()=>{
 it("deny by default",()=>{expect(backofficeRoleOf("patient")).toBeNull();expect(hasBackofficePermission(null,"ops:read")).toBe(false);
  expect(hasBackofficePermission("FINANCE_ANALYST","editorial:approve")).toBe(false);
  expect(hasBackofficePermission("SUPER_ADMIN","audit:read")).toBe(true);});
 it("editorial e auditoria",()=>{expect(canTransitionEditorial("DRAFT","CLINICAL_REVIEW")).toBe(true);
  expect(canTransitionEditorial("DRAFT","PUBLISHED")).toBe(false);
  expect(sanitizeAuditState({title:"x",token:"y"})).toEqual({title:"x"});
  expect(maskEmail("sudo@example.com")).toBe("su***@example.com");});
});
