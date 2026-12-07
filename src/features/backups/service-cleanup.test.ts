// @vitest-environment node
import { beforeEach, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => {
  const query = { select: vi.fn(), update: vi.fn(), eq: vi.fn(), delete: vi.fn(), maybeSingle: vi.fn() };
  return { query, download: vi.fn(), remove: vi.fn() };
});
vi.mock("server-only", () => ({}));
vi.mock("@/lib/supabase/admin", () => ({
  createAdminClient: () => ({
    from: () => mocks.query,
    storage: { from: () => ({ download: mocks.download, remove: mocks.remove }) },
  }),
}));

import { cancelImport, completeImport } from "./service";

const record = { id: "attempt", created_by: "admin", kind: "imported", status: "creating", storage_path: "platform/attempt" };

beforeEach(() => {
  vi.resetAllMocks();
  for (const name of ["select", "update", "delete", "eq"] as const) mocks.query[name].mockReturnValue(mocks.query);
  mocks.query.maybeSingle.mockResolvedValueOnce({ data: record, error: null });
  mocks.download.mockResolvedValue({ data: new Blob(["invalid archive"]), error: null });
  mocks.remove.mockResolvedValue({ error: null });
});

it("removes an invalid imported file and its pending record while returning the validation error", async () => {
  vi.stubEnv("NEXT_PUBLIC_SUPABASE_URL", "https://example.supabase.co");
  vi.stubEnv("NEXT_PUBLIC_SUPABASE_ANON_KEY", "test-key");
  try {
    mocks.query.maybeSingle.mockResolvedValueOnce({ data: { storage_path: record.storage_path }, error: null });
    await expect(completeImport(record.created_by, record.id)).rejects.toThrow("dañado");
    expect(mocks.query.eq).toHaveBeenCalledWith("status", "creating");
    expect(mocks.remove).toHaveBeenCalledWith([record.storage_path]);
    expect(mocks.query.delete).toHaveBeenCalledOnce();
  } finally {
    vi.unstubAllEnvs();
  }
});

it("does not remove a file if another request already finalized the import", async () => {
  mocks.query.maybeSingle.mockResolvedValueOnce({ data: null, error: null });
  await cancelImport(record.created_by, record.id);
  expect(mocks.remove).not.toHaveBeenCalled();
  expect(mocks.query.delete).not.toHaveBeenCalled();
});

it("rejects a cancellation by another administrator", async () => {
  await expect(cancelImport("another-admin", record.id)).rejects.toThrow("no está disponible");
  expect(mocks.query.update).not.toHaveBeenCalled();
  expect(mocks.remove).not.toHaveBeenCalled();
});
