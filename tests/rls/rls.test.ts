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

  describe("quotes, requests, branding and portal payments", () => {
    const f = {} as {
      quoteSent: string; optionalItem: string; quoteSent2: string; quoteDraft: string;
      quoteBob: string; invoiceToPay: string; invoiceOther: string; bob: SupabaseClient;
    };
    const insertId = async (client: SupabaseClient, table: string, row: Record<string, unknown>) =>
      (ok(await client.from(table).insert(row).select("id").single()) as { id: string }).id;

    beforeAll(async () => {
      const A = ctx.companyA;
      const { ids, ownerA: owner } = ctx;
      const quote = (customer: string, location: string, extra: Record<string, unknown> = {}) =>
        insertId(owner, "quotes", {
          company_id: A, customer_id: customer, location_id: location,
          title: "Quote", tax_bps: 1000, ...extra,
        });

      f.quoteSent = await quote(ids.customerAlice, ids.locationAlice, { status: "sent" });
      await insertId(owner, "quote_items", {
        company_id: A, quote_id: f.quoteSent, description: "Base work",
        quantity: 1, unit_price_cents: 10000, optional: false, selected: true, position: 0,
      });
      f.optionalItem = await insertId(owner, "quote_items", {
        company_id: A, quote_id: f.quoteSent, description: "Extra",
        quantity: 1, unit_price_cents: 5000, optional: true, selected: false, position: 1,
      });
      f.quoteSent2 = await quote(ids.customerAlice, ids.locationAlice, { status: "sent" });
      f.quoteDraft = await quote(ids.customerAlice, ids.locationAlice, { status: "draft" });
      await insertId(owner, "quote_items", {
        company_id: A, quote_id: f.quoteDraft, description: "Hidden draft line",
        quantity: 1, unit_price_cents: 100, position: 0,
      });
      f.quoteBob = await quote(ids.customerBob, ids.locationBob, { status: "sent" });

      f.invoiceToPay = await insertId(owner, "invoices", {
        company_id: A, customer_id: ids.customerAlice, status: "sent", total_cents: 4200,
      });
      f.invoiceOther = await insertId(owner, "invoices", {
        company_id: A, customer_id: ids.customerBob, status: "sent", total_cents: 800,
      });

      await insertId(owner, "services", { company_id: A, name: "Service A", default_price_cents: 100 });
      await insertId(ctx.ownerB, "services", { company_id: ctx.companyB, name: "Service B", default_price_cents: 100 });

      // A second portal customer (Bob) in company A.
      const bob = await newUser("bob");
      f.bob = bob.client;
      const token = await invite(owner, ctx.ownerAId, A, { kind: "customer", customer_id: ids.customerBob });
      ok(await bob.client.rpc("accept_invite", { p_token: token, p_full_name: "Bob" }));
    });

    describe("quotes", () => {
      it("a portal customer sees sent quotes but never drafts or other customers' quotes", async () => {
        const ids = (ok(await ctx.alice.from("quotes").select("id")) as { id: string }[]).map((q) => q.id);
        expect(ids).toEqual(expect.arrayContaining([f.quoteSent, f.quoteSent2]));
        expect(ids).not.toContain(f.quoteDraft);
        expect(ids).not.toContain(f.quoteBob);
      });

      it("draft quote lines stay hidden", async () => {
        const rows = ok(await ctx.alice.from("quote_items").select("id").eq("quote_id", f.quoteDraft)) as unknown[];
        expect(rows).toHaveLength(0);
      });

      it("technicians see no quotes or requests", async () => {
        expect(ok(await ctx.tech.from("quotes").select("id"))).toHaveLength(0);
        expect(ok(await ctx.tech.from("service_requests").select("id"))).toHaveLength(0);
      });

      it("a customer cannot edit a quote directly", async () => {
        const res = await ctx.alice.from("quotes").update({ status: "approved", total_cents: 1 }).eq("id", f.quoteSent).select();
        expect(res.data ?? []).toHaveLength(0);
      });

      it("another customer cannot answer someone else's quote", async () => {
        const { error } = await f.bob.rpc("respond_to_quote", {
          p_quote: f.quoteSent, p_action: "approve", p_selected: [], p_signature: "Bob", p_message: "",
        });
        expect(error).not.toBeNull();
      });

      it("a draft cannot be approved", async () => {
        const { error } = await ctx.alice.rpc("respond_to_quote", {
          p_quote: f.quoteDraft, p_action: "approve", p_selected: [], p_signature: "Alice A", p_message: "",
        });
        expect(error).not.toBeNull();
      });

      it("approval needs a signature", async () => {
        const { error } = await ctx.alice.rpc("respond_to_quote", {
          p_quote: f.quoteSent2, p_action: "approve", p_selected: [], p_signature: " ", p_message: "",
        });
        expect(error).not.toBeNull();
      });

      it("approval recomputes the total in the database from the chosen extras", async () => {
        const res = await ctx.alice.rpc("respond_to_quote", {
          p_quote: f.quoteSent, p_action: "approve", p_selected: [f.optionalItem],
          p_signature: "Alice Customer", p_message: "",
        });
        expect(res.error).toBeNull();
        expect(res.data).toBe("approved");
        const q = ok(await ctx.ownerA.from("quotes").select("status, total_cents, signature_name").eq("id", f.quoteSent).single()) as {
          status: string; total_cents: number; signature_name: string;
        };
        // (10000 base + 5000 chosen extra) + 10% tax
        expect(q).toEqual({ status: "approved", total_cents: 16500, signature_name: "Alice Customer" });
      });

      it("an answered quote cannot be answered again", async () => {
        const { error } = await ctx.alice.rpc("respond_to_quote", {
          p_quote: f.quoteSent, p_action: "decline", p_selected: [], p_signature: "", p_message: "",
        });
        expect(error).not.toBeNull();
      });

      it("asking for changes needs a message", async () => {
        const bad = await ctx.alice.rpc("respond_to_quote", {
          p_quote: f.quoteSent2, p_action: "changes", p_selected: [], p_signature: "", p_message: "",
        });
        expect(bad.error).not.toBeNull();
        const good = await ctx.alice.rpc("respond_to_quote", {
          p_quote: f.quoteSent2, p_action: "changes", p_selected: [], p_signature: "", p_message: "Please add a filter",
        });
        expect(good.data).toBe("changes_requested");
      });
    });

    describe("service requests", () => {
      it("a customer can send a request for themselves", async () => {
        const { error } = await ctx.alice.from("service_requests").insert({
          company_id: ctx.companyA, customer_id: ctx.ids.customerAlice, description: "Please check my AC",
        });
        expect(error).toBeNull();
      });

      it("a customer cannot file a request as someone else or in another company", async () => {
        const asBob = await ctx.alice.from("service_requests").insert({
          company_id: ctx.companyA, customer_id: ctx.ids.customerBob, description: "Spoofed",
        });
        const otherCompany = await ctx.alice.from("service_requests").insert({
          company_id: ctx.companyB, customer_id: ctx.ids.customerAlice, description: "Wrong company",
        });
        expect(asBob.error).not.toBeNull();
        expect(otherCompany.error).not.toBeNull();
      });

      it("customers only see their own requests", async () => {
        const mine = ok(await ctx.alice.from("service_requests").select("customer_id")) as { customer_id: string }[];
        expect(mine.length).toBeGreaterThan(0);
        expect(mine.every((r) => r.customer_id === ctx.ids.customerAlice)).toBe(true);
        expect(ok(await f.bob.from("service_requests").select("id"))).toHaveLength(0);
      });

      it("a portal customer sees their company's services and no other company's", async () => {
        const names = (ok(await ctx.alice.from("services").select("name")) as { name: string }[]).map((s) => s.name);
        expect(names).toContain("Service A");
        expect(names).not.toContain("Service B");
      });
    });

    describe("branding", () => {
      it("only the owner can change company branding", async () => {
        await ctx.tech.from("companies").update({ brand_color: "#111111" }).eq("id", ctx.companyA);
        await ctx.dispatcher.from("companies").update({ brand_color: "#222222" }).eq("id", ctx.companyA);
        const row = ok(await ctx.ownerA.from("companies").select("brand_color").single()) as { brand_color: string };
        expect(row.brand_color).toBe("#047857");

        const own = await ctx.ownerA.from("companies").update({ brand_color: "#2563eb" }).eq("id", ctx.companyA);
        expect(own.error).toBeNull();
      });

      it("rejects a colour that is not a hex code", async () => {
        const { error } = await ctx.ownerA.from("companies").update({ brand_color: "red" }).eq("id", ctx.companyA);
        expect(error).not.toBeNull();
      });

      it("another company cannot rebrand this one", async () => {
        await ctx.ownerB.from("companies").update({ brand_color: "#000000" }).eq("id", ctx.companyA);
        const row = ok(await ctx.ownerA.from("companies").select("brand_color").single()) as { brand_color: string };
        expect(row.brand_color).toBe("#2563eb");
      });

      it("a portal customer gets their own company's branding only", async () => {
        const rows = ok(await ctx.alice.rpc("portal_company")) as { name: string; brand_color: string }[];
        expect(rows).toHaveLength(1);
        expect(rows[0]).toMatchObject({ name: "Company A", brand_color: "#2563eb" });
      });

      it("only the owner can upload a logo into their company folder", async () => {
        const png = new Blob([new Uint8Array([137, 80, 78, 71])], { type: "image/png" });
        const asTech = await ctx.tech.storage.from("logos").upload(`${ctx.companyA}/t-${Date.now()}.png`, png, { contentType: "image/png" });
        const intoOther = await ctx.ownerB.storage.from("logos").upload(`${ctx.companyA}/x-${Date.now()}.png`, png, { contentType: "image/png" });
        const asOwner = await ctx.ownerA.storage.from("logos").upload(`${ctx.companyA}/o-${Date.now()}.png`, png, { contentType: "image/png" });
        expect(asTech.error).not.toBeNull();
        expect(intoOther.error).not.toBeNull();
        expect(asOwner.error).toBeNull();
      });

      it("a logo must be an image", async () => {
        const text = new Blob(["hello"], { type: "text/plain" });
        const { error } = await ctx.ownerA.storage.from("logos").upload(`${ctx.companyA}/bad-${Date.now()}.txt`, text, { contentType: "text/plain" });
        expect(error).not.toBeNull();
      });
    });

    describe.skipIf(!process.env.INVOICE_PAID_SECRET)("paying an invoice from the portal", () => {
      const secret = () => process.env.INVOICE_PAID_SECRET!;

      it("a customer cannot mark an invoice paid without the server secret", async () => {
        const { error } = await ctx.alice.rpc("mark_invoice_paid", { p_invoice: f.invoiceToPay, p_secret: "guess" });
        expect(error).not.toBeNull();
        const inv = ok(await ctx.ownerA.from("invoices").select("status").eq("id", f.invoiceToPay).single()) as { status: string };
        expect(inv.status).toBe("sent");
      });

      it("a customer cannot update an invoice directly", async () => {
        const res = await ctx.alice.from("invoices").update({ status: "paid" }).eq("id", f.invoiceToPay).select();
        expect(res.data ?? []).toHaveLength(0);
      });

      it("even with the secret, another customer cannot pay someone else's invoice", async () => {
        const res = await f.bob.rpc("mark_invoice_paid", { p_invoice: f.invoiceToPay, p_secret: secret() });
        expect(res.data).toBe(false);
        const inv = ok(await ctx.ownerA.from("invoices").select("status").eq("id", f.invoiceToPay).single()) as { status: string };
        expect(inv.status).toBe("sent");
      });

      it("the owner of the invoice can finish a verified payment, once", async () => {
        const first = await ctx.alice.rpc("mark_invoice_paid", { p_invoice: f.invoiceToPay, p_secret: secret() });
        expect(first.error).toBeNull();
        expect(first.data).toBe(true);
        const again = await ctx.alice.rpc("mark_invoice_paid", { p_invoice: f.invoiceToPay, p_secret: secret() });
        expect(again.data).toBe(false);
        const inv = ok(await ctx.ownerA.from("invoices").select("status, paid_at").eq("id", f.invoiceToPay).single()) as { status: string; paid_at: string | null };
        expect(inv.status).toBe("paid");
        expect(inv.paid_at).not.toBeNull();
      });

      it("another company's owner cannot use it on this company's invoice", async () => {
        const res = await ctx.ownerB.rpc("mark_invoice_paid", { p_invoice: f.invoiceOther, p_secret: secret() });
        expect(res.data).toBe(false);
      });

      it("the secret table is not readable through the API", async () => {
        const { data, error } = await ctx.ownerA.from("app_secrets").select("*");
        expect(error ?? (data ?? []).length === 0).toBeTruthy();
        expect(data ?? []).toHaveLength(0);
      });
    });
  });

  describe("operations: stock, plans, messages, booking, payments, positions", () => {
    const f = {} as { part: string; job: string; invoice: string; slug: string };
    const one = async (client: SupabaseClient, table: string, row: Record<string, unknown>) =>
      (ok(await client.from(table).insert(row).select("id").single()) as { id: string }).id;
    const stock = async () =>
      (ok(await ctx.ownerA.from("parts").select("stock").eq("id", f.part).single()) as { stock: number }).stock;

    beforeAll(async () => {
      const { ids, ownerA: owner } = ctx;
      f.part = await one(owner, "parts", { company_id: ctx.companyA, name: "Filter", unit_price_cents: 1500, cost_cents: 600, stock: 10 });
      ok(await owner.from("customers").update({ email: "alice@example.com" }).eq("id", ids.customerAlice).select());
      f.job = await one(owner, "jobs", {
        company_id: ctx.companyA, customer_id: ids.customerAlice, location_id: ids.locationAlice,
        assigned_to: ctx.techId, title: "Operations job", status: "scheduled",
        scheduled_at: new Date(Date.now() + 86_400_000).toISOString(),
      });
      f.invoice = await one(owner, "invoices", {
        company_id: ctx.companyA, customer_id: ids.customerAlice, status: "sent", total_cents: 10000,
      });
      f.slug = `test-${Date.now().toString(36)}`;
    });

    it("a technician adds parts at the price book price and stock goes down", async () => {
      const added = await ctx.tech.rpc("add_job_part", { p_job: f.job, p_part: f.part, p_quantity: 2 });
      expect(added.error).toBeNull();
      expect(await stock()).toBe(8);
      const row = ok(await ctx.ownerA.from("job_parts").select("unit_price_cents, cost_cents").eq("id", added.data).single());
      expect(row).toEqual({ unit_price_cents: 1500, cost_cents: 600 });
      expect((await ctx.tech.rpc("remove_job_part", { p_item: added.data })).data).toBe(true);
      expect(await stock()).toBe(10);
    });

    it("parts cannot be added with a made-up price or by another company", async () => {
      const direct = await ctx.tech.from("job_parts").insert({
        company_id: ctx.companyA, job_id: f.job, part_id: f.part, quantity: 1, unit_price_cents: 1,
      });
      expect(direct.error).not.toBeNull();
      const outsider = await ctx.ownerB.rpc("add_job_part", { p_job: f.job, p_part: f.part, p_quantity: 1 });
      expect(outsider.error).not.toBeNull();
    });

    it("labor costs are private to the owner", async () => {
      ok(await ctx.ownerA.from("labor_rates").insert({ profile_id: ctx.techId, company_id: ctx.companyA, hourly_cost_cents: 3000 }).select());
      expect(ok(await ctx.tech.from("labor_rates").select("*"))).toHaveLength(0);
      expect(ok(await ctx.dispatcher.from("labor_rates").select("*"))).toHaveLength(0);
      expect(ok(await ctx.ownerB.from("labor_rates").select("*"))).toHaveLength(0);
    });

    it("a maintenance plan books each visit once", async () => {
      const today = new Date().toISOString().slice(0, 10);
      const plan = await one(ctx.ownerA, "maintenance_plans", {
        company_id: ctx.companyA, customer_id: ctx.ids.customerAlice, location_id: ctx.ids.locationAlice,
        name: "Weekly check", every_count: 1, every_unit: "week", next_date: today,
      });
      expect((await ctx.ownerA.rpc("generate_plan_jobs", { p_days: 14 })).data).toBe(3);
      expect((await ctx.ownerA.rpc("generate_plan_jobs", { p_days: 14 })).data).toBe(0);
      expect(ok(await ctx.ownerA.from("jobs").select("id").eq("plan_id", plan))).toHaveLength(3);
      expect((await ctx.tech.rpc("generate_plan_jobs", { p_days: 14 })).error).not.toBeNull();
      expect(ok(await ctx.ownerB.from("maintenance_plans").select("id"))).toHaveLength(0);
    });

    it("a plan cannot point at another customer's address", async () => {
      const res = await ctx.ownerA.from("maintenance_plans").insert({
        company_id: ctx.companyA, customer_id: ctx.ids.customerAlice, location_id: ctx.ids.locationBob,
        name: "Wrong address", next_date: "2027-01-01",
      });
      expect(res.error).not.toBeNull();
    });

    it("booking a visit queues a message that only that company's staff can see", async () => {
      const staff = ok(await ctx.dispatcher.from("notifications").select("kind, status").eq("kind", "job_scheduled")) as { status: string }[];
      expect(staff.length).toBeGreaterThan(0);
      expect(ok(await ctx.tech.from("notifications").select("id"))).toHaveLength(0);
      expect(ok(await ctx.alice.from("notifications").select("id"))).toHaveLength(0);
      expect(ok(await ctx.ownerB.from("notifications").select("id"))).toHaveLength(0);
    });

    it("nobody can write their own message or call the queue helper", async () => {
      const insert = await ctx.ownerA.from("notifications").insert({
        company_id: ctx.companyA, customer_id: ctx.ids.customerAlice, kind: "x", channel: "email",
        to_address: "a@example.com", subject: "s", body: "b", dedupe_key: "spam",
      });
      expect(insert.error).not.toBeNull();
      const rpc = await ctx.ownerA.rpc("queue_notification", {
        p_customer: ctx.ids.customerAlice, p_kind: "x", p_subject: "s", p_body: "b", p_key: "spam2",
      });
      expect(rpc.error).not.toBeNull();
      const edit = await ctx.ownerA.from("notifications").update({ to_address: "evil@example.com" }).neq("kind", "");
      expect(edit.error).not.toBeNull();
    });

    it("partial payments add up, and the last one marks the invoice paid", async () => {
      const pay = (amount: number) =>
        ctx.dispatcher.from("payments").insert({ company_id: ctx.companyA, invoice_id: f.invoice, amount_cents: amount, method: "cash" });
      expect((await pay(4000)).error).toBeNull();
      expect((await pay(9000)).error).not.toBeNull();
      expect((await pay(6000)).error).toBeNull();
      const inv = ok(await ctx.ownerA.from("invoices").select("status").eq("id", f.invoice).single()) as { status: string };
      expect(inv.status).toBe("paid");
    });

    it("customers see their payments but cannot record any", async () => {
      expect((ok(await ctx.alice.from("payments").select("id").eq("invoice_id", f.invoice)) as unknown[]).length).toBe(2);
      const fake = await ctx.alice.from("payments").insert({ company_id: ctx.companyA, invoice_id: f.invoice, amount_cents: 1, method: "cash" });
      expect(fake.error).not.toBeNull();
      const card = await ctx.alice.rpc("record_card_payment", { p_invoice: f.invoice, p_amount: 1, p_session: "cs_fake", p_secret: "guess" });
      expect(card.error).not.toBeNull();
    });

    it.skipIf(!process.env.INVOICE_PAID_SECRET)("a confirmed card session is recorded once", async () => {
      const invoice = await one(ctx.ownerA, "invoices", {
        company_id: ctx.companyA, customer_id: ctx.ids.customerAlice, status: "sent", total_cents: 8000, deposit_cents: 2000,
      });
      const args = { p_invoice: invoice, p_amount: 2000, p_session: `cs_${Date.now()}`, p_secret: process.env.INVOICE_PAID_SECRET };
      expect((await ctx.alice.rpc("record_card_payment", args)).data).toBe(true);
      expect((await ctx.alice.rpc("record_card_payment", args)).data).toBe(false);
      const inv = ok(await ctx.ownerA.from("invoices").select("status").eq("id", invoice).single()) as { status: string };
      expect(inv.status).toBe("sent");
    });

    it("a visitor can book online only when the company turned it on", async () => {
      const visitor = anonClient();
      const book = () => visitor.rpc("book_service", {
        p_slug: f.slug, p_name: "New Person", p_email: "new.person@example.com", p_phone: "",
        p_address: "1 Test Street, Austin", p_description: "No heat",
      });
      ok(await ctx.ownerA.from("companies").update({ slug: f.slug, booking_enabled: false }).eq("id", ctx.companyA).select());
      expect((await book()).error).not.toBeNull();
      ok(await ctx.ownerA.from("companies").update({ booking_enabled: true }).eq("id", ctx.companyA).select());
      for (let i = 0; i < 3; i++) expect((await book()).error).toBeNull();
      expect((await book()).error).not.toBeNull();
      // The visitor still cannot read anything.
      const read = await visitor.from("service_requests").select("id");
      expect(read.data ?? []).toHaveLength(0);
      const page = await visitor.rpc("booking_page", { p_slug: f.slug });
      expect(Object.keys(page.data as object).sort()).toEqual(["brand_color", "logo_url", "name", "phone", "services"]);
    });

    it("positions: technicians share their own, staff see them, others do not", async () => {
      const mine = await ctx.tech.from("tech_positions").upsert({ profile_id: ctx.techId, company_id: ctx.companyA, lat: 30, lng: -97 });
      expect(mine.error).toBeNull();
      const forged = await ctx.tech.from("tech_positions").insert({ profile_id: ctx.ownerAId, company_id: ctx.companyA, lat: 1, lng: 1 });
      expect(forged.error).not.toBeNull();
      expect(ok(await ctx.dispatcher.from("tech_positions").select("lat"))).toHaveLength(1);
      expect(ok(await ctx.ownerB.from("tech_positions").select("lat"))).toHaveLength(0);
      expect(ok(await ctx.alice.from("tech_positions").select("lat"))).toHaveLength(0);
    });
  });

  describe("field work: packages, equipment, report, forms, hours", () => {
    const f = {} as { job: string; quote: string; form: string; equipment: string };
    const one = async (client: SupabaseClient, table: string, row: Record<string, unknown>) =>
      (ok(await client.from(table).insert(row).select("id").single()) as { id: string }).id;
    const png = "data:image/png;base64,iVBORw0KGgo=";

    beforeAll(async () => {
      const { ids, ownerA: owner } = ctx;
      const service = await one(owner, "services", { company_id: ctx.companyA, name: "Forms service", default_price_cents: 1 });
      await one(owner, "form_templates", {
        company_id: ctx.companyA, service_id: service, name: "Readings",
        fields: [{ label: "Pressure", type: "number", required: true }, { label: "Note", type: "text", required: false }],
      });
      f.job = await one(owner, "jobs", {
        company_id: ctx.companyA, customer_id: ids.customerAlice, location_id: ids.locationAlice,
        service_id: service, assigned_to: ctx.techId, title: "Report job", status: "in_progress",
      });
      f.form = (ok(await owner.from("job_forms").select("id").eq("job_id", f.job).single()) as { id: string }).id;
      f.equipment = await one(owner, "equipment", { company_id: ctx.companyA, customer_id: ids.customerAlice, kind: "Furnace" });
      f.quote = await one(owner, "quotes", {
        company_id: ctx.companyA, customer_id: ids.customerAlice, location_id: ids.locationAlice, title: "Packages",
      });
      for (const [description, unit_price_cents, tier] of [["Shared", 100, null], ["Good unit", 1000, "good"], ["Best unit", 5000, "best"]] as const) {
        await one(owner, "quote_items", { company_id: ctx.companyA, quote_id: f.quote, description, unit_price_cents, tier });
      }
      ok(await owner.from("quotes").update({ status: "sent" }).eq("id", f.quote).select());
    });

    it("approving a packaged quote needs a package and totals only that one", async () => {
      const args = { p_quote: f.quote, p_action: "approve", p_signature: "Alice A" };
      expect((await ctx.alice.rpc("respond_to_quote", args)).error).not.toBeNull();
      expect((await ctx.alice.rpc("respond_to_quote", { ...args, p_tier: "better" })).error).not.toBeNull();
      expect((await ctx.alice.rpc("respond_to_quote", { ...args, p_tier: "best" })).error).toBeNull();
      const q = ok(await ctx.ownerA.from("quotes").select("total_cents, chosen_tier").eq("id", f.quote).single());
      expect(q).toEqual({ total_cents: 5100, chosen_tier: "best" });
    });

    it("equipment is visible to its customer and the company, not to others", async () => {
      expect(ok(await ctx.alice.from("equipment").select("id"))).toHaveLength(1);
      expect(ok(await ctx.tech.from("equipment").select("id"))).toHaveLength(1);
      expect(ok(await ctx.ownerB.from("equipment").select("id"))).toHaveLength(0);
      const write = await ctx.tech.from("equipment").insert({ company_id: ctx.companyA, customer_id: ctx.ids.customerAlice, kind: "Fake" });
      expect(write.error).not.toBeNull();
    });

    it("required fields decide whether a form is complete", async () => {
      expect((await ctx.tech.rpc("save_job_form", { p_form: f.form, p_answers: { "1": "note" } })).data).toBe(false);
      expect((await ctx.tech.rpc("save_job_form", { p_form: f.form, p_answers: { "0": "118" } })).data).toBe(true);
      expect((await ctx.ownerB.rpc("save_job_form", { p_form: f.form, p_answers: {} })).error).not.toBeNull();
      expect((await ctx.alice.rpc("save_job_form", { p_form: f.form, p_answers: {} })).error).not.toBeNull();
    });

    it("the customer sees the report only after the visit is finished", async () => {
      const upload = await ctx.tech.storage.from("job-photos").upload(
        `${ctx.companyA}/${f.job}/after.png`, new Blob([new Uint8Array([137, 80, 78, 71])], { type: "image/png" }), { contentType: "image/png" });
      expect(upload.error).toBeNull();
      await one(ctx.tech, "job_photos", { company_id: ctx.companyA, job_id: f.job, storage_path: `${ctx.companyA}/${f.job}/after.png`, uploaded_by: ctx.techId, kind: "after" });
      const signed = await ctx.tech.from("job_signatures").insert({ job_id: f.job, company_id: ctx.companyA, signer_name: "Alice A", image: png });
      expect(signed.error).toBeNull();

      const sign = () => ctx.alice.storage.from("job-photos").createSignedUrl(`${ctx.companyA}/${f.job}/after.png`, 60);
      expect(ok(await ctx.alice.from("job_photos").select("id").eq("job_id", f.job))).toHaveLength(0);
      expect((await sign()).error).not.toBeNull();

      ok(await ctx.ownerA.from("jobs").update({ status: "completed" }).eq("id", f.job).select());
      expect(ok(await ctx.alice.from("job_photos").select("id").eq("job_id", f.job))).toHaveLength(1);
      expect((await sign()).error).toBeNull();
      expect(ok(await ctx.alice.from("job_forms").select("id").eq("job_id", f.job))).toHaveLength(1);
      expect(ok(await ctx.ownerB.from("job_signatures").select("job_id"))).toHaveLength(0);
    });

    it("another company cannot sign this job", async () => {
      const res = await ctx.ownerB.from("job_signatures").insert({ job_id: f.job, company_id: ctx.companyB, signer_name: "Nope", image: png });
      expect(res.error).not.toBeNull();
    });

    it("only staff change working hours, and AI drafts are staff only", async () => {
      const row = { profile_id: ctx.techId, company_id: ctx.companyA, days: [1, 2] };
      expect((await ctx.tech.from("work_hours").insert(row)).error).not.toBeNull();
      expect((await ctx.dispatcher.from("work_hours").insert(row)).error).toBeNull();
      expect((await ctx.ownerB.from("work_hours").select("days")).data).toHaveLength(0);
      expect((await ctx.tech.rpc("claim_ai_draft")).error).not.toBeNull();
      expect((await ctx.alice.rpc("claim_ai_draft")).error).not.toBeNull();
      expect((await ctx.ownerA.rpc("claim_ai_draft")).data).toBe(true);
    });
  });
});
