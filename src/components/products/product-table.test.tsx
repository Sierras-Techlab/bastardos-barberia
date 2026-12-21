import { render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { expect, it, vi } from "vitest";

import { ProductTable } from "@/components/products/product-table";
import { TooltipProvider } from "@/components/ui/tooltip";
import type { CatalogProduct } from "@/types/product";

const product: CatalogProduct = {
  id: "pomada",
  name: "Pomada",
  price: 12000,
  stock: 5,
  isActive: true,
  category: { id: "peinado", name: "Peinado", isActive: true, commissionEnabled: true },
};

it.each([true, false])("shows the category commission on hover and focus (%s)", async (commissionEnabled) => {
  const user = userEvent.setup();
  const label = commissionEnabled ? "Con comisión" : "Sin comisión";
  render(
    <TooltipProvider>
      <ProductTable
        products={[{ ...product, category: { ...product.category, commissionEnabled } }]}
        sort="original"
        onSortChange={vi.fn()}
      />
    </TooltipProvider>,
  );

  const cell = screen.getByRole("cell", { name: /Peinado/ });
  const indicator = within(cell).getByRole("button", { name: `Peinado · ${label}` });
  await user.hover(indicator);
  expect(await screen.findByRole("tooltip")).toHaveTextContent(label);
  await user.unhover(indicator);
  await waitFor(() => expect(screen.queryByRole("tooltip")).not.toBeInTheDocument());

  await user.tab();
  await user.tab();
  await user.tab();
  expect(indicator).toHaveFocus();
  expect(await screen.findByRole("tooltip")).toHaveTextContent(label);
});
