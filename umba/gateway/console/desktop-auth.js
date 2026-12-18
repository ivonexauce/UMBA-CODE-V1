// UMBA CODE desktop browser handoff. All data rendered via textContent.
(function () {
  "use strict"

  const page = document.body.dataset.page
  const state = document.body.dataset.state || ""

  function setText(id, text) {
    const el = document.getElementById(id)
    if (el) el.textContent = text
  }

  async function readJson(response) {
    const text = await response.text()
    try {
      return text ? JSON.parse(text) : null
    } catch {
      return { message: text }
    }
  }

  function errorMessage(data, fallback) {
    if (!data) return fallback
    if (typeof data.message === "string" && data.message) return data.message
    if (typeof data.error === "string" && data.error) return data.error
    if (data.error && typeof data.error.message === "string") return data.error.message
    return fallback
  }

  async function approve() {
    const response = await fetch("/api/desktop-auth/approve", {
      method: "POST",
      headers: { "content-type": "application/json", accept: "application/json" },
      credentials: "same-origin",
      body: JSON.stringify({ state }),
    })
    const data = await readJson(response)
    if (!response.ok) {
      throw new Error(errorMessage(data, "Could not complete sign-in."))
    }
    if (!data || typeof data.redirect !== "string" || !data.redirect) {
      throw new Error("The gateway did not return a callback URL.")
    }
    return data.redirect
  }

  if (page === "authorize") {
    const form = document.getElementById("auth-form")
    const errorEl = document.getElementById("auth-error")
    const statusEl = document.getElementById("auth-status")
    const submit = document.getElementById("auth-submit")
    const continueBox = document.getElementById("auth-continue-box")
    const continueButton = document.getElementById("auth-continue")
    const continueText = document.getElementById("auth-continue-text")
    const heading = document.getElementById("auth-heading")
    const nameField = document.getElementById("auth-name-field")
    const tabs = Array.from(document.querySelectorAll("[data-auth-mode]"))
    let mode = "signin"
    let busy = false

    function setMode(next) {
      if (next !== "signin" && next !== "signup") return
      mode = next
      for (const tab of tabs) {
        tab.setAttribute("aria-selected", tab.dataset.authMode === mode ? "true" : "false")
      }
      if (nameField) nameField.hidden = mode !== "signup"
      const nameInput = document.getElementById("auth-name")
      if (nameInput) nameInput.required = mode === "signup"
      if (submit) submit.textContent = mode === "signup" ? "Create account & continue" : "Sign in & continue"
      if (heading) {
        const email = continueText && continueText.dataset.email
        if (!email) heading.textContent = mode === "signup" ? "Create your UMBA CODE account" : "Sign in to UMBA CODE"
      }
      if (errorEl) errorEl.textContent = ""
    }

    function setBusy(next) {
      busy = next
      for (const button of [submit, continueButton]) {
        if (button) button.disabled = next
      }
      for (const tab of tabs) tab.disabled = next
    }

    async function finish() {
      if (statusEl) statusEl.textContent = "Approved. Returning to UMBA CODE…"
      try {
        const redirect = await approve()
        window.location.assign(redirect)
      } catch (err) {
        setBusy(false)
        if (statusEl) statusEl.textContent = ""
        if (errorEl) errorEl.textContent = err instanceof Error ? err.message : "Could not complete sign-in."
      }
    }

    for (const tab of tabs) {
      tab.addEventListener("click", () => {
        if (!busy) setMode(tab.dataset.authMode)
      })
    }
    setMode("signin")

    if (continueButton) {
      continueButton.addEventListener("click", async () => {
        if (busy) return
        if (errorEl) errorEl.textContent = ""
        setBusy(true)
        await finish()
      })
    }

    if (form) {
      form.addEventListener("submit", async (event) => {
        event.preventDefault()
        if (busy) return
        if (errorEl) errorEl.textContent = ""
        if (statusEl) statusEl.textContent = ""
        const email = String(document.getElementById("auth-email").value || "").trim()
        const password = String(document.getElementById("auth-password").value || "")
        const name = String(document.getElementById("auth-name").value || "").trim()
        if (!email || !email.includes("@")) {
          errorEl.textContent = "Enter a valid email address."
          return
        }
        if (password.length < 8) {
          errorEl.textContent = "Password must be at least 8 characters."
          return
        }
        if (mode === "signup" && !name) {
          errorEl.textContent = "Enter your name to create an account."
          return
        }
        setBusy(true)
        try {
          const endpoint = mode === "signup" ? "/api/auth/sign-up/email" : "/api/auth/sign-in/email"
          const payload = mode === "signup" ? { name, email, password } : { email, password }
          const response = await fetch(endpoint, {
            method: "POST",
            headers: { "content-type": "application/json", accept: "application/json" },
            credentials: "same-origin",
            body: JSON.stringify(payload),
          })
          const data = await readJson(response)
          if (!response.ok) {
            throw new Error(errorMessage(data, mode === "signup" ? "Could not create the account." : "Sign-in failed."))
          }
          await finish()
        } catch (err) {
          setBusy(false)
          errorEl.textContent = err instanceof Error ? err.message : "Sign-in failed. Try again."
        }
      })
    }

    async function checkSession() {
      try {
        const response = await fetch("/api/auth/get-session", {
          headers: { accept: "application/json" },
          credentials: "same-origin",
        })
        if (!response.ok) return
        const data = await readJson(response)
        const user = data && data.user
        if (!user || !user.email) return
        if (continueBox) continueBox.hidden = false
        const label = `${user.name ? user.name + " · " : ""}${user.email}`
        if (continueText) {
          continueText.textContent = `You are signed in as ${label}. Continue back to the UMBA CODE desktop app.`
          continueText.dataset.email = user.email
        }
        if (heading) heading.textContent = "Continue to UMBA CODE"
        if (errorEl) errorEl.textContent = ""
      } catch {
        // Existing-session detection is an enhancement; the form still works.
      }
    }
    checkSession()
  } else if (page === "callback") {
    const params = new URLSearchParams(window.location.search)
    const hasCode = Boolean(params.get("code"))
    const returnedState = params.get("state") || ""
    const ok = hasCode && returnedState === state
    setText(
      "callback-title",
      ok ? "Account verified" : "Return to UMBA CODE",
    )
    setText(
      "callback-message",
      ok
        ? "Your BackAI account was verified. Return to the UMBA CODE desktop app to finish signing in. You can close this browser tab."
        : "This callback is missing or does not match a pending desktop sign-in. Start sign-in again from the UMBA CODE desktop app.",
    )
  }
})()
