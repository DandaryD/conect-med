// Tipos centrais do Connect Med (espelham as tabelas do Supabase).
export type Role = "patient" | "professional" | "admin";
export type AppointmentStatus = "scheduled" | "waiting" | "in_progress" | "completed" | "cancelled";
export type PaymentStatus = "pending" | "paid" | "failed" | "refunded" | "waived";
export type PaymentMethod = "pix" | "card";

export interface User { id: string; name: string; email: string; role: Role; adminRole?: AdminRole; }
export interface Specialty { id: string; name: string; icon: string; description: string; priceCents: number; color: string; }
export type ProfessionalStatus = "pending" | "in_review" | "correction_requested" | "approved" | "rejected" | "suspended" | "inactive";
export interface Professional {
  id: string; name: string; specialtyId: string; specialtyIds?: string[]; council: string; // ex.: CRM-SP 123456
  bio: string; rating: number; reviews: number; priceCents: number;
  approved: boolean; online: boolean; nextSlots: string[];
  email?: string; phone?: string; category?: string; rqeNumber?: string; status?: ProfessionalStatus;
  createdAt?: string; modalities?: string[]; documents?: string[]; reviewNote?: string;
}
export interface PatientRecord { id:string; name:string; email:string; phone?:string; cpf?:string; createdAt:string; lastAccess?:string; status:"active"|"suspended"|"inactive"; plan?:string; }
export type TicketStatus="open"|"in_progress"|"waiting_user"|"waiting_internal"|"resolved"|"closed";
export interface SupportTicket { id:string; protocol:string; requesterName:string; requesterEmail:string; requesterType:"patient"|"professional"; category:string; subject:string; description:string; priority:"low"|"normal"|"high"|"critical"; status:TicketStatus; assignee?:string; createdAt:string; updatedAt:string; messages:{author:string; body:string; internal?:boolean; createdAt:string}[]; }
export interface AuditEntry { id:string; actor:string; action:string; entity:string; entityId:string; justification?:string; result:string; createdAt:string; }
export type AdminRole="superadmin"; // 3 perfis: paciente, médico (professional) e Superadministradora
export interface Appointment {
  id: string; patientName: string; patientEmail: string; professionalId: string;
  specialtyId: string; date: string; time: string; status: AppointmentStatus;
  reason: string; kind: "scheduled" | "urgent"; createdAt: string;
  paymentStatus?: PaymentStatus; amountCents?: number;
  record?: string; prescription?: string;
}
export interface Payment {
  id: string; appointmentId: string; amountCents: number; method: PaymentMethod;
  status: PaymentStatus; provider: "mercado_pago"; createdAt: string;
}
export interface AppNotification { id: string; title: string; body: string; read: boolean; createdAt: string; href?: string; }

export interface AppState {
  user: User | null;
  professionals: Professional[];
  appointments: Appointment[];
  payments: Payment[];
  notifications: AppNotification[];
  patients: PatientRecord[]; tickets: SupportTicket[]; audit: AuditEntry[];
}
