import { z } from "zod";
import {
  applyGroupAssignments,
  applyGroupPrices,
  CustomerGroupError,
  getCustomerGroup,
  groupPriceList,
  listCustomerGroups,
  planGroupAssignments,
  planGroupPrices,
  saveCustomerGroup,
  withTenant,
} from "@wawisys/db";
import { customerGroupPatchSchema, groupPricesSchema } from "../api/schemas";
import { customerGroupJson, groupPriceJson, groupPriceRows } from "../api/serialize";
import { db } from "../db";
import { tool, ToolError } from "./tools";

/*
 * Kundengruppen für Claude (Sprint C18): Gruppen und Händlerpreise lesen und setzen, Kunden
 * zuordnen. Kundendaten gibt kein Werkzeug heraus, auch nicht in Fehlermeldungen. Löschen geht
 * nur im Admin.
 */

const groupId = z.uuid("Unbekannte Gruppe – id aus wawisys_list_customer_groups nehmen.");
const MISSING = "Diese Kundengruppe gibt es nicht (id prüfen).";

const problemList = (problems: { line: number; message: string }[]) =>
  `Nichts gespeichert. ${problems
    .slice(0, 20)
    .map((p) => `Eintrag ${p.line}: ${p.message}`)
    .join(" ")}${problems.length > 20 ? ` … und ${problems.length - 20} weitere.` : ""}`;

export const GROUP_TOOLS = {
  wawisys_list_customer_groups: tool({
    title: "Kundengruppen und Händlerpreise",
    description:
      "Kundengruppen für B2B-Preise lesen: Name, Rabatt in Prozent, Nettoanzeige, Anzahl Kunden und fester Preise. Mit id dazu die Preisliste dieser Gruppe (feste Preise und Staffeln je SKU, immer brutto in Cent). Ohne Kundendaten. Die Preise sind vertraulich und gehören nicht in öffentliche Texte.",
    permission: "customers:read",
    readOnly: true,
    input: {
      id: groupId.optional().describe("Nur diese Gruppe, mit Preisliste"),
      limit: z.number().int().min(1).max(200).default(50).describe("Zeilen der Preisliste"),
      offset: z.number().int().min(0).default(0),
    },
    async run(actor, args) {
      return withTenant(db, actor.tenantId, async (tx) => {
        const groups = (await listCustomerGroups(tx)).filter((g) => !args.id || g.id === args.id);
        if (args.id && groups.length === 0) throw new ToolError(MISSING);
        return {
          count: groups.length,
          groups: groups.map((g) => ({
            ...customerGroupJson(g),
            customers: g.customers,
            fixed_prices: g.prices,
          })),
          ...(args.id
            ? {
                offset: args.offset,
                prices: (
                  await groupPriceList(tx, args.id, { limit: args.limit, offset: args.offset })
                ).map(groupPriceJson),
              }
            : {}),
        };
      });
    },
  }),

  wawisys_save_customer_group: tool({
    title: "Kundengruppe anlegen oder ändern",
    description:
      "Kundengruppe ohne id anlegen (name nötig) oder mit id ändern: Name, percent = Rabatt in Prozent auf alle Einmalkäufe (0 bis 90), show_net = Preise netto zzgl. MwSt. zeigen. Nur angegebene Felder ändern sich; wirkt sofort für alle Kunden der Gruppe. Löschen geht nur im Admin. Schreibt – vorher mit der Person abstimmen.",
    permission: "customers:write",
    readOnly: false,
    input: { id: groupId.optional(), ...customerGroupPatchSchema.shape },
    async run(actor, args) {
      try {
        return await withTenant(db, actor.tenantId, async (tx) => {
          const current = args.id ? await getCustomerGroup(tx, args.id) : null;
          if (args.id && !current) throw new ToolError(MISSING);
          const name = args.name ?? current?.name;
          if (!name) throw new ToolError("Für eine neue Gruppe bitte name angeben.");
          const id = await saveCustomerGroup(
            tx,
            actor.tenantId,
            {
              name,
              percent: args.percent ?? current?.percent ?? 0,
              showNet: args.show_net ?? current?.showNet ?? false,
            },
            current?.id,
          );
          return {
            outcome: current ? "updated" : "created",
            group: customerGroupJson((await getCustomerGroup(tx, id))!),
          };
        });
      } catch (error) {
        if (error instanceof CustomerGroupError) throw new ToolError(error.message);
        throw error;
      }
    },
  }),

  wawisys_set_group_prices: tool({
    title: "Händlerpreise setzen",
    description:
      "Feste Preise und Staffeln einer Kundengruppe per SKU setzen, immer brutto in Cent (auch bei Gruppen mit Nettoanzeige). price_gross: null entfernt den festen Preis. tiers ersetzt die Staffel der Gruppe: {min_quantity, price_gross} gilt für die Variante, {min_quantity, percent} für den ganzen Artikel, [] entfernt sie. Nicht genannte SKUs und Felder bleiben. Bei einem Fehler wird nichts gespeichert. Schreibt – Preise vorher mit der Person abstimmen.",
    permission: "customers:write",
    readOnly: false,
    input: { id: groupId, ...groupPricesSchema.shape },
    async run(actor, args) {
      return withTenant(db, actor.tenantId, async (tx) => {
        if (!(await getCustomerGroup(tx, args.id))) throw new ToolError(MISSING);
        const plan = await planGroupPrices(tx, args.id, groupPriceRows(args.prices), {
          net: false,
        });
        if (plan.problems.length > 0) throw new ToolError(problemList(plan.problems));
        await applyGroupPrices(tx, actor.tenantId, args.id, plan);
        return {
          updated: plan.changes.length,
          // Nicht unter dem normalen Preis: gespeichert, der Kunde zahlt aber den normalen
          without_effect: plan.ineffective,
        };
      });
    },
  }),

  wawisys_assign_customer_group: tool({
    title: "Kunden einer Gruppe zuordnen",
    description:
      "Ordnet Kunden per Kundennummer oder E-Mail einer Kundengruppe zu; group_id null nimmt sie aus ihrer Gruppe. Nur Kunden nennen, die die Person ausdrücklich angegeben hat. Bei einem Fehler wird nichts gespeichert. Die Preise gelten, sobald der Kunde im Shop angemeldet ist. Schreibt – vorher mit der Person abstimmen.",
    permission: "customers:write",
    readOnly: false,
    input: {
      group_id: groupId.nullable(),
      customers: z
        .array(
          z.union([
            z.number().int().min(1).max(2_147_483_647),
            z.string().trim().toLowerCase().pipe(z.email("Kundennummer als Zahl oder E-Mail.")),
          ]),
        )
        .min(1)
        .max(200)
        .describe("Kundennummern (Zahl) oder E-Mail-Adressen"),
    },
    async run(actor, args) {
      return withTenant(db, actor.tenantId, async (tx) => {
        const group = args.group_id ? await getCustomerGroup(tx, args.group_id) : null;
        if (args.group_id && !group) throw new ToolError(MISSING);
        const plan = await planGroupAssignments(
          tx,
          args.customers.map((c, i) => ({
            line: i + 1,
            ...(typeof c === "number" ? { number: c } : { email: c }),
            group: group?.name ?? null,
          })),
        );
        if (plan.problems.length > 0) throw new ToolError(problemList(plan.problems));
        await applyGroupAssignments(tx, plan.changes);
        return {
          group: group?.name ?? null,
          updated: plan.changes.length,
          unchanged: plan.unchanged,
          without_email: plan.withoutEmail,
        };
      });
    },
  }),
} as const;
