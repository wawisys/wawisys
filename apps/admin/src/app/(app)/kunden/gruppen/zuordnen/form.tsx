"use client";

import { GROUP_ASSIGNMENT_FIELDS } from "@wawisys/import/group-assignment-fields";
import { TableImportForm } from "@/components/table-import-form";
import {
  importAssignmentsAction,
  previewAssignmentsAction,
  readAssignmentFileAction,
} from "./actions";

export function AssignmentImportForm() {
  return (
    <TableImportForm
      fields={GROUP_ASSIGNMENT_FIELDS}
      readAction={readAssignmentFileAction}
      previewAction={previewAssignmentsAction}
      importAction={importAssignmentsAction}
      back={{ href: "/kunden/gruppen", label: "Zu den Gruppen" }}
    />
  );
}
