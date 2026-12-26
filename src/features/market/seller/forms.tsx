import { SelectField, TextField, colorTokens } from "@hivorr/design"
import type { TaxonomyRegistry } from "@hivorr/shared"

import {
  taxonomyAttributes,
  taxonomyNodesForLevel,
  taxonomyProductTypes,
  taxonomySubcategories,
} from "./shared"
import { SellerFieldNote } from "./ui"

/**
 * Seller product taxonomy controls (EP-04-051).
 *
 * Categories, subcategories, product types and attribute definitions come from
 * the active server taxonomy registry only. Sellers never invent or rename
 * taxonomy values; the server validates the binding on every write.
 */
export function SellerTaxonomyFields({
  registry,
  categoryId,
  subcategoryId,
  productTypeId,
  attributes,
  onCategoryChange,
  onSubcategoryChange,
  onProductTypeChange,
  onAttributeChange,
  disabled = false,
}: {
  readonly registry: TaxonomyRegistry
  readonly categoryId: string
  readonly subcategoryId: string
  readonly productTypeId: string
  readonly attributes: Readonly<Record<string, string>>
  readonly onCategoryChange: (value: string) => void
  readonly onSubcategoryChange: (value: string) => void
  readonly onProductTypeChange: (value: string) => void
  readonly onAttributeChange: (key: string, value: string) => void
  readonly disabled?: boolean
}) {
  const categories = taxonomyNodesForLevel(registry, "category")
  const subcategories = categoryId ? taxonomySubcategories(registry, categoryId) : []
  const productTypes = subcategoryId ? taxonomyProductTypes(registry, subcategoryId) : []
  const definitions = productTypeId ? taxonomyAttributes(registry, productTypeId) : []

  return (
    <div style={{ display: "flex", flexDirection: "column", gap: 14 }}>
      <SelectField
        label="Category *"
        value={categoryId}
        onChange={onCategoryChange}
        options={categories.map((node) => ({ value: node.id, label: node.name }))}
        emptyLabel={
          categories.length === 0 ? "No active product categories configured" : "Select a category"
        }
        disabled={disabled}
      />
      <div
        style={{
          display: "grid",
          gridTemplateColumns: "repeat(auto-fit, minmax(180px, 1fr))",
          gap: 12,
        }}
      >
        <SelectField
          label="Subcategory"
          value={subcategoryId}
          onChange={onSubcategoryChange}
          options={subcategories.map((node) => ({ value: node.id, label: node.name }))}
          emptyLabel={categoryId ? "No subcategory" : "Select a category first"}
          disabled={disabled || !categoryId}
        />
        <SelectField
          label="Product type"
          value={productTypeId}
          onChange={onProductTypeChange}
          options={productTypes.map((node) => ({ value: node.id, label: node.name }))}
          emptyLabel={subcategoryId ? "No product type" : "Select a subcategory first"}
          disabled={disabled || !subcategoryId}
        />
      </div>

      {definitions.length > 0 ? (
        <div
          style={{
            display: "flex",
            flexDirection: "column",
            gap: 12,
            padding: 14,
            borderRadius: 14,
            border: `1px solid ${colorTokens.border}`,
            background: colorTokens.surfaceMuted,
          }}
        >
          <p style={{ fontSize: 12, fontWeight: 700, color: colorTokens.ink }}>
            Product attributes for the selected product type
          </p>
          {definitions.map((definition) => {
            const label = `${definition.label}${definition.isRequired ? " *" : ""}${
              definition.unit ? ` (${definition.unit})` : ""
            }`
            const value = attributes[definition.key] ?? ""
            if (definition.dataType === "enum") {
              return (
                <SelectField
                  key={definition.key}
                  label={label}
                  value={value}
                  onChange={(next) => onAttributeChange(definition.key, next)}
                  options={(definition.enumValues ?? []).map((entry) => ({
                    value: entry,
                    label: entry,
                  }))}
                  emptyLabel="Select a value"
                  disabled={disabled}
                />
              )
            }
            if (definition.dataType === "boolean") {
              return (
                <SelectField
                  key={definition.key}
                  label={label}
                  value={value}
                  onChange={(next) => onAttributeChange(definition.key, next)}
                  options={[
                    { value: "true", label: "Yes" },
                    { value: "false", label: "No" },
                  ]}
                  emptyLabel="Select a value"
                  disabled={disabled}
                />
              )
            }
            return (
              <TextField
                key={definition.key}
                label={label}
                value={value}
                type={definition.dataType === "date" ? "date" : "text"}
                inputMode={definition.dataType === "number" ? "decimal" : undefined}
                onChange={(event) => onAttributeChange(definition.key, event.target.value)}
                disabled={disabled}
              />
            )
          })}
        </div>
      ) : null}

      <SellerFieldNote>
        Categories, subcategories, product types and attributes are controlled by Hivorr
        administrators. Only active taxonomy entries are selectable, and the server validates the
        binding when a draft is saved.
      </SellerFieldNote>
    </div>
  )
}
