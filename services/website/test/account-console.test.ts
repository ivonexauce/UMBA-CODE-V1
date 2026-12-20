import { describe, expect, test } from "bun:test"
import { FIXTURE_PASSWORD, FIXTURE_TENANT, FIXTURE_USER } from "./fixture-gateway"
import { bootApp, type BootedApp, type DomApp } from "./dom"
import { signInWithEmail } from "../src/lib/api"

const SECRET_FULL = "umba_sk_fixture_1_full_secret_1"

async function withApp<T>(options: Parameters<typeof bootApp>[0], run: (app: BootedApp, dom: DomApp) => Promise<T>): Promise<T> {
  const app = await bootApp(options)
  try {
    return await run(app, app.dom)
  } finally {
    await app.close()
  }
}

async function bootSignedIn(options: Parameters<typeof bootApp>[0] = {}): Promise<BootedApp> {
  const app = await bootApp(options)
  await signInWithEmail(FIXTURE_USER.email, FIXTURE_PASSWORD)
  return app
}

async function submitClosest(dom: DomApp, element: Element): Promise<void> {
  const form = element.closest("form")
  if (!form) throw new Error("Element is not inside a form")
  await dom.submit(form)
}

describe("Account page", () => {
  test("shows an explicit unavailable state when the gateway is not configured", async () => {
    await withApp({ gateway: false }, async (_app, dom) => {
      await dom.mount("/account")
      expect(localStorage.length).toBe(0)
      expect(sessionStorage.length).toBe(0)
      await dom.waitForText("Account backend unavailable")
      const body = document.body.textContent ?? ""
      expect(body).toContain("static-only deployment")
      expect(body).not.toContain("Sign in to UMBA Account")
      expect(document.querySelector("#account-email")).toBeNull()
      expect(dom.findButton("Retry")).toBeTruthy()
    })
  })

  test("validates credentials, signs in against the real auth proxy, shows session details and signs out", async () => {
    await withApp({}, async (app, dom) => {
      expect(app.gateway).not.toBeNull()
      await dom.mount("/account")
      await dom.waitForText("Sign in to UMBA Account")

      const form = document.querySelector("form")!
      await dom.submit(form)
      await dom.waitForText("Email is required.")

      await dom.setValue(document.querySelector("#account-email"), FIXTURE_USER.email)
      await dom.setValue(document.querySelector("#account-password"), "wrong-password")
      await dom.submit(form)
      await dom.waitForText("Invalid email or password.")

      await dom.setValue(document.querySelector("#account-password"), FIXTURE_PASSWORD)
      await dom.setValue(document.querySelector("#account-email"), `  ${FIXTURE_USER.email.toUpperCase()}  `)
      await dom.submit(form)
      await dom.waitForText("You are signed in.")

      const signedInBody = document.body.textContent ?? ""
      expect(signedInBody).toContain("Fixture Tester")
      expect(signedInBody).toContain(FIXTURE_USER.email)
      expect(signedInBody).toContain(FIXTURE_USER.id)
      expect(signedInBody).toContain("1 February 2027")
      expect(document.querySelector(".account-card")).not.toBeNull()
      expect(localStorage.length).toBe(0)
      expect(sessionStorage.length).toBe(0)
      expect(document.cookie).toBe("")

      const consoleButton = dom.findButton("Open Developer Console")
      await dom.click(consoleButton)
      expect(dom.navigateCalls).toContain("/console")

      await dom.click(dom.findButton("Sign out"))
      await dom.waitForText("You have been signed out.")
      expect(document.querySelector("#account-email")).not.toBeNull()
      expect(document.body.textContent).not.toContain("You are signed in.")
      expect(app.gateway!.requests.some((request) => request.method === "POST" && request.path === "/api/auth/sign-in/email")).toBe(true)
      expect(app.gateway!.requests.some((request) => request.method === "POST" && request.path === "/api/auth/sign-out")).toBe(true)
    })
  })

  test("creates an account through the sign-up tab and surfaces real backend validation errors", async () => {
    await withApp({}, async (app, dom) => {
      await dom.mount("/account")
      await dom.waitForText("Sign in to UMBA Account")
      await dom.click(dom.findButton("Create one"))
      await dom.waitForText("Create an UMBA Account")
      expect(document.querySelector("#account-name")).not.toBeNull()

      const form = document.querySelector("form")!
      await dom.submit(form)
      await dom.waitForText("Name is required to create an account.")

      await dom.setValue(document.querySelector("#account-name"), "New Tester")
      await dom.setValue(document.querySelector("#account-email"), "new-tester@example.test")
      await dom.setValue(document.querySelector("#account-password"), "short")
      await dom.submit(form)
      await dom.waitForText("Password must be at least 8 characters")

      await dom.setValue(document.querySelector("#account-password"), "a-long-enough-password")
      await dom.submit(form)
      await dom.waitForText("Your UMBA Account was created and signed in.")
      expect(document.body.textContent).toContain("New Tester")
      expect(document.body.textContent).toContain("new-tester@example.test")
      expect(localStorage.length).toBe(0)
      expect(sessionStorage.length).toBe(0)
      expect(app.gateway!.requests.some((request) => request.path === "/api/auth/sign-up/email")).toBe(true)
    })
  })
})

describe("Developer Console gate", () => {
  test("signed-out visitors are blocked without calling any /api/umba endpoint", async () => {
    await withApp({}, async (app, dom) => {
      await dom.mount("/console")
      await dom.waitForText("Sign in to open the Developer Console")
      const body = document.body.textContent ?? ""
      expect(body).toContain("get-session")
      expect(document.querySelector('a[href="/account"]')).not.toBeNull()
      expect(document.querySelector(".console-sidebar")).toBeNull()
      expect(app.gateway!.requests.filter((request) => request.path.startsWith("/api/umba/"))).toEqual([])
    })
  })

  test("shows an unavailable gate when no gateway is configured", async () => {
    await withApp({ gateway: false }, async (_app, dom) => {
      await dom.mount("/console/api-keys")
      await dom.waitForText("Console auth backend unavailable")
      expect(dom.findButton("Retry")).toBeTruthy()
      expect(document.querySelector('a[href="/account"]')).not.toBeNull()
    })
  })

  test("shows an explicit sign-in-required panel when /api/umba/me returns 401", async () => {
    const app = await bootSignedIn({ fixture: { meUnauthorized: true } })
    try {
      await app.dom.mount("/console")
      await app.dom.waitForText("Sign-in required")
      const body = document.body.textContent ?? ""
      expect(body).toContain("HTTP 401")
      expect(body).toContain("The gateway rejected the session for this profile request")
      expect(body).not.toContain("Gateway identity")
      expect(document.querySelector(".console-sidebar")).toBeNull()
      expect(app.gateway!.requests.some((request) => request.path === "/api/umba/me")).toBe(true)
    } finally {
      await app.close()
    }
  })
})

describe("Developer Console overview and sections", () => {
  test("overview loads real account, gateway identity and workspaces", async () => {
    const app = await bootSignedIn()
    try {
      await app.dom.mount("/console")
      await app.dom.waitForText("ws_fixture_1")
      const body = document.body.textContent ?? ""
      expect(body).toContain("Signed in")
      expect(body).toContain("Fixture Tester")
      expect(body).toContain(FIXTURE_USER.email)
      expect(body).toContain(FIXTURE_TENANT)
      expect(body).toContain(FIXTURE_USER.id)
      expect(body).toContain("Gateway identity")
      expect(body).toContain("Jump back in")
      expect(document.querySelectorAll(".console-nav a").length).toBe(9)
      expect(localStorage.length).toBe(0)
      expect(sessionStorage.length).toBe(0)
      const paths = app.gateway!.requests.map((request) => request.path)
      expect(paths).toContain("/api/umba/me")
      expect(paths).toContain("/api/umba/workspaces")
    } finally {
      await app.close()
    }
  })

  test("states explicitly that organizations and usage history are unavailable", async () => {
    const app = await bootSignedIn()
    try {
      await app.dom.mount("/console/organizations")
      await app.dom.waitForText("Organizations are not available in this build")
      expect(document.body.textContent).toContain(FIXTURE_TENANT)

      await app.dom.mount("/console/usage")
      await app.dom.waitForText("Usage history is not available in this gateway build")
      const usage = document.body.textContent ?? ""
      expect(usage).toContain("Unavailable — no endpoint")
      expect(usage).toContain("Third-party provider usage")
      expect(usage).toContain("Outside this console")
      expect(usage).toContain("Unavailable")
      expect(usage).toContain("External")
      expect(app.gateway!.requests.some((request) => request.path.includes("usage"))).toBe(false)
    } finally {
      await app.close()
    }
  })

  test("console documentation and account settings render only real gateway content", async () => {
    const app = await bootSignedIn()
    try {
      await app.dom.mount("/console/documentation")
      await app.dom.waitForText("Documentation for this console")
      const docs = document.body.textContent ?? ""
      expect(docs).toContain("/api/umba/keys")
      expect(docs).toContain("/api/umba/workspaces")
      expect(docs).toContain("/api/v1/llm/*")

      await app.dom.mount("/console/settings")
      await app.dom.waitForText("Account Settings")
      await app.dom.waitForText("Entitlements (read-only)")
      const settings = document.body.textContent ?? ""
      expect(settings).toContain("Fixture Tester")
      expect(settings).toContain(FIXTURE_TENANT)
      expect(settings).toContain("fixture-free")
    } finally {
      await app.close()
    }
  })
})

describe("Console API keys", () => {
  test("creates a key, shows the one-time secret once, copies it, dismisses it and revokes with confirmation", async () => {
    const app = await bootSignedIn()
    try {
      const dom = app.dom
      await dom.mount("/console/api-keys")
      await dom.waitForText("No tenant API keys yet")

      const nameInput = document.querySelector("#api-key-name")!
      await submitClosest(dom, nameInput)
      await dom.waitForText("API key name must be between 1 and 80 characters.")

      await dom.setValue(nameInput, "laptop-cli")
      await submitClosest(dom, nameInput)
      await dom.waitForText("Copy your API key now")
      await dom.waitForText("umba_sk_fixture_1…")

      expect(document.querySelector("#one-time-secret-title")).not.toBeNull()
      expect(document.querySelector(".secret-value")?.textContent).toBe(SECRET_FULL)
      expect(document.body.textContent).toContain("laptop-cli")
      expect(document.body.textContent).toContain("umba_sk_fixture_1…")
      expect(document.body.textContent).toContain("llm:read, llm:write")
      expect(localStorage.length).toBe(0)
      expect(sessionStorage.length).toBe(0)

      await dom.click(dom.findButton("Copy key"))
      await dom.waitFor(() => dom.copiedText.length === 1, "clipboard write")
      expect(dom.copiedText[0]).toBe(SECRET_FULL)
      expect(dom.findButton("Copied")).toBeTruthy()
      expect(document.querySelector(".secret-value")?.textContent).toBe(SECRET_FULL)

      await dom.click(dom.findButton("Dismiss"))
      await dom.waitForGone(SECRET_FULL)
      expect(document.querySelector(".secret-value")).toBeNull()
      expect(document.body.textContent).toContain("API key “laptop-cli” created.")
      expect(localStorage.length).toBe(0)
      expect(sessionStorage.length).toBe(0)
      expect(JSON.stringify(app.gateway!.state.keys)).not.toContain(SECRET_FULL)

      await dom.click(document.querySelector('button[aria-label="Revoke laptop-cli"]')!)
      await dom.waitForText("Confirm revoke")
      await dom.click(dom.findButton("Cancel"))
      await dom.waitForGone("Confirm revoke")
      expect(document.body.textContent).toContain("Active")

      await dom.click(document.querySelector('button[aria-label="Revoke laptop-cli"]')!)
      await dom.click(dom.findButton("Confirm revoke"))
      await dom.waitForText("API key “laptop-cli” revoked.")
      await dom.waitForText("Revoked")
      expect(app.gateway!.state.keys[0]!.revoked_at).not.toBeNull()
      expect(app.gateway!.requests.some((request) => request.method === "DELETE" && request.path.startsWith("/api/umba/keys/"))).toBe(true)
    } finally {
      await app.close()
    }
  })

  test("warns explicitly when the gateway response omits a one-time secret", async () => {
    const app = await bootSignedIn({ fixture: { omitKeySecret: true } })
    try {
      const dom = app.dom
      await dom.mount("/console/api-keys")
      await dom.waitForText("No tenant API keys yet")
      await dom.setValue(document.querySelector("#api-key-name"), "no-secret")
      await submitClosest(dom, document.querySelector("#api-key-name")!)
      await dom.waitForText("did not include a one-time secret field")
      await dom.waitForText("umba_sk_fixture_1…")
      expect(document.querySelector(".secret-panel")).toBeNull()
      expect(document.body.textContent).toContain("umba_sk_fixture_1…")
    } finally {
      await app.close()
    }
  })
})
