export type ProductCategory = {
  id: string;
  name: string;
  isActive: boolean;
  commissionEnabled: boolean;
};

export type ProductCategoryInput = { name: string; commissionEnabled?: boolean };

export type ProductCategoryUpdate = {
  name?: string;
  isActive?: boolean;
  commissionEnabled?: boolean;
};
