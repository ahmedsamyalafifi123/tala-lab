import { UserRole } from "./roles";
import type { ClientResults } from "./results";

export interface User {
  id: string;
  email: string;
  role?: UserRole;
  labId?: string;
  labSlug?: string;
  isManager?: boolean;
}

export interface Lab {
  uuid: string;
  slug: string;
  name: string;
  name_en?: string;
  logo_url?: string;
  status: "active" | "suspended" | "inactive";
  created_at: string;
  settings?: Record<string, unknown>;
}

export interface LabUser {
  uuid: string;
  lab_id: string;
  user_id: string;
  role: UserRole;
  is_manager: boolean;
  status: string;
  lab?: Lab;
}

export interface Client {
  uuid: string;
  lab_id: string;
  patient_name: string;
  patient_phone?: string;
  patient_age?: number;
  patient_gender?: "male" | "female" | "ذكر" | "أنثى";
  insurance_number?: string;
  entity?: "معاشات" | "ارامل" | "موظفين" | "طلبة" | "المرأة المعيلة" | "المقاولات";
  clinic_ids?: string[]; // Referring clinics; resolve names through useClinics
  daily_id: number;
  daily_date: Date;
  results: Partial<ClientResults>;
  selected_tests?: string[]; // Test codes selected during client creation
  categories: string[];
  primary_category?: string; // The primary category used for numbering
  client_group_id?: string; // Links multiple category copies together
  created_at: string;
  updated_at: string;
  notes?: string; // Kept for compatibility if needed, though not in strict plan schema but was in old one
}

/** A referring clinic, managed per lab from إعدادات المعمل. */
export interface Clinic {
  uuid: string;
  lab_id: string;
  name: string;
  is_active: boolean;
  created_at: string;
  updated_at: string;
}

export interface Category {
  id: string;  // Database uses 'id' not 'uuid'
  lab_id: string;
  name: string;
  name_en?: string;
  tests: unknown[];
  display_order: number;
  is_active: boolean;
}

// Re-export result types
export * from './results';
