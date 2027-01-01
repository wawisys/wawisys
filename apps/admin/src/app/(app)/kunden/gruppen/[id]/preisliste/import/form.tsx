"use client";

import { GROUP_PRICE_FIELDS } from "@wawisys/import/group-price-fields";
import { TableImportForm } from "@/components/table-import-form";
import {
  importGroupPricesAction,
  previewGroupPricesAction,
  readGroupPriceFileAction,
} from "./actions";

export function GroupPriceImportForm({ groupId }: { groupId: string }) {
  return (
    <TableImportForm
      fields={GROUP_PRICE_FIELDS}
      extra={{ groupId }}
      readAction={readGroupPriceFileAction}
      previewAction={previewGroupPricesAction}
      importAction={importGroupPricesAction}
      back={{ href: `/kunden/gruppen/${groupId}`, label: "Zur Gruppe" }}
    />
  );
}
