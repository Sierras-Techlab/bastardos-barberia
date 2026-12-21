import { AppError } from "@/lib/auth/errors";
import type { SafeUser } from "@/lib/auth/types";
import type { FixedCustomerPaymentsDependencies } from "@/lib/fixed-customer-payments/contracts";
import { fixedCustomerPaymentRepository } from "@/lib/fixed-customer-payments/repository";
import { employeeFixedCustomerMonthSchema } from "@/lib/fixed-customer-payments/schemas";
import type { FixedCustomerMonthQuery, PayFixedCustomerMonthInput } from "@/types/fixed-customer-payment";

const notFound = () => new AppError("FIXED_MONTH_NOT_FOUND", "No encontramos el mes del cliente.", 404);
const notFoundError = { code: "FIXED_MONTH_NOT_FOUND", status: 404 };
const defaults: FixedCustomerPaymentsDependencies = { payments: fixedCustomerPaymentRepository };
const canViewAll = (actor: SafeUser) => actor.role.name === "owner";

export const listFixedCustomerMonths = async (actor: SafeUser, query: FixedCustomerMonthQuery, dependencies: FixedCustomerPaymentsDependencies = defaults) => {
  if (!canViewAll(actor) && query.employeeId && query.employeeId !== actor.id) {
    throw new AppError("FORBIDDEN", "Solo podés ver tus propios clientes fijos.", 403);
  }
  const months = await dependencies.payments.list(actor.id, canViewAll(actor), query);
  return canViewAll(actor) ? months : months.map((month) => employeeFixedCustomerMonthSchema.parse(month));
};

export const payFixedCustomerMonth = async (actor: SafeUser, input: PayFixedCustomerMonthInput, dependencies: FixedCustomerPaymentsDependencies = defaults) => {
  if (!dependencies.payments.pay) throw notFoundError;
  if (actor.role.name === "admin") await getFixedCustomerMonth(actor, input.customerId, input.period, dependencies);
  const month = await dependencies.payments.pay(actor.id, input);
  return canViewAll(actor) ? month : employeeFixedCustomerMonthSchema.parse(month);
};

export const getFixedCustomerMonth = async (actor: SafeUser, customerId: string, period: string, dependencies: FixedCustomerPaymentsDependencies = defaults) => {
  const month = await dependencies.payments.get(actor.id, canViewAll(actor), customerId, period);
  if (!month) throw notFound();
  return canViewAll(actor) ? month : employeeFixedCustomerMonthSchema.parse(month);
};
