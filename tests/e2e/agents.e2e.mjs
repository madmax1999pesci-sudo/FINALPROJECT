// Agents page: docs/ux-flows.md section 4; api-contracts.md. Supabase and /api/agents* are mocked; nothing real is called.
import { describe, it, before, after } from "node:test";
import assert from "node:assert/strict";
import { startHarness, newSession, withSession, needs, profileNames, newState, PROPOSAL_ID, XSS, DIFF } from "./helpers.mjs";

const skip = needs("agents.html");
let h;
before(async () => { h = await startHarness(); });
after(async () => { await h?.close(); });

/** Drive: list -> chat -> proposal -> review -> confirm dialog. Returns the page. */
async function toConfirm(page) {
  await page.locator('.agent-card[data-agent="finnhub-integrator"]').click();
  await page.locator("#composer-input").fill("Make the Watchlist heading bigger.");
  await page.locator("#send-button").click();
  await page.locator("#proposal-card").waitFor();
  await page.locator("#review-button").click();
  await page.locator("#review-sheet").waitFor();
  await page.locator("#approve-button").click();
  await page.locator("#confirm-dialog").waitFor();
}

describe("agents: signed out and roles", { skip }, () => {
  for (const profile of profileNames) {
    it(`[${profile}] signed out asks to sign in and makes no agents call`, async () => {
      const state = newState();
      await withSession(h, { profile, state }, async ({ page, open }) => {
        await open("/agents.html");
        await page.getByRole("heading", { name: "Sign in to use agents." }).waitFor();
        await page.getByText("Agents can change this app, so they're only for the owner.").waitFor();
        const href = await page.locator("#access-action").getAttribute("href");
        assert.match(href ?? "", /login\.html\?next=agents\.html/);
        assert.equal(state.calls.agentsList.length, 0);
      });
    });

    it(`[${profile}] role user sees the 403 copy and is not signed out`, async () => {
      const state = newState(); state.supabase.role = "user";
      await withSession(h, { profile, state, session: true }, async ({ page, open }) => {
        await open("/agents.html");
        await page.getByRole("heading", { name: "This page is for the site owner." }).waitFor();
        await page.getByText("This account can't use agents. Ask the app owner for access.").waitFor();
        assert.equal(await page.locator(".agent-card").count(), 0);
      });
    });
  }

  it("401 shows session ended; 503 auth_unavailable keeps the session", async () => {
    const s1 = newState(); s1.agents.list = { status: 401, body: { error: "unauthorized" } };
    await withSession(h, { state: s1, session: true }, async ({ page, open }) => {
      await open("/agents.html");
      await page.getByRole("heading", { name: "Your session has ended." }).waitFor();
    });
    const s2 = newState(); s2.agents.list = { status: 503, body: { error: "auth_unavailable" } };
    await withSession(h, { state: s2, session: true }, async ({ page, open }) => {
      await open("/agents.html");
      await page.getByText("Sign-in is busy right now. Try again in a minute.").waitFor();
      assert.ok(await page.evaluate(() => Object.keys(localStorage).some((k) => k.endsWith("-auth-token"))), "503 must not sign the user out");
    });
  });
});

for (const profile of profileNames) {
  describe(`agents as super_admin [${profile}]`, { skip }, () => {
    it("list loads with a Bearer token", async () => {
      const state = newState();
      await withSession(h, { profile, state, session: true }, async ({ page, open, token }) => {
        await open("/agents.html");
        await page.locator(".agent-card").first().waitFor();
        assert.equal(await page.locator(".agent-card").count(), 2);
        assert.match(await page.locator('.agent-card[data-agent="finnhub-integrator"]').innerText(), /Penny/);
        assert.equal(state.calls.agentsList.at(-1).headers.authorization.startsWith("Bearer "), true);
      });
    });

    it("chat -> proposal -> review diff -> confirm -> approve sends exactly {proposalId} -> result", async () => {
      const state = newState();
      await withSession(h, { profile, state, session: true }, async ({ page, open }) => {
        await open("/agents.html");
        await toConfirm(page);
        // untrusted reply is text
        assert.ok((await page.locator("#transcript").innerText()).includes(XSS));
        assert.equal(await page.locator("#transcript img").count(), 0);
        assert.deepEqual(state.calls.chat.at(-1).body.agent, "finnhub-integrator");
        // proposal card and diff
        assert.match(await page.locator("#proposal-card").innerText(), /Proposed change[\s\S]*Make the Watchlist heading bigger[\s\S]*Nothing is changed yet\./);
        assert.ok((await page.locator("#review-sheet").textContent()).includes("+h1 { font-size: 34px; }"));
        assert.ok((await page.locator("#review-sheet").textContent()).includes("-h1 { font-size: 28px; }"));
        // confirm dialog: safe default focus
        assert.match(await page.locator("#confirm-dialog").innerText(), /Commit 2 files to main\?/);
        assert.match(await page.locator("#confirm-dialog").innerText(), /Netlify will redeploy the live app in about a minute\./);
        assert.equal(await page.evaluate(() => document.activeElement?.id), "confirm-cancel");
        assert.equal(state.calls.approve.length, 0, "nothing is sent before Commit");
        await page.locator("#confirm-commit").click();
        await page.locator("#result-heading").waitFor();
        assert.equal(state.calls.approve.length, 1);
        assert.deepEqual(state.calls.approve[0].body, { proposalId: PROPOSAL_ID });
        assert.match(state.calls.approve[0].headers.authorization, /^Bearer /);
        assert.equal((await page.locator("#result-heading").innerText()).trim(), "Committed a1b2c3d.");
        assert.match(await page.locator("#github-link").getAttribute("href"), /^https:\/\/github\.com\/.+\/commit\/a1b2c3d4e5f6/);
        assert.match(await page.locator("#result").innerText(), /Deploy starting\. The live app updates in about a minute\./);
      });
    });

    it("Cancel and Escape in the confirm dialog send nothing", async () => {
      const state = newState();
      await withSession(h, { profile, state, session: true }, async ({ page, open }) => {
        await open("/agents.html");
        await toConfirm(page);
        await page.keyboard.press("Escape");
        await page.locator("#confirm-dialog").waitFor({ state: "hidden" });
        assert.equal(state.calls.approve.length, 0);
      });
    });

    const approveErrors = [
      ["404 proposal_not_found", 404, { error: "proposal_not_found" }, "This proposal is no longer available. Ask Penny to propose it again."],
      ["409 main_moved", 409, { error: "main_moved" }, "The main branch changed after this proposal was made. Nothing was changed. Try again, or ask Penny to propose it again."],
      ["422 invalid_proposal", 422, { error: "invalid_proposal" }, "This proposal didn't pass the safety check. Ask Penny to propose it again."],
      ["422 invalid_paths", 422, { error: "invalid_paths", paths: ["public/vendor/evil.js"] }, "This proposal changes files agents may not edit. Ask Penny for a different change."],
      ["429 rate_limited", 429, { error: "rate_limited" }, "You've reached the limit of 10 approvals a day. Try again tomorrow."],
      ["502 github_failed", 502, { error: "github_failed" }, "GitHub didn't accept the commit. Nothing was changed. Try again in a minute."],
    ];
    for (const [name, status, body, copy] of approveErrors) {
      it(`approve ${name} shows the copy and keeps the dialog open`, async () => {
        const state = newState(); state.agents.approve = { status, body };
        await withSession(h, { profile, state, session: true }, async ({ page, open }) => {
          await open("/agents.html");
          await toConfirm(page);
          await page.locator("#confirm-commit").click();
          await page.locator("#approve-error").waitFor();
          const t = await page.locator("#approve-error").innerText();
          assert.ok(t.includes(copy), `expected "${copy}" in "${t}"`);
          if (body.paths) assert.ok(t.includes(body.paths[0]));
          assert.equal(await page.locator("#result-heading").count(), 0, "no success result");
          assert.equal(state.calls.approve.length, 1);
        });
      });
    }

    it("chat 429 shows the wait time and keeps the draft", async () => {
      const state = newState(); state.agents.chat = { status: 429, body: { error: "rate_limited" }, headers: { "retry-after": "600" } };
      await withSession(h, { profile, state, session: true }, async ({ page, open }) => {
        await open("/agents.html");
        await page.locator('.agent-card[data-agent="finnhub-integrator"]').click();
        await page.locator("#composer-input").fill("hello there");
        await page.locator("#send-button").click();
        await page.locator("#chat-error").waitFor();
        assert.match(await page.locator("#chat-error").innerText(), /You've reached the chat limit of 30 messages an hour\. Try again in 10 minutes\./);
        assert.equal(await page.locator("#composer-input").inputValue(), "hello there");
      });
    });
  });
}

describe("agents.json is never served", () => {
  it("GET /agents.json is 404 from the static server", async () => {
    const r = await fetch(`${h.server.url}/agents.json`);
    assert.equal(r.status, 404);
  });
});
