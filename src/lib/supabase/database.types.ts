import type { RoleName } from "@/lib/auth/types";

export type RoleRow = { id: 1 | 2 | 3; name: RoleName; created_at: string };

export type UserRow = {
  id: string;
  first_name: string;
  last_name: string;
  username: string;
  password_hash: string;
  role_id: 1 | 2 | 3;
  is_active: boolean;
  service_commission_rate: number;
  product_commission_rate: number;
  failed_login_attempts: number;
  locked_until: string | null;
  last_login_at: string | null;
  password_changed_at: string;
  created_by: string | null;
  deleted_at: string | null;
  deleted_by: string | null;
  created_at: string;
  updated_at: string;
  service_commission_enabled?: boolean;
  product_commission_enabled?: boolean;
  chair_rental_enabled?: boolean;
  monthly_chair_rental_amount?: number | null;
  chair_rental_effective_from?: string | null;
  chair_rental_due_day?: number | null;
};

export type UserWithRoleRow = UserRow & { role: Pick<RoleRow, "id" | "name"> };

export type SessionRow = {
  id: string;
  user_id: string;
  token_hash: string;
  expires_at: string;
  revoked_at: string | null;
  last_seen_at: string;
  created_at: string;
};

export type ProductCategoryRow = {
  id: string;
  name: string;
  normalized_name: string;
  is_active: boolean;
  commission_enabled: boolean;
  created_by: string | null;
  updated_by: string | null;
  created_at: string;
  updated_at: string;
};

export type ProductRow = {
  id: string;
  name: string;
  normalized_name: string;
  category_id: string;
  price: number;
  stock: number;
  is_active: boolean;
  created_by: string;
  updated_by: string;
  created_at: string;
  updated_at: string;
};

export type InventoryMovementType =
  | "initial"
  | "entry"
  | "exit"
  | "sale"
  | "sale_void";

export type InventoryMovementRow = {
  id: string;
  product_id: string;
  movement_type: InventoryMovementType;
  quantity_delta: number;
  stock_after: number;
  user_id: string;
  income_id: string | null;
  created_at: string;
};

export type ServiceRow = {
  id: string;
  name: string;
  normalized_name: string;
  price: number;
  is_active: boolean;
  created_by: string;
  updated_by: string;
  deleted_at: string | null;
  deleted_by: string | null;
  created_at: string;
  updated_at: string;
};

export type CustomerRow = {
  id: string;
  first_name: string;
  last_name: string;
  phone: string | null;
  normalized_phone: string | null;
  email: string | null;
  visits: number;
  created_by: string;
  updated_by: string;
  deleted_at: string | null;
  deleted_by: string | null;
  created_at: string;
  updated_at: string;
};

export type CustomerFixedScheduleRow = {
  customer_id: string;
  weekday: 1 | 2 | 3 | 4 | 5 | 6 | 7;
  local_time: string;
  is_active: boolean;
  version: number;
  effective_from: string;
  responsible_user_id: string;
  monthly_price: number;
  created_by: string;
  updated_by: string;
  created_at: string;
  updated_at: string;
};

export type FixedCustomerOccurrenceRow = {
  id: string;
  schedule_customer_id: string;
  schedule_version: number;
  customer_id: string;
  occurrence_date: string;
  scheduled_time: string;
  status: "pending" | "attended" | "missed";
  status_changed_by: string | null;
  status_changed_at: string | null;
  created_at: string;
};

export type FixedCustomerMonthlyPaymentStatus = "pending" | "paid" | "voided";
export type FixedCustomerMonthlyPaymentAttemptRow = {
  id: string;
  customer_id: string;
  period: string;
  request_id: string;
  registered_by: string;
  income_id: string | null;
  status: FixedCustomerMonthlyPaymentStatus;
  voided_at: string | null;
  voided_by: string | null;
  paid_at: string | null;
  created_at: string;
};

export type IncomeSourceType = "sale" | "fixed_subscription" | "chair_rental";
export type IncomePaymentMethod = "cash" | "transfer" | "mixed";
export type IncomeStatus = "active" | "voided";

export type EmployeeWorkSessionRow = {
  id: string;
  employee_id: string;
  business_date: string;
  started_at: string;
  ended_at: string | null;
  started_by: string;
  ended_by: string | null;
  created_at: string;
  updated_at: string;
};

export type EmployeeWorkSessionCorrectionRow = {
  id: string;
  work_session_id: string;
  corrected_by: string;
  reason: string;
  prior_started_at: string;
  prior_ended_at: string | null;
  corrected_started_at: string;
  corrected_ended_at: string | null;
  corrected_at: string;
};

export type IncomeRow = {
  id: string;
  request_id: string;
  registered_by: string;
  employee_id: string;
  responsible_role_snapshot: RoleName;
  request_fingerprint: string;
  customer_id: string | null;
  customer_name: string | null;
  payment_method: IncomePaymentMethod | null;
  total: number;
  gross_total: number;
  service_commission_base: number;
  product_commission_base: number;
  service_commission_rate: number;
  product_commission_rate: number;
  service_commission_amount: number;
  product_commission_amount: number;
  commission_total: number;
  barbershop_net: number;
  full_service_commission: boolean;
  full_service_commission_authorized_by: string | null;
  work_session_id: string | null;
  outside_work_session: boolean;
  source_type: IncomeSourceType;
  fixed_customer_id: string | null;
  fixed_period: string | null;
  subscription_concept: unknown;
  chair_rental_period: string | null;
  chair_rental_paid_at: string | null;
  chair_rental_attempt_id: string | null;
  status: IncomeStatus;
  created_at: string;
  business_date: string;
  voided_at: string | null;
  voided_by: string | null;
};

export type IncomePaymentRow = {
  id: string;
  income_id: string;
  method: IncomePaymentMethod | null;
  payment_method_id: string | null;
  method_name_snapshot: string | null;
  amount: number;
  basis_points: number | null;
  created_at: string;
};

export type IncomeItemType = "service" | "product";

export type IncomeItemRow = {
  id: string;
  income_id: string;
  item_type: IncomeItemType;
  service_id: string | null;
  product_id: string | null;
  name_snapshot: string;
  unit_price: number;
  catalog_unit_price: number;
  charged_unit_price: number;
  quantity: number;
  subtotal: number;
  catalog_subtotal: number;
  charged_subtotal: number;
  adjustment_amount: number;
  line_subtotal: number;
  commission_rate: number;
  commission_amount: number;
  full_commission: boolean;
  full_commission_authorized_by: string | null;
  price_override_by: string | null;
  price_override_reason: string | null;
  created_at: string;
};

export type CustomerVisitItemProjection = {
  type: IncomeItemType;
  name: string;
  quantity: number;
  unitPrice: number;
  subtotal: number;
};

export type CustomerVisitProjection = {
  id: string;
  occurredAt: string;
  businessDate: string;
  totalSpent: number;
  items: CustomerVisitItemProjection[];
};
