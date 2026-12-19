import type { SupabaseClient } from "@supabase/supabase-js";
import { beforeAll, describe, expect, it } from "vitest";
import { anonClient, hasEnv, newInviteToken, newUser, ok } from "./helpers";

// Integration tests: real Supabase project, real Postgres row level security.
// Every run signs up fresh users, so nothing depends on leftover data.

type Ctx = {
  ownerA: SupabaseClient;
  ownerAId: string;
  ownerB: SupabaseClient;
  companyA: string;
  companyB: string;
  tech: SupabaseClient;
  techId: string;
  dispatcher: SupabaseClient;
  alice: SupabaseClient;
  ids: {
    customerAlice: string;
    customerBob: string;
    customerB: string;
    locationAlice: string;
    locationBob: string;
    job1: string; // Alice, assigned to the technician
    job2: string; // Bob, unassigned
    jobB: string; // other company
    invoice1: string; // Alice
    invoiceBob: string;
  };
};

const ctx = {} as Ctx;

async function createCompanyFor(client: SupabaseClient, name: string) {
  ok(await client.rpc("create_company", { p_name: name, p_full_name: name }));
  const profile = ok(
    await client.from("profiles").select("company_id").single(),
  ) as { company_id: string };
  return profile.company_id;
}

async function invite(
  owner: SupabaseClient,
  ownerId: string,
  companyId: string,
  fields: Record<string, unknown>,
) {
  const { token, hash } = newInviteToken();
  ok(
    await owner.from("invites").insert({
      company_id: companyId,
      created_by: ownerId,
      token_hash: hash,
      ...fields,
    }),
  );
  return token;
}

describe.skipIf(!hasEnv)("row level security", () => {
  beforeAll(async () => {
    const a = await newUser("ownerA");
    const b = await newUser("ownerB");
    ctx.ownerA = a.client;
    ctx.ownerAId = a.userId;
    ctx.ownerB = b.client;
    ctx.companyA = await createCompanyFor(a.client, "Company A");
    ctx.companyB = await createCompanyFor(b.client, "Company B");

    const insertOne = async (
      client: SupabaseClient,
      table: string,
      row: Record<string, unknown>,
    ) =>
      (ok(await client.from(table).insert(row).select("id").single()) as {
        id: string;
      }).id;

    const A = ctx.companyA;
    const owner = ctx.ownerA;
    const customerAlice = await insertOne(owner, "customers", { company_id: A, name: "Alice" });
    const customerBob = await insertOne(owner, "customers", { company_id: A, name: "Bob" });
    const locationAlice = await insertOne(owner, "locations", {
      company_id: A, customer_id: customerAlice, address: "1 Alice Way",
    });
    const locationBob = await insertOne(owner, "locations", {
      company_id: A, customer_id: customerBob, address: "2 Bob Street",
    });
    ok(
      await owner.from("location_access").insert({
        location_id: locationAlice, company_id: A, notes: "gate 1111",
      }),
    );
    const job1 = await insertOne(owner, "jobs", {
      company_id: A, customer_id: customerAlice, location_id: locationAlice, title: "Alice job",
    });
    const job2 = await insertOne(owner, "jobs", {
      company_id: A, customer_id: customerBob, location_id: locationBob, title: "Bob job",
    });
    const invoice1 = await insertOne(owner, "invoices", {
      company_id: A, customer_id: customerAlice, job_id: job1, status: "sent", total_cents: 1000,
    });
    const invoiceBob = await insertOne(owner, "invoices", {
      company_id: A, customer_id: customerBob, job_id: job2, status: "sent", total_cents: 2000,
    });

    const customerB = await insertOne(ctx.ownerB, "customers", {
      company_id: ctx.companyB, name: "Other Co Customer",
    });
    const locationB = await insertOne(ctx.ownerB, "locations", {
      company_id: ctx.companyB, customer_id: customerB, address: "9 Other Rd",
    });
    const jobB = await insertOne(ctx.ownerB, "jobs", {
      company_id: ctx.companyB, customer_id: customerB, location_id: locationB, title: "B job",
    });

    ctx.ids = {
      customerAlice, customerBob, customerB, locationAlice, locationBob,
      job1, job2, jobB, invoice1, invoiceBob,
    };

    // Technician joins company A through an invite and gets job1 assigned.
    const tech = await newUser("tech");
    ctx.tech = tech.client;
    ctx.techId = tech.userId;
    const techToken = await invite(owner, a.userId, A, { kind: "staff", role: "technician" });
    ok(await tech.client.rpc("accept_invite", { p_token: techToken, p_full_name: "Tech" }));
    ok(await owner.from("jobs").update({ assigned_to: tech.userId }).eq("id", job1));

    const dispatcher = await newUser("dispatcher");
    ctx.dispatcher = dispatcher.client;
    const dispToken = await invite(owner, a.userId, A, { kind: "staff", role: "dispatcher" });
    ok(await dispatcher.client.rpc("accept_invite", { p_token: dispToken, p_full_name: "Dispatch" }));

    // Alice is linked to the portal through a customer invite.
    const alice = await newUser("alice");
    ctx.alice = alice.client;
    const aliceToken = await invite(owner, a.userId, A, { kind: "customer", customer_id: customerAlice });
    ok(await alice.client.rpc("accept_invite", { p_token: aliceToken, p_full_name: "Alice" }));
  });

  describe("signed-out visitors", () => {
    it.each([
      "customers", "locations", "location_access", "jobs", "invoices",
      "invoice_items", "services", "profiles", "invites", "job_notes",
    ])("cannot read %s", async (table) => {
      const { data, error } = await anonClient().from(table).select("*");
      expect(error ?? data?.length === 0).toBeTruthy();
      expect(data ?? []).toHaveLength(0);
    });

    it("cannot create a company", async () => {
      const { error } = await anonClient().rpc("create_company", {
        p_name: "Nope", p_full_name: "Nope",
      });
      expect(error).not.toBeNull();
    });
  });

  describe("tenant isolation (company B vs company A)", () => {
    it("B sees only its own rows", async () => {
      for (const table of ["customers", "jobs", "locations"]) {
        const rows = ok(await ctx.ownerB.from(table).select("company_id")) as {
          company_id: string;
        }[];
        expect(rows.length).toBeGreaterThan(0);
        expect(rows.every((r) => r.company_id === ctx.companyB)).toBe(true);
      }
    });

    it("B cannot read A's job, invoice or access notes by id", async () => {
      const { ids } = ctx;
      expect(ok(await ctx.ownerB.from("jobs").select("id").eq("id", ids.job1))).toHaveLength(0);
      expect(ok(await ctx.ownerB.from("invoices").select("id").eq("id", ids.invoice1))).toHaveLength(0);
      expect(
        ok(await ctx.ownerB.from("location_access").select("notes").eq("location_id", ids.locationAlice)),
      ).toHaveLength(0);
    });

    it("B cannot write into A", async () => {
      const { ids } = ctx;
      const insert = await ctx.ownerB.from("jobs").insert({
        company_id: ctx.companyA, customer_id: ids.customerAlice,
        location_id: ids.locationAlice, title: "injected",
      });
      expect(insert.error).not.toBeNull();

      const update = await ctx.ownerB.from("jobs").update({ title: "hacked" }).eq("id", ids.job1).select();
      expect(update.data ?? []).toHaveLength(0);

      await ctx.ownerB.from("customers").delete().eq("id", ids.customerAlice);
      expect(
        ok(await ctx.ownerA.from("customers").select("id").eq("id", ids.customerAlice)),
      ).toHaveLength(1);
      expect(ok(await ctx.ownerA.from("jobs").select("title").eq("id", ids.job1))).toEqual([
        { title: "Alice job" },
      ]);
    });

    it("B cannot move a row it owns into A's company", async () => {
      const { error } = await ctx.ownerB
        .from("customers")
        .update({ company_id: ctx.companyA })
        .eq("id", ctx.ids.customerB);
      expect(error).not.toBeNull();
    });
  });

  describe("technician", () => {
    it("sees only jobs assigned to them", async () => {
      const jobs = ok(await ctx.tech.from("jobs").select("id")) as { id: string }[];
      expect(jobs.map((j) => j.id)).toEqual([ctx.ids.job1]);
    });

    it("sees only the customer of an assigned job", async () => {
      const rows = ok(await ctx.tech.from("customers").select("id")) as { id: string }[];
      expect(rows.map((r) => r.id)).toEqual([ctx.ids.customerAlice]);
    });

    it("cannot see invoices or invites", async () => {
      expect(ok(await ctx.tech.from("invoices").select("id"))).toHaveLength(0);
      expect(ok(await ctx.tech.from("invites").select("id"))).toHaveLength(0);
    });

    it("cannot create customers, invoices or invites", async () => {
      const { ids } = ctx;
      const customer = await ctx.tech.from("customers").insert({ company_id: ctx.companyA, name: "x" });
      const invoice = await ctx.tech.from("invoices").insert({
        company_id: ctx.companyA, customer_id: ids.customerAlice,
      });
      const { hash } = newInviteToken();
      const inv = await ctx.tech.from("invites").insert({
        company_id: ctx.companyA, created_by: ctx.techId, kind: "staff",
        role: "technician", token_hash: hash,
      });
      expect(customer.error).not.toBeNull();
      expect(invoice.error).not.toBeNull();
      expect(inv.error).not.toBeNull();
    });

    it("cannot promote themselves", async () => {
      await ctx.tech.from("profiles").update({ role: "owner" }).eq("id", ctx.techId);
      const me = ok(await ctx.tech.from("profiles").select("role").eq("id", ctx.techId)) as {
        role: string;
      }[];
      expect(me[0].role).toBe("technician");
    });

    it("cannot hand their job to someone else or touch other jobs", async () => {
      const reassign = await ctx.tech
        .from("jobs").update({ assigned_to: ctx.ownerAId }).eq("id", ctx.ids.job1);
      expect(reassign.error).not.toBeNull();

      const other = await ctx.tech
        .from("jobs").update({ title: "x" }).eq("id", ctx.ids.job2).select();
      expect(other.data ?? []).toHaveLength(0);
    });

    it("can add notes to their job but not to another", async () => {
      const mine = await ctx.tech.from("job_notes").insert({
        company_id: ctx.companyA, job_id: ctx.ids.job1, author: ctx.techId, body: "done",
      });
      const theirs = await ctx.tech.from("job_notes").insert({
        company_id: ctx.companyA, job_id: ctx.ids.job2, author: ctx.techId, body: "nope",
      });
      expect(mine.error).toBeNull();
      expect(theirs.error).not.toBeNull();
    });

    it("sees the address of an assigned job but not other addresses", async () => {
      const rows = ok(await ctx.tech.from("locations").select("id")) as { id: string }[];
      expect(rows.map((r) => r.id)).toEqual([ctx.ids.locationAlice]);
    });
  });

  describe("gate codes follow the job lifecycle", () => {
    const notes = async (client: SupabaseClient) =>
      ok(await client.from("location_access").select("notes")) as { notes: string }[];

    const setStatus = async (status: string) =>
      ok(await ctx.ownerA.from("jobs").update({ status }).eq("id", ctx.ids.job1));

    it("hidden while the job is new", async () => {
      await setStatus("new");
      expect(await notes(ctx.tech)).toHaveLength(0);
    });

    it("visible while scheduled and in progress", async () => {
      await setStatus("scheduled");
      expect(await notes(ctx.tech)).toEqual([{ notes: "gate 1111" }]);
      await setStatus("in_progress");
      expect(await notes(ctx.tech)).toEqual([{ notes: "gate 1111" }]);
    });

    it("hidden again once completed", async () => {
      await setStatus("completed");
      expect(await notes(ctx.tech)).toHaveLength(0);
    });

    it("the owner always sees them", async () => {
      expect(await notes(ctx.ownerA)).toEqual([{ notes: "gate 1111" }]);
    });

    it("the customer never sees them", async () => {
      await setStatus("in_progress");
      expect(await notes(ctx.alice)).toHaveLength(0);
    });
  });

  describe("dispatcher", () => {
    it("can create customers and read invoices", async () => {
      const created = await ctx.dispatcher.from("customers").insert({
        company_id: ctx.companyA, name: "Made by dispatcher",
      });
      expect(created.error).toBeNull();
      expect((ok(await ctx.dispatcher.from("invoices").select("id")) as unknown[]).length).toBe(2);
    });

    it("cannot invite team members (owner only)", async () => {
      const { hash } = newInviteToken();
      const { error } = await ctx.dispatcher.from("invites").insert({
        company_id: ctx.companyA, created_by: (await ctx.dispatcher.auth.getUser()).data.user!.id,
        kind: "staff", role: "technician", token_hash: hash,
      });
      expect(error).not.toBeNull();
    });
  });

  describe("customer portal", () => {
    it("sees only their own jobs, address and invoices", async () => {
      const jobs = ok(await ctx.alice.from("jobs").select("id")) as { id: string }[];
      const invoices = ok(await ctx.alice.from("invoices").select("id")) as { id: string }[];
      const locations = ok(await ctx.alice.from("locations").select("id")) as { id: string }[];
      const customers = ok(await ctx.alice.from("customers").select("id")) as { id: string }[];
      expect(jobs.map((j) => j.id)).toEqual([ctx.ids.job1]);
      expect(invoices.map((i) => i.id)).toEqual([ctx.ids.invoice1]);
      expect(locations.map((l) => l.id)).toEqual([ctx.ids.locationAlice]);
      expect(customers.map((c) => c.id)).toEqual([ctx.ids.customerAlice]);
    });

    it("cannot see other customers' data", async () => {
      const { ids } = ctx;
      expect(ok(await ctx.alice.from("jobs").select("id").eq("id", ids.job2))).toHaveLength(0);
      expect(ok(await ctx.alice.from("invoices").select("id").eq("id", ids.invoiceBob))).toHaveLength(0);
      expect(ok(await ctx.alice.from("jobs").select("id").eq("id", ids.jobB))).toHaveLength(0);
    });

    it("cannot write anything", async () => {
      const { ids } = ctx;
      const job = await ctx.alice.from("jobs").insert({
        company_id: ctx.companyA, customer_id: ids.customerAlice,
        location_id: ids.locationAlice, title: "self-booked",
      });
      const update = await ctx.alice.from("jobs").update({ title: "x" }).eq("id", ids.job1).select();
      const pay = await ctx.alice
        .from("invoices").update({ status: "paid" }).eq("id", ids.invoice1).select();
      expect(job.error).not.toBeNull();
      expect(update.data ?? []).toHaveLength(0);
      expect(pay.data ?? []).toHaveLength(0);
      const status = ok(
        await ctx.ownerA.from("invoices").select("status").eq("id", ids.invoice1),
      ) as { status: string }[];
      expect(status[0].status).toBe("sent");
    });
  });

  describe("demo reset", () => {
    it("signed-out visitors cannot call it", async () => {
      const reset = await anonClient().rpc("reset_demo", { p_force: true });
      const check = await anonClient().rpc("is_demo");
      expect(reset.error).not.toBeNull();
      expect(check.error).not.toBeNull();
    });

    it("a normal company cannot reset anything", async () => {
      const before = ok(await ctx.ownerA.from("customers").select("id")) as unknown[];
      const { error } = await ctx.ownerA.rpc("reset_demo", { p_force: true });
      expect(error).not.toBeNull();
      const after = ok(await ctx.ownerA.from("customers").select("id")) as unknown[];
      expect(after.length).toBe(before.length);
    });

    it("is_demo is false for a normal company, technician and customer", async () => {
      for (const client of [ctx.ownerA, ctx.tech, ctx.alice]) {
        const { data, error } = await client.rpc("is_demo");
        expect(error).toBeNull();
        expect(data).toBe(false);
      }
    });

    it("the demo configuration table is not readable through the API", async () => {
      const { data, error } = await ctx.ownerA.from("demo_config").select("*");
      expect(error ?? (data ?? []).length === 0).toBeTruthy();
      expect(data ?? []).toHaveLength(0);
    });
  });

  describe("invites", () => {
    it("a link cannot be used twice", async () => {
      const token = await invite(ctx.ownerA, ctx.ownerAId, ctx.companyA, {
        kind: "staff", role: "technician",
      });
      const first = await newUser("first");
      const second = await newUser("second");
      expect(
        (await first.client.rpc("accept_invite", { p_token: token, p_full_name: "One" })).error,
      ).toBeNull();
      expect(
        (await second.client.rpc("accept_invite", { p_token: token, p_full_name: "Two" })).error,
      ).not.toBeNull();
    });

    it("an expired link is rejected", async () => {
      const token = await invite(ctx.ownerA, ctx.ownerAId, ctx.companyA, {
        kind: "staff", role: "technician",
        expires_at: new Date(Date.now() - 60_000).toISOString(),
      });
      const user = await newUser("late");
      const { error } = await user.client.rpc("accept_invite", { p_token: token, p_full_name: "Late" });
      expect(error).not.toBeNull();
    });

    it("a guessed token is rejected", async () => {
      const user = await newUser("guess");
      const { error } = await user.client.rpc("accept_invite", {
        p_token: newInviteToken().token, p_full_name: "Guess",
      });
      expect(error).not.toBeNull();
    });

    it("someone already in a company cannot join another", async () => {
      const token = await invite(ctx.ownerA, ctx.ownerAId, ctx.companyA, {
        kind: "staff", role: "technician",
      });
      const { error } = await ctx.ownerB.rpc("accept_invite", { p_token: token, p_full_name: "B" });
      expect(error).not.toBeNull();
      expect(ok(await ctx.ownerB.from("profiles").select("company_id"))).toEqual(
        expect.arrayContaining([{ company_id: ctx.companyB }]),
      );
    });

    it("a user cannot create a second company", async () => {
      const { error } = await ctx.ownerA.rpc("create_company", { p_name: "Again", p_full_name: "x" });
      expect(error).not.toBeNull();
    });

    it("only the hash is stored, never the link token", async () => {
      const token = await invite(ctx.ownerA, ctx.ownerAId, ctx.companyA, {
        kind: "staff", role: "technician",
      });
      const rows = ok(await ctx.ownerA.from("invites").select("token_hash")) as {
        token_hash: string;
      }[];
      expect(rows.some((r) => r.token_hash === token)).toBe(false);
      expect(rows.every((r) => /^[0-9a-f]{64}$/.test(r.token_hash))).toBe(true);
    });
  });
});
