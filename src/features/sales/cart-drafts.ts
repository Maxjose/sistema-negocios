import { z } from "zod";
import { saleUnits } from "@/features/catalog/measurement";

const draftSchema = z.object({
  items: z.array(z.object({
    id: z.string(),
    name: z.string(),
    presentationId: z.uuid().optional(),
    unitsPerPresentation: z.number().int().min(2).max(2_147_483_647).optional(),
    saleUnit: z.enum(saleUnits),
    quantity: z.number().int().positive().max(2_147_483_647),
  })).max(100),
  discount: z.number().min(0),
  payments: z.array(z.object({
    payment_method_id: z.string(),
    amount: z.number().min(0),
    cash_received: z.string().max(32).optional(),
  })).min(1).max(5),
  saleType: z.enum(["cash", "credit"]),
  customerId: z.string(),
  dueDate: z.string(),
  note: z.string().max(500),
});

export type CartDraft = z.infer<typeof draftSchema>;
export type CartSlot = 0 | 1;
export const cartSlots = [0, 1] as const;
export const emptyPayment: CartDraft["payments"][number] = { payment_method_id: "", amount: 0 };

const emptyDraft: CartDraft = {
  items: [], discount: 0, payments: [emptyPayment], saleType: "cash", customerId: "", dueDate: "", note: "",
};
const workspaceSchema = z.object({
  active: z.union([z.literal(0), z.literal(1)]),
  drafts: z.tuple([draftSchema, draftSchema]),
});
type Workspace = z.infer<typeof workspaceSchema>;
const emptyWorkspace: Workspace = { active: 0, drafts: [emptyDraft, emptyDraft] };

export function parseCartSlot(value: unknown): CartSlot | undefined {
  return value === "1" ? 0 : value === "2" ? 1 : undefined;
}

export function createCartStore(scope?: string, initialSlot?: CartSlot) {
  const key = scope ? `monii:pos-drafts:v1:${scope}` : undefined;
  let snapshot: Workspace | undefined;
  const listeners = new Set<() => void>();

  function getSnapshot(): Workspace {
    if (snapshot) return snapshot;
    let saved: Workspace | undefined;
    if (key) {
      try {
        const result = workspaceSchema.safeParse(JSON.parse(sessionStorage.getItem(key) ?? "null"));
        if (result.success) saved = result.data;
      } catch {
        // Malformed or unavailable browser storage leaves the POS usable in memory.
      }
    }
    snapshot = saved ?? emptyWorkspace;
    if (initialSlot !== undefined) snapshot = { ...snapshot, active: initialSlot };
    return snapshot;
  }

  function save(next: Workspace) {
    snapshot = next;
    if (key) {
      try {
        sessionStorage.setItem(key, JSON.stringify(next));
      } catch {
        // Storage can be unavailable in some browser sessions.
      }
    }
    listeners.forEach((listener) => listener());
  }

  function replaceDraft(workspace: Workspace, slot: CartSlot, draft: CartDraft): Workspace {
    const drafts = [...workspace.drafts] as Workspace["drafts"];
    drafts[slot] = draft;
    return { ...workspace, drafts };
  }

  return {
    subscribe(listener: () => void) {
      listeners.add(listener);
      return () => { listeners.delete(listener); };
    },
    getSnapshot,
    getServerSnapshot: () => emptyWorkspace,
    select(slot: CartSlot) {
      save({ ...getSnapshot(), active: slot });
    },
    update(change: (draft: CartDraft) => CartDraft) {
      const workspace = getSnapshot();
      save(replaceDraft(workspace, workspace.active, change(workspace.drafts[workspace.active])));
    },
    clear(slot: CartSlot, nextSlot = slot) {
      save({ ...replaceDraft(getSnapshot(), slot, emptyDraft), active: nextSlot });
    },
  };
}
