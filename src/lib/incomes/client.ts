import type { CreateIncomeInput, EmployeeIncomeListItem, IncomeListItem, IncomeListQuery, IncomeReceipt, ManagerPaginatedIncomes, PaginatedIncomes, UserRole } from "@/types/income";
import {
  employeeIncomeResponseSchema,
  employeePaginatedIncomesSchema,
  incomeReceiptSchema,
  managerIncomeResponseSchema,
  paginatedIncomesSchema,
} from "@/lib/incomes/contracts";

type ErrorBody = { error?: { code?: string; message?: string; fields?: Record<string, string[]> } };
export class IncomeApiError extends Error { constructor(readonly status: number, readonly code: string, message: string, readonly fields?: Record<string, string[]>) { super(message); this.name = "IncomeApiError"; } }
const request = async <T>(url: string, init?: RequestInit): Promise<T> => { const response = await fetch(url, init); const body = (await response.json()) as ErrorBody & { data?: T }; if (!response.ok) throw new IncomeApiError(response.status, body.error?.code ?? "INTERNAL_ERROR", body.error?.message ?? "No se pudo completar la operación.", body.error?.fields); return body.data as T; };
const json = (method: "POST", body: unknown) => ({ method, cache: "no-store" as const, headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) });
const queryString = (query: IncomeListQuery) => { const params = new URLSearchParams(); for (const [key, value] of Object.entries(query)) if (value !== undefined && value !== "") params.set(key, String(value)); return params.toString(); };
const INCOME_LIST_TIMEOUT_MS = 15_000;

const listRequest = async (
  role: UserRole,
  query: IncomeListQuery,
  externalSignal?: AbortSignal,
): Promise<PaginatedIncomes> => {
  const controller = new AbortController();
  let timedOut = false;
  const abortFromCaller = () => controller.abort(externalSignal?.reason);
  if (externalSignal?.aborted) abortFromCaller();
  else externalSignal?.addEventListener("abort", abortFromCaller, { once: true });
  const timeout = setTimeout(() => {
    timedOut = true;
    controller.abort();
  }, INCOME_LIST_TIMEOUT_MS);

  try {
    const raw = await request<unknown>(`/api/incomes?${queryString(query)}`, {
      cache: "no-store",
      signal: controller.signal,
    });
    return parsePaginatedForRole(role, raw);
  } catch (error) {
    if (timedOut) {
      throw new IncomeApiError(
        408,
        "INCOME_LIST_TIMEOUT",
        "La consulta de ingresos tardó demasiado. Intentá nuevamente.",
      );
    }
    throw error;
  } finally {
    clearTimeout(timeout);
    externalSignal?.removeEventListener("abort", abortFromCaller);
  }
};

const parsePaginatedForRole = (
  role: UserRole,
  payload: unknown,
): PaginatedIncomes => {
  const schema = role !== "owner" ? employeePaginatedIncomesSchema : paginatedIncomesSchema;
  return schema.parse(payload) as PaginatedIncomes;
};

const parseIncomeDetailForRole = (
  role: UserRole,
  payload: unknown,
): IncomeListItem | EmployeeIncomeListItem => {
  const schema = role !== "owner" ? employeeIncomeResponseSchema : managerIncomeResponseSchema;
  return schema.parse(payload) as IncomeListItem | EmployeeIncomeListItem;
};

export type IncomeClient = {
  create(role: UserRole, input: CreateIncomeInput): Promise<IncomeListItem | EmployeeIncomeListItem | IncomeReceipt>;
  listAs(role: UserRole, query: IncomeListQuery, signal?: AbortSignal): Promise<PaginatedIncomes>;
  list(query: IncomeListQuery): Promise<ManagerPaginatedIncomes>;
  getAs(role: UserRole, id: string): Promise<IncomeListItem | EmployeeIncomeListItem>;
  get(id: string): Promise<IncomeListItem>;
  void(id: string, role?: UserRole): Promise<IncomeListItem | EmployeeIncomeListItem>;
};

export const incomeClient: IncomeClient = {
  create: async (role, input) => {
    const raw = await request<unknown>("/api/incomes", json("POST", input));
    if (role === "admin" && raw && typeof raw === "object" && "receiptOnly" in raw) {
      return incomeReceiptSchema.parse(raw);
    }
    return parseIncomeDetailForRole(role, raw);
  },
  listAs: listRequest,
  list: async (query) => {
    const raw = await request<unknown>(`/api/incomes?${queryString(query)}`, { cache: "no-store" });
    return paginatedIncomesSchema.parse(raw) as ManagerPaginatedIncomes;
  },
  getAs: async (role, id) => {
    const raw = await request<unknown>(`/api/incomes/${encodeURIComponent(id)}`, { cache: "no-store" });
    return parseIncomeDetailForRole(role, raw);
  },
  get: async (id) => {
    const raw = await request<unknown>(`/api/incomes/${encodeURIComponent(id)}`, { cache: "no-store" });
    return managerIncomeResponseSchema.parse(raw) as unknown as IncomeListItem;
  },
  void: async (id, role = "owner") => {
    const raw = await request<unknown>(`/api/incomes/${encodeURIComponent(id)}/void`, { method: "POST", cache: "no-store" });
    return parseIncomeDetailForRole(role, raw);
  },
};
