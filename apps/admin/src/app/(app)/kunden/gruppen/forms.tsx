"use client";

import { useActionState } from "react";
import { Alert, Button, Field, Input } from "@wawisys/ui";
import {
  saveGroupAction,
  setCustomerGroupAction,
  setPriceAction,
  type GroupFormState,
} from "./actions";

/* B2B-Preise (Sprint C12): Formulare für Kundengruppen */

const SELECT =
  "min-h-11 w-full rounded-control border border-border bg-surface px-3 text-base sm:text-sm";

function Message({ state }: { state: GroupFormState }) {
  if (state.error) return <Alert tone="danger">{state.error}</Alert>;
  if (state.saved) return <Alert tone="success">{state.saved}</Alert>;
  return null;
}

export function GroupForm({
  group,
  disabled,
}: {
  group?: { id: string; name: string; percent: number; showNet: boolean };
  disabled: boolean;
}) {
  const [state, action, pending] = useActionState<GroupFormState, FormData>(saveGroupAction, {});
  return (
    <form action={action} className="space-y-4">
      <input type="hidden" name="id" value={group?.id ?? ""} />
      <Message state={state} />
      <div className="grid gap-3 sm:grid-cols-2">
        <Field label="Name" htmlFor="group-name" hint="z. B. Händler, Gastro, Vereine">
          <Input
            id="group-name"
            name="name"
            maxLength={60}
            required
            disabled={disabled}
            defaultValue={group?.name ?? ""}
          />
        </Field>
        <Field
          label="Rabatt in %"
          htmlFor="group-percent"
          hint="Auf alle Einmalkäufe, wenn es keinen festen Preis gibt; 0 = nur feste Preise"
        >
          <Input
            id="group-percent"
            name="percent"
            type="number"
            inputMode="numeric"
            min={0}
            max={90}
            disabled={disabled}
            defaultValue={group?.percent ?? 0}
          />
        </Field>
      </div>
      <label className="flex min-h-11 items-center gap-3 text-sm">
        <input
          type="checkbox"
          name="showNet"
          defaultChecked={group?.showNet ?? false}
          disabled={disabled}
          className="size-5 accent-brand"
        />
        Preise netto zeigen (zzgl. MwSt.) – für Geschäftskunden
      </label>
      {disabled ? null : (
        <Button type="submit" disabled={pending}>
          {group ? "Speichern" : "Gruppe anlegen"}
        </Button>
      )}
    </form>
  );
}

export function PriceForm({ groupId, net }: { groupId: string; net: boolean }) {
  const [state, action, pending] = useActionState<GroupFormState, FormData>(setPriceAction, {});
  return (
    <form action={action} className="space-y-3">
      <input type="hidden" name="groupId" value={groupId} />
      <Message state={state} />
      <div className="grid gap-3 sm:grid-cols-[1fr_1fr_auto] sm:items-end">
        <Field label="Artikelnummer" htmlFor="price-sku">
          <Input id="price-sku" name="sku" required maxLength={100} autoComplete="off" />
        </Field>
        <Field label={net ? "Preis netto in €" : "Preis brutto in €"} htmlFor="price-value">
          <Input id="price-value" name="price" inputMode="decimal" required placeholder="12,50" />
        </Field>
        <Button type="submit" disabled={pending}>
          Preis setzen
        </Button>
      </div>
    </form>
  );
}

export function CustomerGroupForm({
  customerId,
  groupId,
  groups,
  disabled,
}: {
  customerId: string;
  groupId: string | null;
  groups: { id: string; name: string }[];
  disabled: boolean;
}) {
  const [state, action, pending] = useActionState<GroupFormState, FormData>(
    setCustomerGroupAction,
    {},
  );
  return (
    <form action={action} className="space-y-3">
      <input type="hidden" name="customerId" value={customerId} />
      <Message state={state} />
      <div className="grid gap-3 sm:grid-cols-[1fr_auto] sm:items-end">
        <Field label="Kundengruppe" htmlFor="customer-group">
          <select
            id="customer-group"
            name="groupId"
            defaultValue={groupId ?? ""}
            disabled={disabled}
            className={SELECT}
          >
            <option value="">Keine – normale Preise</option>
            {groups.map((g) => (
              <option key={g.id} value={g.id}>
                {g.name}
              </option>
            ))}
          </select>
        </Field>
        {disabled ? null : (
          <Button type="submit" variant="secondary" disabled={pending}>
            Gruppe speichern
          </Button>
        )}
      </div>
    </form>
  );
}
