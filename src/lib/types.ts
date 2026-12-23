// Tipos centrais do conect.MED (espelham as tabelas do Supabase).
export type Role = "patient" | "professional" | "admin";
export type AppointmentStatus = "scheduled" | "waiting" | "in_progress" | "completed" | "cancelled";
export type PaymentStatus = "pending" | "paid" | "failed" | "refunded";
export type PaymentMethod = "pix" | "card";

export interface User { id: string; name: string; email: string; role: Role; }
export interface Specialty { id: string; name: string; icon: string; description: string; priceCents: number; color: string; }
export interface Professional {
  id: string; name: string; specialtyId: string; council: string; // ex.: CRM-SP 123456
  bio: string; rating: number; reviews: number; priceCents: number;
  approved: boolean; online: boolean; nextSlots: string[];
}
export interface Appointment {
  id: string; patientName: string; patientEmail: string; professionalId: string;
  specialtyId: string; date: string; time: string; status: AppointmentStatus;
  reason: string; kind: "scheduled" | "urgent"; createdAt: string;
  record?: string; prescription?: string;
}
export interface Payment {
  id: string; appointmentId: string; amountCents: number; method: PaymentMethod;
  status: PaymentStatus; provider: "demo" | "mercado_pago"; createdAt: string;
}
export interface AppNotification { id: string; title: string; body: string; read: boolean; createdAt: string; href?: string; }

export interface DemoState {
  user: User | null;
  professionals: Professional[];
  appointments: Appointment[];
  payments: Payment[];
  notifications: AppNotification[];
}
