import { render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { beforeEach, describe, expect, it, vi } from "vitest";

import { DashboardToaster } from "@/components/ui/dashboard-toaster";
import type { PaginatedUsers, Role, SafeUser } from "@/lib/auth/types";
import { AdminApiError } from "@/lib/users/client";

const {
  router,
  listAdminRoles,
  listAdminUsers,
  createAdminUser,
  updateAdminUser,
  resetAdminUserPassword,
  setAdminUserActive,
  deleteAdminUser,
  getAgreement,
  updateAgreement,
  listChairRentals,
} = vi.hoisted(() => ({
  router: { replace: vi.fn() },
  listAdminRoles: vi.fn(),
  listAdminUsers: vi.fn(),
  createAdminUser: vi.fn(),
  updateAdminUser: vi.fn(),
  resetAdminUserPassword: vi.fn(),
  setAdminUserActive: vi.fn(),
  deleteAdminUser: vi.fn(),
  getAgreement: vi.fn(),
  updateAgreement: vi.fn(),
  listChairRentals: vi.fn(),
}));

vi.mock("next/navigation", () => ({
  useRouter: () => router,
}));

vi.mock("@/lib/users/client", async (importOriginal) => {
  const original = await importOriginal<typeof import("@/lib/users/client")>();
  return {
    ...original,
    listAdminRoles,
    listAdminUsers,
    createAdminUser,
    updateAdminUser,
    resetAdminUserPassword,
    setAdminUserActive,
    deleteAdminUser,
  };
});

vi.mock("@/lib/chair-rentals/client", async (importOriginal) => {
  const original = await importOriginal<typeof import("@/lib/chair-rentals/client")>();
  return {
    ...original,
    chairRentalClient: {
      ...original.chairRentalClient,
      agreement: getAgreement,
      updateAgreement,
      list: listChairRentals,
    },
  };
});

import { UsersView } from "./users-view";

const owner: SafeUser = {
  id: "00000000-0000-4000-8000-000000000001",
  firstName: "Ana",
  lastName: "García",
  username: "ana.garcia",
  role: { id: 1, name: "owner" },
  isActive: true,
  serviceCommissionRate: 0,
  productCommissionRate: 0,
  lastLoginAt: "2026-08-08T15:00:00.000Z",
  createdAt: "2026-08-01T12:00:00.000Z",
  updatedAt: "2026-08-08T12:00:00.000Z",
};

const employee: SafeUser = {
  id: "00000000-0000-4000-8000-000000000002",
  firstName: "Lucía",
  lastName: "Ferreyra",
  username: "lucia.ferreyra",
  role: { id: 3, name: "employee" },
  isActive: true,
  serviceCommissionRate: 45,
  productCommissionRate: 10,
  lastLoginAt: null,
  createdAt: "2026-08-08T12:00:00.000Z",
  updatedAt: "2026-08-08T12:00:00.000Z",
};

const roles: Role[] = [
  { id: 1, name: "owner" },
  { id: 2, name: "admin" },
  { id: 3, name: "employee" },
];

const page: PaginatedUsers = {
  items: [owner, employee],
  page: 1,
  pageSize: 20,
  total: 2,
  totalPages: 1,
};

const agreement = {
  serviceCommissionEnabled: true,
  productCommissionEnabled: true,
  chairRentalEnabled: true,
  monthlyChairRentalAmount: 18000,
  chairRentalEffectiveFrom: "2026-10",
  chairRentalDueDay: 15,
};

const renderUsersWithToaster = () =>
  render(<><UsersView currentUser={owner} currentPeriod="2026-08" /><DashboardToaster /></>);

const expectToast = async (message: string) =>
  expect(
    (await screen.findByText(message)).closest("[data-sonner-toast]"),
  ).not.toBeNull();

const openActions = async (
  browser: ReturnType<typeof userEvent.setup>,
  name: RegExp,
) => {
  const trigger = screen.getByRole("button", { name });
  trigger.focus();
  await browser.keyboard("{ArrowDown}");
};

describe("UsersView", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    listAdminRoles.mockResolvedValue(roles);
    listAdminUsers.mockResolvedValue(page);
    getAgreement.mockResolvedValue(agreement);
    updateAgreement.mockResolvedValue(agreement);
    listChairRentals.mockResolvedValue({ items: [], page: 1, pageSize: 100, total: 0, totalPages: 0 });
  });

  it("shows administrators the effective rates without loading owner agreements or exposing owner actions", async () => {
    const browser = userEvent.setup();
    const administrator: SafeUser = {
      ...owner,
      id: "00000000-0000-4000-8000-000000000003",
      firstName: "Mario",
      lastName: "Ríos",
      username: "mario.rios",
      role: { id: 2, name: "admin" },
      serviceCommissionRate: 35,
    };
    listAdminUsers.mockResolvedValue({ ...page, items: [owner, administrator, { ...employee, serviceCommissionEnabled: false }], total: 3 });
    render(<UsersView currentUser={administrator} currentPeriod="2026-08" />);

    await screen.findByText("@mario.rios");
    expect(getAgreement).not.toHaveBeenCalled();
    expect(listChairRentals).not.toHaveBeenCalled();
    expect(screen.queryByRole("region", { name: "Estado de acuerdos y alquileres" })).not.toBeInTheDocument();
    expect(screen.queryByRole("columnheader", { name: "Alquiler de silla" })).not.toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "Acciones de Ana García" })).not.toBeInTheDocument();
    expect(screen.getAllByLabelText("Comisión servicios de Mario Ríos: 35%")).toHaveLength(2);
    expect(screen.getAllByLabelText("Comisión servicios de Lucía Ferreyra: Sin comisión")).toHaveLength(2);
    expect(screen.getAllByLabelText("Comisión productos de Lucía Ferreyra: 10%")).toHaveLength(2);

    await openActions(browser, /Acciones de Mario/);
    await browser.click(screen.getByRole("menuitem", { name: "Editar datos" }));
    const ownDialog = within(screen.getByRole("dialog"));
    expect(ownDialog.getByLabelText("Rol del usuario")).toHaveValue("Administrador");
    expect(ownDialog.queryByRole("combobox", { name: "Rol del usuario" })).not.toBeInTheDocument();
    expect(ownDialog.getByLabelText("Comisión por servicios (%)")).toHaveAttribute("readonly");
    await browser.click(ownDialog.getByRole("button", { name: "Cancelar" }));

    await openActions(browser, /Acciones de Luc/);
    await browser.click(screen.getByRole("menuitem", { name: "Editar datos" }));
    const staffDialog = within(screen.getByRole("dialog"));
    expect(staffDialog.getByRole("combobox", { name: "Rol del usuario" })).toBeVisible();
    expect(staffDialog.queryByRole("option", { name: "Dueño" })).not.toBeInTheDocument();
  });

  it("does not let a stale agreement response replace the employee currently open", async () => {
    const browser = userEvent.setup();
    let resolveFirst: ((value: typeof agreement) => void) | undefined;
    getAgreement
      .mockRejectedValueOnce(new Error("preload failed"))
      .mockImplementationOnce(() => new Promise((resolve) => { resolveFirst = resolve; }))
      .mockResolvedValueOnce({ ...agreement, chairRentalDueDay: 15 });

    render(<UsersView currentUser={owner} currentPeriod="2026-08" />);
    await screen.findByText("@lucia.ferreyra");
    await openActions(browser, /Acciones de Luc/);
    await browser.click(screen.getByRole("menuitem", { name: "Editar acuerdo" }));
    expect(screen.getByRole("status")).toHaveTextContent("Cargando acuerdo");
    await browser.click(screen.getByRole("button", { name: "Cerrar" }));

    await openActions(browser, /Acciones de Luc/);
    await browser.click(screen.getByRole("menuitem", { name: "Editar acuerdo" }));
    await screen.findByRole("button", { name: "Seleccionar mes de inicio" });
    expect(screen.getByRole("button", { name: "Seleccionar día de vencimiento" })).toHaveTextContent("Día 15");

    resolveFirst?.({ ...agreement, chairRentalDueDay: 3 });
    await new Promise((resolve) => setTimeout(resolve, 0));
    expect(screen.getByRole("button", { name: "Seleccionar día de vencimiento" })).toHaveTextContent("Día 15");
  });

  it("loads users and applies manager filters", async () => {
    const browser = userEvent.setup();
    render(<UsersView currentUser={owner} currentPeriod="2026-08" />);

    expect(screen.getByRole("heading", { name: "Usuarios" })).toBeVisible();
    expect(await screen.findByText("@lucia.ferreyra")).toBeVisible();
    expect(screen.getByText("2 en esta página")).toBeVisible();
    expect(screen.getByText("2 activos")).toBeVisible();
    expect(
      screen.getAllByLabelText("Comisión servicios de Lucía Ferreyra: 45%"),
    ).toHaveLength(2);
    expect(
      screen.getAllByLabelText("Comisión productos de Lucía Ferreyra: 10%"),
    ).toHaveLength(2);
    expect(
      screen.getAllByLabelText("Comisión servicios de Ana García: 0%"),
    ).toHaveLength(2);
    expect(
      screen.getAllByLabelText("Comisión productos de Ana García: 0%"),
    ).toHaveLength(2);

    await browser.selectOptions(screen.getByLabelText("Estado"), "inactive");

    await waitFor(() => {
      expect(listAdminUsers).toHaveBeenLastCalledWith(
        expect.objectContaining({
          page: 1,
          pageSize: 20,
          status: "inactive",
        }),
        expect.any(AbortSignal),
      );
    });
  });

  it("shows a useful empty state after filters", async () => {
    listAdminUsers.mockResolvedValue({ ...page, items: [], total: 0, totalPages: 0 });

    render(<UsersView currentUser={owner} currentPeriod="2026-08" />);

    expect(await screen.findByText("No encontramos usuarios")).toBeVisible();
    expect(screen.getByRole("button", { name: "Restablecer filtros" })).toBeVisible();
  });

  it("blocks user forms and retries when the role catalog fails", async () => {
    const browser = userEvent.setup();
    listAdminRoles
      .mockRejectedValueOnce(new AdminApiError(
        500,
        "INTERNAL_ERROR",
        "No pudimos cargar los roles.",
      ))
      .mockResolvedValueOnce(roles);

    render(<UsersView currentUser={owner} currentPeriod="2026-08" />);

    expect(await screen.findByText("No pudimos cargar los roles.")).toBeVisible();
    expect(screen.getByRole("button", { name: "Nuevo usuario" })).toBeDisabled();

    await browser.click(screen.getByRole("button", { name: "Reintentar roles" }));

    await waitFor(() => {
      expect(listAdminRoles).toHaveBeenCalledTimes(2);
      expect(screen.getByRole("button", { name: "Nuevo usuario" })).toBeEnabled();
    });
  });

  it("creates a user and reveals the generated username", async () => {
    const browser = userEvent.setup();
    createAdminUser.mockResolvedValue({
      ...employee,
      id: "00000000-0000-4000-8000-000000000003",
      username: "lucia.ferreyra2",
    });
    render(<UsersView currentUser={owner} currentPeriod="2026-08" />);
    await screen.findByText("@lucia.ferreyra");

    await browser.click(screen.getByRole("button", { name: "Nuevo usuario" }));
    await browser.type(screen.getByLabelText("Nombre"), "Lucía");
    await browser.type(screen.getByLabelText("Apellido"), "Ferreyra");
    await browser.selectOptions(screen.getByLabelText("Rol del usuario"), "3");
    await browser.type(
      screen.getByLabelText("Contraseña inicial"),
      "Bastardos-2026",
    );
    await browser.click(screen.getByRole("button", { name: "Crear usuario" }));

    expect(await screen.findByText("lucia.ferreyra2")).toBeVisible();
    expect(createAdminUser).toHaveBeenCalledWith({
      firstName: "Lucía",
      lastName: "Ferreyra",
      roleId: 3,
      password: "Bastardos-2026",
      serviceCommissionRate: 0,
      productCommissionRate: 0,
    });
  });

  it("edits profile fields without changing the username", async () => {
    const browser = userEvent.setup();
    updateAdminUser.mockResolvedValue({ ...employee, firstName: "Luz" });
    renderUsersWithToaster();
    await screen.findByText("@lucia.ferreyra");
    await waitFor(() => {
      expect(screen.getByRole("button", { name: "Nuevo usuario" })).toBeEnabled();
    });

    await openActions(browser, /Acciones de Luc/);
    await browser.click(screen.getByRole("menuitem", { name: "Editar datos" }));

    expect(screen.getByLabelText("Usuario")).toHaveValue("lucia.ferreyra");
    expect(screen.getByLabelText("Usuario")).toHaveAttribute("readonly");
    await browser.clear(screen.getByLabelText("Nombre"));
    await browser.type(screen.getByLabelText("Nombre"), "Luz");
    await browser.click(screen.getByRole("button", { name: "Guardar cambios" }));

    await waitFor(() => {
      expect(updateAdminUser).toHaveBeenCalledWith(employee.id, {
        firstName: "Luz",
      });
    });
    await expectToast("Datos del usuario actualizados.");
  });

  it("syncs disabled commission flags into the profile editor after saving the agreement", async () => {
    const browser = userEvent.setup();
    const disabledAgreement = {
      ...agreement,
      serviceCommissionEnabled: false,
      productCommissionEnabled: false,
    };
    updateAgreement.mockResolvedValue(disabledAgreement);
    renderUsersWithToaster();
    await screen.findByText("@lucia.ferreyra");

    await openActions(browser, /Acciones de Luc/);
    await browser.click(screen.getByRole("menuitem", { name: "Editar acuerdo" }));
    await screen.findByRole("checkbox", { name: "Comisión de servicios habilitada" });
    await browser.click(screen.getByRole("checkbox", { name: "Comisión de servicios habilitada" }));
    await browser.click(screen.getByRole("checkbox", { name: "Comisión de productos habilitada" }));
    await browser.click(screen.getByRole("button", { name: "Guardar acuerdo" }));

    await waitFor(() => expect(updateAgreement).toHaveBeenCalledWith(employee.id, expect.objectContaining({
      serviceCommissionEnabled: false,
      productCommissionEnabled: false,
    })));

    await openActions(browser, /Acciones de Luc/);
    await browser.click(screen.getByRole("menuitem", { name: "Editar datos" }));
    expect(screen.getAllByRole("spinbutton")[0]).toBeDisabled();
    expect(screen.getAllByRole("spinbutton")[1]).toBeDisabled();
  });

  it("requires matching passwords before replacing credentials", async () => {
    const browser = userEvent.setup();
    resetAdminUserPassword.mockResolvedValue(employee);
    renderUsersWithToaster();
    await screen.findByText("@lucia.ferreyra");

    await openActions(browser, /Acciones de Luc/);
    await browser.click(
      screen.getByRole("menuitem", { name: "Cambiar contraseña" }),
    );
    await browser.type(
      screen.getByLabelText("Nueva contraseña"),
      "Nueva-clave-2026",
    );
    await browser.type(
      screen.getByLabelText("Confirmar contraseña"),
      "Otra-clave-2026",
    );
    await browser.click(
      screen.getByRole("button", { name: "Cambiar contraseña" }),
    );

    expect(await screen.findByText("Las contraseñas no coinciden.")).toBeVisible();
    expect(resetAdminUserPassword).not.toHaveBeenCalled();

    await browser.clear(screen.getByLabelText("Confirmar contraseña"));
    await browser.type(
      screen.getByLabelText("Confirmar contraseña"),
      "Nueva-clave-2026",
    );
    await browser.click(
      screen.getByRole("button", { name: "Cambiar contraseña" }),
    );

    await waitFor(() => {
      expect(resetAdminUserPassword).toHaveBeenCalledWith(
        employee.id,
        "Nueva-clave-2026",
      );
    });
    await expectToast("Contraseña actualizada.");
  });

  it("deactivates an active user only after confirmation", async () => {
    const browser = userEvent.setup();
    setAdminUserActive.mockResolvedValue({ ...employee, isActive: false });
    renderUsersWithToaster();
    await screen.findByText("@lucia.ferreyra");

    await openActions(browser, /Acciones de Luc/);
    await browser.click(
      screen.getByRole("menuitem", { name: "Desactivar usuario" }),
    );

    expect(setAdminUserActive).not.toHaveBeenCalled();
    expect(screen.getByText(/sesiones abiertas se cerrarán/i)).toBeVisible();
    await browser.click(
      screen.getByRole("button", { name: "Desactivar usuario" }),
    );

    await waitFor(() => {
      expect(setAdminUserActive).toHaveBeenCalledWith(employee.id, false);
    });
    await expectToast("Usuario desactivado.");
  });

  it("reactivates an inactive user", async () => {
    const browser = userEvent.setup();
    const inactive = { ...employee, isActive: false };
    listAdminUsers.mockResolvedValue({ ...page, items: [owner, inactive] });
    setAdminUserActive.mockResolvedValue({ ...inactive, isActive: true });
    renderUsersWithToaster();
    await screen.findByText("@lucia.ferreyra");

    await openActions(browser, /Acciones de Luc/);
    await browser.click(
      screen.getByRole("menuitem", { name: "Activar usuario" }),
    );
    await browser.click(
      screen.getByRole("button", { name: "Activar usuario" }),
    );

    await waitFor(() => {
      expect(setAdminUserActive).toHaveBeenCalledWith(employee.id, true);
    });
    await expectToast("Usuario activado.");
  });

  it("logically deletes a named user after destructive confirmation", async () => {
    const browser = userEvent.setup();
    deleteAdminUser.mockResolvedValue({ id: employee.id });
    renderUsersWithToaster();
    await screen.findByText("@lucia.ferreyra");

    await openActions(browser, /Acciones de Luc/);
    await browser.click(
      screen.getByRole("menuitem", { name: "Eliminar usuario" }),
    );

    expect(screen.getByText(/Lucía Ferreyra dejará de aparecer/i)).toBeVisible();
    expect(deleteAdminUser).not.toHaveBeenCalled();
    await browser.click(
      screen.getByRole("button", { name: "Eliminar usuario" }),
    );

    await waitFor(() => {
      expect(deleteAdminUser).toHaveBeenCalledTimes(1);
      expect(deleteAdminUser).toHaveBeenCalledWith(employee.id);
    });
    await expectToast("Usuario eliminado.");
  });

  it("returns to the nearest valid page after deleting its final row", async () => {
    const browser = userEvent.setup();
    let deleted = false;
    deleteAdminUser.mockImplementation(async () => {
      deleted = true;
      return { id: employee.id };
    });
    listAdminUsers.mockImplementation(async ({ page: requestedPage }) => {
      if (requestedPage === 2 && !deleted) {
        return {
          items: [employee],
          page: 2,
          pageSize: 20,
          total: 21,
          totalPages: 2,
        };
      }
      if (requestedPage === 2) {
        return {
          items: [],
          page: 2,
          pageSize: 20,
          total: 20,
          totalPages: 1,
        };
      }
      return {
        items: [owner],
        page: 1,
        pageSize: 20,
        total: deleted ? 20 : 21,
        totalPages: deleted ? 1 : 2,
      };
    });

    render(<UsersView currentUser={owner} currentPeriod="2026-08" />);
    await screen.findByText("@ana.garcia");
    await browser.click(screen.getByRole("button", { name: "Siguiente" }));
    await screen.findByText("@lucia.ferreyra");

    await openActions(browser, /Acciones de Luc/);
    await browser.click(
      screen.getByRole("menuitem", { name: "Eliminar usuario" }),
    );
    await browser.click(
      screen.getByRole("button", { name: "Eliminar usuario" }),
    );

    expect(await screen.findByText("@ana.garcia")).toBeVisible();
    expect(listAdminUsers).toHaveBeenLastCalledWith(
      expect.objectContaining({ page: 1 }),
      expect.any(AbortSignal),
    );
  });

  it("returns to the nearest valid page after a filtered status mutation", async () => {
    const browser = userEvent.setup();
    let deactivated = false;
    setAdminUserActive.mockImplementation(async () => {
      deactivated = true;
      return { ...employee, isActive: false };
    });
    listAdminUsers.mockImplementation(async ({ page: requestedPage, status }) => {
      if (status !== "active") return page;
      if (requestedPage === 2 && !deactivated) {
        return {
          items: [employee],
          page: 2,
          pageSize: 20,
          total: 21,
          totalPages: 2,
        };
      }
      if (requestedPage === 2) {
        return {
          items: [],
          page: 2,
          pageSize: 20,
          total: 20,
          totalPages: 1,
        };
      }
      return {
        items: [owner],
        page: 1,
        pageSize: 20,
        total: deactivated ? 20 : 21,
        totalPages: deactivated ? 1 : 2,
      };
    });

    render(<UsersView currentUser={owner} currentPeriod="2026-08" />);
    await screen.findByText("@lucia.ferreyra");
    await browser.selectOptions(screen.getByLabelText("Estado"), "active");
    await waitFor(() => {
      expect(listAdminUsers).toHaveBeenLastCalledWith(
        expect.objectContaining({ page: 1, status: "active" }),
        expect.any(AbortSignal),
      );
    });
    await browser.click(screen.getByRole("button", { name: "Siguiente" }));
    await screen.findByText("@lucia.ferreyra");
    await openActions(browser, /Acciones de Luc/);
    await browser.click(
      screen.getByRole("menuitem", { name: "Desactivar usuario" }),
    );
    await browser.click(
      screen.getByRole("button", { name: "Desactivar usuario" }),
    );

    expect(await screen.findByText("@ana.garcia")).toBeVisible();
    expect(listAdminUsers).toHaveBeenLastCalledWith(
      expect.objectContaining({ page: 1, status: "active" }),
      expect.any(AbortSignal),
    );
  });

  it("closes the action menu with Escape and restores trigger focus", async () => {
    const browser = userEvent.setup();
    render(<UsersView currentUser={owner} currentPeriod="2026-08" />);
    await screen.findByText("@lucia.ferreyra");

    const trigger = screen.getByRole("button", { name: /Acciones de Luc/ });
    trigger.focus();
    await browser.keyboard("{ArrowDown}");
    expect(screen.getByRole("menuitem", { name: "Editar datos" })).toBeVisible();

    await browser.keyboard("{Escape}");

    expect(screen.queryByRole("menuitem", { name: "Editar datos" })).not.toBeInTheDocument();
    expect(trigger).toHaveFocus();
  });

  it("keeps self restrictions focusable and explains them accessibly", async () => {
    const browser = userEvent.setup();
    render(<UsersView currentUser={owner} currentPeriod="2026-08" />);
    await screen.findByText("@ana.garcia");

    const trigger = screen.getByRole("button", { name: /Acciones de Ana/ });
    expect(trigger).toHaveAccessibleDescription(/propia cuenta/);
    trigger.focus();
    await browser.keyboard("{ArrowDown}");

    const edit = screen.getByRole("menuitem", { name: "Editar datos" });
    const password = screen.getByRole("menuitem", { name: "Cambiar contraseña" });
    const deactivate = screen.getByRole("menuitem", { name: "Desactivar usuario" });
    const remove = screen.getByRole("menuitem", { name: "Eliminar usuario" });
    expect(edit).toHaveFocus();
    await browser.keyboard("{ArrowDown}");
    expect(password).toHaveFocus();
    await browser.keyboard("{ArrowDown}");
    expect(deactivate).toHaveFocus();
    await browser.keyboard("{ArrowDown}");
    expect(remove).toHaveFocus();
    expect(deactivate).toHaveAttribute("aria-disabled", "true");
    expect(deactivate).not.toBeDisabled();
    expect(deactivate).toHaveAccessibleDescription(/propia cuenta/);
    expect(remove).toHaveAttribute("aria-disabled", "true");
    expect(remove).not.toBeDisabled();
    expect(remove).toHaveAccessibleDescription(/propia cuenta/);
  });

  it("keeps final-owner errors visible in the confirmation", async () => {
    const browser = userEvent.setup();
    deleteAdminUser.mockRejectedValue(
      new AdminApiError(
        409,
        "LAST_OWNER_REQUIRED",
        "Debe quedar al menos un owner activo.",
      ),
    );
    render(<UsersView currentUser={owner} currentPeriod="2026-08" />);
    await screen.findByText("@lucia.ferreyra");

    await openActions(browser, /Acciones de Luc/);
    await browser.click(
      screen.getByRole("menuitem", { name: "Eliminar usuario" }),
    );
    await browser.click(
      screen.getByRole("button", { name: "Eliminar usuario" }),
    );

    expect(
      await screen.findByText("Debe quedar al menos un owner activo."),
    ).toBeVisible();
  });
});
