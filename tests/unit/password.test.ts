import { beforeEach, describe, expect, it, vi } from "vitest";

const auth = { getUser: vi.fn(), updateUser: vi.fn() };
const rpc = vi.fn();
vi.mock("@/lib/supabase/server", () => ({ createClient: async () => ({ auth, rpc }) }));
vi.mock("next/navigation", () => ({
  redirect: (to: string) => {
    throw new Error(`redirect:${to}`);
  },
}));

const { updatePassword } = await import("@/app/reset-password/actions");

const form = (password: string, repeat = password) => {
  const data = new FormData();
  data.set("password", password);
  data.set("repeat", repeat);
  return data;
};

describe("changing the password", () => {
  beforeEach(() => {
    vi.resetAllMocks();
    auth.getUser.mockResolvedValue({ data: { user: { id: "u" } } });
    auth.updateUser.mockResolvedValue({ error: null });
    rpc.mockResolvedValue({ data: false });
  });

  it("refuses the shared demo accounts", async () => {
    rpc.mockResolvedValue({ data: true });
    expect((await updatePassword({}, form("long-enough-1"))).error).toContain("demo");
    expect(auth.updateUser).not.toHaveBeenCalled();
  });

  it("refuses a short or mistyped password", async () => {
    expect((await updatePassword({}, form("short"))).error).toBeDefined();
    expect((await updatePassword({}, form("long-enough-1", "long-enough-2"))).error).toContain("match");
    expect(auth.updateUser).not.toHaveBeenCalled();
  });

  it("sends a signed-out visitor to ask for a new link", async () => {
    auth.getUser.mockResolvedValue({ data: { user: null } });
    await expect(updatePassword({}, form("long-enough-1"))).rejects.toThrow("redirect:/forgot-password");
  });

  it("changes the password of a normal account", async () => {
    await expect(updatePassword({}, form("long-enough-1"))).rejects.toThrow("redirect:/dashboard");
    expect(auth.updateUser).toHaveBeenCalledWith({ password: "long-enough-1" });
  });
});
