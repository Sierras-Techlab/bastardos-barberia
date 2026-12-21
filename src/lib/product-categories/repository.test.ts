import { beforeEach, describe, expect, it, vi } from "vitest";

const { getSupabaseAdmin } = vi.hoisted(() => ({ getSupabaseAdmin: vi.fn() }));
vi.mock("@/lib/supabase/admin", () => ({ getSupabaseAdmin }));

import {
  productCategoryRepository,
  toProductCategory,
} from "@/lib/product-categories/repository";

const row = {
  id: "10000000-0000-4000-8000-000000000001",
  name: "Cuidado capilar",
  normalized_name: "cuidado capilar",
  is_active: true,
  commission_enabled: false,
  created_by: "00000000-0000-4000-8000-000000000001",
  updated_by: "00000000-0000-4000-8000-000000000001",
  created_at: "2026-08-14T00:00:00.000Z",
  updated_at: "2026-08-14T00:00:00.000Z",
};

describe("product category repository", () => {
  beforeEach(() => vi.clearAllMocks());

  it("maps complete category rows without exposing audit fields", () => {
    expect(toProductCategory(row)).toEqual({
      id: row.id,
      name: "Cuidado capilar",
      isActive: true,
      commissionEnabled: false,
    });
  });

  it("lists only active categories when inactive records are excluded", async () => {
    const query = { select: vi.fn(), eq: vi.fn(), order: vi.fn() };
    query.select.mockReturnValue(query);
    query.eq.mockReturnValue(query);
    query.order.mockResolvedValue({ data: [row], error: null });
    getSupabaseAdmin.mockReturnValue({ from: vi.fn().mockReturnValue(query) });

    await expect(productCategoryRepository.list(false)).resolves.toEqual([
      toProductCategory(row),
    ]);

    expect(getSupabaseAdmin().from).toHaveBeenCalledWith("product_categories");
    expect(query.select).toHaveBeenCalledWith(
      "id,name,normalized_name,is_active,commission_enabled,created_by,updated_by,created_at,updated_at",
    );
    expect(query.eq).toHaveBeenCalledWith("is_active", true);
  });

  it("writes canonical audit fields on create and update", async () => {
    const query = {
      insert: vi.fn(),
      update: vi.fn(),
      eq: vi.fn(),
      select: vi.fn(),
      maybeSingle: vi.fn(),
    };
    for (const method of ["insert", "update", "eq", "select"] as const) {
      query[method].mockReturnValue(query);
    }
    query.maybeSingle.mockResolvedValue({ data: row, error: null });
    getSupabaseAdmin.mockReturnValue({ from: vi.fn().mockReturnValue(query) });

    await productCategoryRepository.create(row.created_by, { name: row.name, commissionEnabled: false });
    expect(query.insert).toHaveBeenCalledWith({
      name: row.name,
      normalized_name: "",
      commission_enabled: false,
      created_by: row.created_by,
      updated_by: row.created_by,
    });

    await productCategoryRepository.update(row.updated_by, row.id, { commissionEnabled: false });
    expect(query.update).toHaveBeenCalledWith({
      commission_enabled: false,
      updated_by: row.updated_by,
    });
  });

  it("deactivates through the canonical atomic function", async () => {
    const readQuery = {
      select: vi.fn(),
      eq: vi.fn(),
      maybeSingle: vi.fn().mockResolvedValue({ data: row, error: null }),
    };
    readQuery.select.mockReturnValue(readQuery);
    readQuery.eq.mockReturnValue(readQuery);
    const rpc = vi.fn().mockResolvedValue({ data: row.id, error: null });
    getSupabaseAdmin.mockReturnValue({
      rpc,
      from: vi.fn().mockReturnValue(readQuery),
    });

    await expect(productCategoryRepository.deactivate(row.updated_by, row.id))
      .resolves.toEqual(toProductCategory(row));

    expect(rpc).toHaveBeenCalledWith("deactivate_product_category", {
      actor_user_id: row.updated_by,
      target_category_id: row.id,
    });

    await productCategoryRepository.deactivate(row.updated_by, row.id, false);
    expect(rpc).toHaveBeenLastCalledWith("deactivate_product_category", {
      actor_user_id: row.updated_by,
      target_category_id: row.id,
      new_commission_enabled: false,
    });
  });

  it("deletes through the canonical safe function", async () => {
    const rpc = vi.fn().mockResolvedValue({ data: row.id, error: null });
    getSupabaseAdmin.mockReturnValue({ rpc });

    await expect(productCategoryRepository.remove(row.updated_by, row.id))
      .resolves.toBe(row.id);

    expect(rpc).toHaveBeenCalledWith("delete_product_category", {
      actor_user_id: row.updated_by,
      target_category_id: row.id,
    });
  });

  it("maps duplicate names and categories in use to stable conflicts", async () => {
    const createQuery = {
      insert: vi.fn(),
      select: vi.fn(),
      maybeSingle: vi.fn().mockResolvedValue({
        data: null,
        error: { code: "P0001", message: "PRODUCT_CATEGORY_NAME_EXISTS" },
      }),
    };
    createQuery.insert.mockReturnValue(createQuery);
    createQuery.select.mockReturnValue(createQuery);

    getSupabaseAdmin
      .mockReturnValueOnce({ from: vi.fn().mockReturnValue(createQuery) })
      .mockReturnValueOnce({
        rpc: vi.fn().mockResolvedValue({
          data: null,
          error: { code: "P0001", message: "PRODUCT_CATEGORY_IN_USE" },
        }),
      });

    await expect(productCategoryRepository.create(row.created_by, { name: row.name }))
      .rejects.toMatchObject({ code: "PRODUCT_CATEGORY_NAME_EXISTS", status: 409 });
    await expect(productCategoryRepository.deactivate(row.updated_by, row.id))
      .rejects.toMatchObject({ code: "PRODUCT_CATEGORY_IN_USE", status: 409 });
  });

  it("maps referenced category deletion to stable guidance", async () => {
    getSupabaseAdmin.mockReturnValue({
      rpc: vi.fn().mockResolvedValue({
        data: null,
        error: { code: "P0001", message: "PRODUCT_CATEGORY_HAS_PRODUCTS" },
      }),
    });

    await expect(productCategoryRepository.remove(row.updated_by, row.id))
      .rejects.toMatchObject({
        code: "PRODUCT_CATEGORY_HAS_PRODUCTS",
        status: 409,
        message: "Esta categoría tiene productos asociados. Desactivala para conservar el catálogo y el historial.",
      });
  });
});
