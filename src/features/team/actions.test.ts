// @vitest-environment node
import { beforeEach, describe, expect, it, vi } from "vitest";
const mocks=vi.hoisted(() => ({ role: vi.fn(), create: vi.fn(), remove: vi.fn(), adminRpc: vi.fn(), rpc: vi.fn(), revalidate: vi.fn() }));
vi.mock("@/lib/auth/session", () => ({ requireRole: mocks.role }));
vi.mock("@/lib/supabase/admin", () => ({ createAdminClient: () => ({ auth: { admin: { createUser: mocks.create, deleteUser: mocks.remove } }, rpc: mocks.adminRpc }) }));
vi.mock("@/lib/supabase/server", () => ({ createClient: async () => ({ rpc: mocks.rpc }) }));
vi.mock("next/cache", () => ({ revalidatePath: mocks.revalidate }));
import { createTeamMember, updateTeamMember } from "./actions";
const actor="00000000-0000-4000-8000-000000000001", user="00000000-0000-4000-8000-000000000002";
function form() { const data=new FormData(); data.set("full_name"," Seller "); data.set("email","SELLER@example.com"); data.set("password","Temporary-pass-123"); return data; }
beforeEach(() => {
  vi.clearAllMocks(); mocks.role.mockResolvedValue({ id: actor });
  mocks.create.mockResolvedValue({ data: { user: { id: user } }, error: null });
  mocks.adminRpc.mockResolvedValue({ error: null }); mocks.remove.mockResolvedValue({ error: null }); mocks.rpc.mockResolvedValue({ error: null });
});
describe("business team actions", () => {
  it("uses the authenticated owner and ignores forged tenant and role fields", async () => {
    const data=form(); data.set("business_id","foreign"); data.set("role","super_admin"); data.set("can_credit","on");
    expect((await createTeamMember({},data)).success).toBeTruthy();
    expect(mocks.role).toHaveBeenCalledWith("owner");
    expect(mocks.adminRpc).toHaveBeenCalledWith("register_team_member", { p_actor: actor, p_id: user, p_name: "Seller", p_discount: false, p_credit: true });
    expect(mocks.remove).not.toHaveBeenCalled();
  });
  it("cleans up only its new orphan when profile registration fails", async () => {
    mocks.adminRpc.mockResolvedValue({ error: { message: "UNAUTHORIZED" } });
    expect((await createTeamMember({},form())).error).toBeTruthy();
    expect(mocks.remove).toHaveBeenCalledWith(user);
  });
  it("does not modify or delete an existing account when its email is registered", async () => {
    mocks.create.mockResolvedValue({ data: { user: null }, error: { message: "Already exists" } });
    expect((await createTeamMember({},form())).error).toBeTruthy();
    expect(mocks.adminRpc).not.toHaveBeenCalled(); expect(mocks.remove).not.toHaveBeenCalled();
  });
  it("blocks non-owner actions before touching Auth or the database", async () => {
    mocks.role.mockRejectedValue(new Error("FORBIDDEN"));
    await expect(createTeamMember({},form())).rejects.toThrow("FORBIDDEN");
    expect(mocks.create).not.toHaveBeenCalled(); expect(mocks.adminRpc).not.toHaveBeenCalled();
  });
  it("sends account deactivation and permission changes through the authorized RPC", async () => {
    expect((await updateTeamMember(user,{},form())).success).toBeTruthy();
    expect(mocks.rpc).toHaveBeenCalledWith("update_team_member", { p_id: user, p_name: "Seller", p_active: false, p_discount: false, p_credit: false });
  });
});
