import test from "node:test";
import assert from "node:assert/strict";
import {
  executeRegistration,
  mapAuthErrorMessage,
  parseAuthCallbackParams,
  syncPendingOrganization,
  validateRegistrationInput,
} from "./authHelpers.ts";

const sampleOrgPayload = {
  name: "Test Kitchen",
  capabilities: [{ capability: "donor" }],
};

test("validateRegistrationInput rejects malformed emails and accepts valid emails", () => {
  assert.ok(
    validateRegistrationInput({
      email: "bad-email",
      password: "Password123",
      fullName: "Test User",
      organizationName: "Test Org",
    })
  );
  assert.ok(
    validateRegistrationInput({
      email: "user@domain",
      password: "Password123",
      fullName: "Test User",
      organizationName: "Test Org",
    })
  );
  assert.equal(
    validateRegistrationInput({
      email: "abc@gmail.com",
      password: "Password123",
      fullName: "Test User",
      organizationName: "Test Org",
    }),
    null
  );
});

test("mapAuthErrorMessage handles Supabase codes and preserves specific 404 details", () => {
  assert.match(
    mapAuthErrorMessage({ code: "email_address_invalid", message: "email_address_invalid" }),
    /email_address_invalid/i
  );
  assert.match(
    mapAuthErrorMessage({ code: "over_email_send_rate_limit", status: 429 }),
    /over_email_send_rate_limit/i
  );
  assert.equal(
    mapAuthErrorMessage({ response: { status: 404, data: { detail: "donation_not_found" } } }),
    "donation_not_found"
  );
  assert.match(
    mapAuthErrorMessage({ response: { status: 404, data: { detail: "Not Found" } } }),
    /404/i
  );
});

test("executeRegistration with session === null makes no org API calls and returns confirmation_required", async () => {
  let listCalled = 0;
  let createCalled = 0;
  let fetchMeCalled = 0;
  let savedPending = null;

  const result = await executeRegistration("user@example.com", "Password123", sampleOrgPayload, {
    signUp: async () => ({ session: null, error: null }),
    listOrganizations: async () => {
      listCalled += 1;
      return [];
    },
    createOrganization: async () => {
      createCalled += 1;
      return { id: "org-1" };
    },
    fetchMe: async () => {
      fetchMeCalled += 1;
      return { id: "u-1" };
    },
    savePendingOrg: (p) => {
      savedPending = p;
    },
    clearPendingOrg: () => {},
    setActiveOrgId: () => {},
  });

  assert.equal(result.status, "confirmation_required");
  assert.equal(result.user, null);
  assert.equal(listCalled, 0);
  assert.equal(createCalled, 0);
  assert.equal(fetchMeCalled, 0);
  assert.deepEqual(savedPending, sampleOrgPayload);
});

test("executeRegistration creates org when none exist and skips creation on retry when org exists", async () => {
  const orgs = [];
  let createCalled = 0;
  let activeId = null;

  const deps = {
    signUp: async () => ({ session: { access_token: "tok" }, error: null }),
    listOrganizations: async () => [...orgs],
    createOrganization: async () => {
      createCalled += 1;
      const org = { id: "org-1" };
      orgs.push(org);
      return org;
    },
    fetchMe: async () => ({ id: "u-1", role: "donor" }),
    savePendingOrg: () => {},
    clearPendingOrg: () => {},
    setActiveOrgId: (id) => {
      activeId = id;
    },
  };

  const r1 = await executeRegistration("user@example.com", "Password123", sampleOrgPayload, deps);
  assert.equal(r1.status, "signed_in");
  assert.equal(createCalled, 1);
  assert.equal(activeId, "org-1");

  // Retry: org already exists -> must not create another
  const r2 = await executeRegistration("user@example.com", "Password123", sampleOrgPayload, deps);
  assert.equal(r2.status, "signed_in");
  assert.equal(createCalled, 1);
});

test("executeRegistration throws immediately on rate-limit error without auto-retry or org creation", async () => {
  let signUpCalls = 0;
  let createCalled = 0;
  let savedPending = null;

  await assert.rejects(
    executeRegistration("user@example.com", "Password123", sampleOrgPayload, {
      signUp: async () => {
        signUpCalls += 1;
        return { session: null, error: { code: "over_email_send_rate_limit", status: 429 } };
      },
      listOrganizations: async () => [],
      createOrganization: async () => {
        createCalled += 1;
        return { id: "org-1" };
      },
      fetchMe: async () => ({ id: "u-1" }),
      savePendingOrg: (p) => {
        savedPending = p;
      },
      clearPendingOrg: () => {},
      setActiveOrgId: () => {},
    }),
    (err) => err.code === "over_email_send_rate_limit"
  );

  assert.equal(signUpCalls, 1);
  assert.equal(createCalled, 0);
  assert.equal(savedPending, null);
});

test("syncPendingOrganization creates org once on first login after email confirmation and clears pending state", async () => {
  let pending = sampleOrgPayload;
  let createCalls = 0;
  let activeId = null;

  await syncPendingOrganization({
    getPendingOrg: () => pending,
    clearPendingOrg: () => {
      pending = null;
    },
    listOrganizations: async () => [],
    createOrganization: async () => {
      createCalls += 1;
      return { id: "org-confirmed-1" };
    },
    setActiveOrgId: (id) => {
      activeId = id;
    },
  });

  assert.equal(createCalls, 1);
  assert.equal(activeId, "org-confirmed-1");
  assert.equal(pending, null);

  // Second call when pending is cleared is a no-op
  await syncPendingOrganization({
    getPendingOrg: () => pending,
    clearPendingOrg: () => {},
    listOrganizations: async () => [],
    createOrganization: async () => {
      createCalls += 1;
      return { id: "org-2" };
    },
    setActiveOrgId: () => {},
  });
  assert.equal(createCalls, 1);
});

test("parseAuthCallbackParams extracts confirmation errors and recovery/signup types", () => {
  const errRes = parseAuthCallbackParams(
    "",
    "#error=access_denied&error_code=otp_expired&error_description=Email+link+is+invalid+or+has+expired"
  );
  assert.match(errRes.error || "", /expired/i);

  const recRes = parseAuthCallbackParams("", "#access_token=tok&type=recovery");
  assert.equal(recRes.error, null);
  assert.equal(recRes.type, "recovery");

  const signupRes = parseAuthCallbackParams("?type=signup", "");
  assert.equal(signupRes.error, null);
  assert.equal(signupRes.type, "signup");
});
