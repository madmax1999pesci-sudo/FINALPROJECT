// Login: docs/ux-flows.md section 5, Supabase mocked at the network layer.
import { describe, it, before, after } from "node:test";
import assert from "node:assert/strict";
import { startHarness, newSession, withSession, needs, profileNames, newState, visible, EMAIL } from "./helpers.mjs";

const skip = needs("login.html");
let h;
before(async () => { h = await startHarness(); });
after(async () => { await h?.close(); });

const fillSignIn = async (page, email = EMAIL, pw = "correct-horse-1") => {
  await visible(page.getByLabel("Email")).first().fill(email);
  await visible(page.getByLabel("Password", { exact: true })).first().fill(pw);
};

for (const profile of profileNames) {
  describe(`login [${profile}]`, { skip }, () => {
    it("sign in panel has labelled fields and the intro", async () => {
      await withSession(h, { profile }, async ({ page, open }) => {
        await open("/login.html");
        await page.getByRole("heading", { level: 1, name: "Sign in" }).waitFor();
        await visible(page.getByLabel("Email")).first().waitFor();
        await visible(page.getByLabel("Password", { exact: true })).first().waitFor();
        await page.getByRole("button", { name: "Continue with Google" }).waitFor();
        await page.getByText("You only need an account to use Agents. Stocks, Market and About work without one.").waitFor();
      });
    });

    it("empty submit shows the email error", async () => {
      await withSession(h, { profile }, async ({ page, open }) => {
        await open("/login.html");
        await page.getByRole("button", { name: "Sign In", exact: true }).click();
        await page.getByText("Enter your email address.").waitFor();
      });
    });

    it("wrong password shows the shared no-enumeration message", async () => {
      const state = newState(); state.supabase.signin = "invalid";
      await withSession(h, { profile, state }, async ({ page, open }) => {
        await open("/login.html");
        await fillSignIn(page);
        await page.getByRole("button", { name: "Sign In", exact: true }).click();
        await page.getByText("That email and password don't match. Check them and try again, or reset your password.").waitFor();
        const err = page.locator("#form-error");
        if (await err.count()) assert.equal(await err.first().getAttribute("role"), "alert");
      });
    });

    it("sign in ok redirects only to an allow-listed next", async () => {
      for (const [next, expected] of [["agents.html", "/agents.html"], ["https://evil.example/", "/index.html"], ["//evil.example", "/index.html"]]) {
        const s = await newSession(h, { profile });
        s.expect404 = ["/agents.html", "/index.html"]; // target pages may not exist yet in this spec
        try {
          await s.open(`/login.html?next=${encodeURIComponent(next)}`);
          await fillSignIn(s.page);
          await s.page.getByRole("button", { name: "Sign In", exact: true }).click();
          await s.page.waitForURL((u) => u.pathname === expected, { timeout: 8000 });
          assert.equal(new URL(s.page.url()).host, new URL(s.server.url).host);
        } finally { await s.close(); }
      }
    });

    it("forgot password: same text, redirectTo is login.html on this origin", async () => {
      const state = newState();
      await withSession(h, { profile, state }, async ({ page, open, server }) => {
        await open("/login.html");
        await page.getByRole("button", { name: "Forgot password?" }).or(page.getByRole("link", { name: "Forgot password?" })).first().click();
        await page.getByRole("heading", { level: 1, name: "Reset password" }).waitFor();
        await visible(page.getByLabel("Email")).first().fill(EMAIL);
        await page.getByRole("button", { name: "Send Reset Link" }).click();
        await page.getByRole("heading", { level: 1, name: "Check your email" }).waitFor();
        await page.getByText(`If ${EMAIL} has an account, a link to set a new password is on its way. It can take a minute to arrive.`).waitFor();
        assert.equal(state.sbCalls.recover.length, 1);
        const q = new URLSearchParams(state.sbCalls.recover[0].query);
        assert.equal(q.get("redirect_to"), `${server.url}/login.html`);
      });
    });

    it("sign up: check-email panel, request carries no role or user data", async () => {
      const state = newState();
      await withSession(h, { profile, state }, async ({ page, open, server }) => {
        await open("/login.html");
        await page.getByRole("button", { name: "Create an account" }).or(page.getByRole("link", { name: "Create an account" })).first().click();
        await page.getByRole("heading", { level: 1, name: "Create account" }).waitFor();
        await fillSignIn(page, EMAIL, "correct-horse-1");
        await page.getByRole("button", { name: "Create Account" }).click();
        await page.getByRole("heading", { level: 1, name: "Check your email" }).waitFor();
        await page.getByText(`Open the link in the message sent to ${EMAIL} to confirm your account.`, { exact: false }).waitFor();
        assert.equal(state.sbCalls.signup.length, 1);
        const body = state.sbCalls.signup[0].body;
        assert.doesNotMatch(JSON.stringify(body), /role/i);
        const data = body.data;
        assert.ok(data === undefined || Object.keys(data).length === 0, "no options.data on sign up");
        assert.equal(new URLSearchParams(state.sbCalls.signup[0].query).get("redirect_to"), `${server.url}/login.html`);
      });
    });

    it("auth not set up disables sign-in", async () => {
      const state = newState({ config: { status: 500 } });
      await withSession(h, { profile, state }, async ({ page, open }) => {
        await open("/login.html");
        await page.getByText("Sign-in isn't set up yet. The owner needs to check the settings in Netlify.").waitFor();
        assert.ok(await page.getByRole("button", { name: "Sign In", exact: true }).isDisabled());
      });
    });
  });
}
