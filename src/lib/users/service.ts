import "server-only";

import { assertManager, assertOwner } from "@/lib/auth/authorization";
import { AppError } from "@/lib/auth/errors";
import { hashPassword } from "@/lib/auth/password";
import type { SessionRepository, UserRepository } from "@/lib/auth/repository-contracts";
import type { CreateUserInput, UpdateUserInput, UserListQuery } from "@/lib/auth/schemas";
import type { SafeUser } from "@/lib/auth/types";
import { sessionRepository } from "@/lib/sessions/repository";
import { userRepository } from "./repository";

export type UserServiceDependencies = {
  users: UserRepository;
  sessions: Pick<SessionRepository, "revokeAllForUser">;
  hashPassword: typeof hashPassword;
};

const defaultDependencies: UserServiceDependencies = {
  users: userRepository,
  sessions: sessionRepository,
  hashPassword,
};

const requireTarget = async (id: string, dependencies: UserServiceDependencies) => {
  const target = await dependencies.users.findById(id);
  if (!target) throw new AppError("USER_NOT_FOUND", "Usuario no encontrado.", 404);
  return target;
};

const userForViewer = (actor: SafeUser, target: SafeUser): SafeUser => {
  if (actor.role.name === "owner" || actor.id === target.id) return target;
  return {
    ...target,
    monthlyChairRentalAmount: null,
  };
};

const requireManageableTarget = async (actor: SafeUser, id: string, dependencies: UserServiceDependencies) => {
  const target = await requireTarget(id, dependencies);
  if (target.role.name === "owner") assertOwner(actor);
  return target;
};

export const listUsers = async (actor: SafeUser, query: UserListQuery, dependencies = defaultDependencies) => {
  assertManager(actor);
  const result = await dependencies.users.list(query);
  return { ...result, items: result.items.map((user) => userForViewer(actor, user)) };
};

export const getUser = async (actor: SafeUser, id: string, dependencies = defaultDependencies) => {
  assertManager(actor);
  return userForViewer(actor, await requireTarget(id, dependencies));
};

export const createUser = async (actor: SafeUser, input: CreateUserInput, dependencies = defaultDependencies) => {
  assertManager(actor);
  if (input.roleId === 1) assertOwner(actor);
  if (actor.role.name !== "owner" && (input.serviceCommissionRate !== 0 || input.productCommissionRate !== 0)) {
    throw new AppError("FORBIDDEN", "Solo un owner puede configurar comisiones.", 403);
  }
  const passwordHash = await dependencies.hashPassword(input.password);
  return dependencies.users.create({
    firstName: input.firstName,
    lastName: input.lastName,
    passwordHash,
    roleId: input.roleId,
    serviceCommissionRate: input.serviceCommissionRate,
    productCommissionRate: input.productCommissionRate,
    createdBy: actor.id,
  });
};

export const updateUser = async (
  actor: SafeUser,
  id: string,
  changes: UpdateUserInput,
  dependencies = defaultDependencies,
  now = new Date(),
) => {
  assertManager(actor);
  if (changes.roleId === 1 || (changes.roleId !== undefined && actor.id === id)
    || changes.serviceCommissionRate !== undefined || changes.productCommissionRate !== undefined) {
    assertOwner(actor);
  }
  const target = await requireManageableTarget(actor, id, dependencies);

  if (target.role.name === "employee") {
    if (changes.serviceCommissionRate !== undefined && target.serviceCommissionEnabled === false) {
      throw new AppError(
        "COMMISSION_DISABLED",
        "La comisión de servicios está deshabilitada en el acuerdo del empleado. Reactivala antes de cambiar la tasa.",
        409,
      );
    }
    if (changes.productCommissionRate !== undefined && target.productCommissionEnabled === false) {
      throw new AppError(
        "COMMISSION_DISABLED",
        "La comisión de productos está deshabilitada en el acuerdo del empleado. Reactivala antes de cambiar la tasa.",
        409,
      );
    }
  }

  if (actor.id === id && changes.isActive === false) {
    throw new AppError("CANNOT_DEACTIVATE_SELF", "No podés desactivar tu propia cuenta.", 409);
  }

  const removesActiveOwner = target.role.name === "owner" && target.isActive && (
    changes.isActive === false || (changes.roleId !== undefined && changes.roleId !== 1)
  );
  if (removesActiveOwner && await dependencies.users.countActiveOwners() <= 1) {
    throw new AppError("LAST_OWNER_REQUIRED", "Debe quedar al menos un owner activo.", 409);
  }

  const updated = await dependencies.users.update(id, changes, actor.id);
  if (!updated) throw new AppError("USER_NOT_FOUND", "Usuario no encontrado.", 404);
  if (changes.isActive === false) {
    await dependencies.sessions.revokeAllForUser(id, now.toISOString());
  }
  return userForViewer(actor, updated);
};

export const deleteUser = async (
  actor: SafeUser,
  id: string,
  dependencies = defaultDependencies,
  now = new Date(),
) => {
  assertManager(actor);
  await requireManageableTarget(actor, id, dependencies);

  if (actor.id === id) {
    throw new AppError(
      "CANNOT_DELETE_SELF",
      "No podés eliminar tu propia cuenta.",
      409,
    );
  }

  const deletedId = await dependencies.users.softDelete(
    id,
    actor.id,
    now.toISOString(),
  );
  if (!deletedId) {
    throw new AppError("USER_NOT_FOUND", "Usuario no encontrado.", 404);
  }

  return { id: deletedId };
};

export const resetUserPassword = async (
  actor: SafeUser,
  id: string,
  password: string,
  dependencies = defaultDependencies,
  now = new Date(),
) => {
  assertManager(actor);
  await requireManageableTarget(actor, id, dependencies);
  const at = now.toISOString();
  const credentials = {
    passwordHash: await dependencies.hashPassword(password),
    passwordChangedAt: at,
    failedLoginAttempts: 0,
    lockedUntil: null,
  };
  const updated = actor.role.name === "owner"
    ? await dependencies.users.update(id, credentials)
    : await dependencies.users.update(id, credentials, actor.id, true);
  if (!updated) throw new AppError("USER_NOT_FOUND", "Usuario no encontrado.", 404);
  await dependencies.sessions.revokeAllForUser(id, at);
  return userForViewer(actor, updated);
};

export const listRoles = (actor: SafeUser, dependencies = defaultDependencies) => {
  assertManager(actor);
  return dependencies.users.listRoles();
};
