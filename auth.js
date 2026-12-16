// Login, registration, Google sign-in and password reset (with an emailed code),
// all using Supabase Auth.
// This file loads AFTER script.js, and reuses the `db` Supabase client created there.

const authVal = id => document.getElementById(id).value.trim();
const pageUrl = name => new URL(name, window.location.href).href;

function authMessage(text, ok, boxId = "message") {
  const box = document.getElementById(boxId);
  box.textContent = text;
  box.className = "message " + (ok ? "ok" : "error");
}

function setBusy(form, busy) {
  form.querySelectorAll("button").forEach(button => { button.disabled = busy; });
}

// If the visitor is already logged in, send them to the home page.
async function redirectIfLoggedIn() {
  if (!db) return;
  const { data } = await db.auth.getSession();
  if (data.session) window.location.href = "index.html";
}
redirectIfLoggedIn();

// ---- Registration ----
const signupForm = document.getElementById("signupForm");
signupForm?.addEventListener("submit", async event => {
  event.preventDefault();
  const email = authVal("email");
  const password = document.getElementById("password").value;
  const repeat = document.getElementById("repeat").value;

  if (!/^\S+@\S+\.\S+$/.test(email)) return authMessage("Enter a valid email address.", false);
  if (password.length < 8) return authMessage("Password must be at least 8 characters.", false);
  if (password !== repeat) return authMessage("Passwords do not match.", false);
  if (!db) return authMessage("Could not connect right now. Please try again later.", false);

  setBusy(signupForm, true);
  authMessage("Creating your account...", true);

  const { data, error } = await db.auth.signUp({
    email,
    password,
    options: { emailRedirectTo: pageUrl("Login.html") }
  });
  setBusy(signupForm, false);

  if (error) {
    console.error("Sign up error:", error);
    return authMessage(error.message || "Sorry, we could not create your account.", false);
  }
  // Supabase hides whether an email exists; an empty identities list means it does.
  if (data.user && data.user.identities && data.user.identities.length === 0) {
    return authMessage("An account with this email already exists. Please sign in.", false);
  }
  if (data.session) {
    // Email confirmation is off: they are already logged in.
    window.location.href = "index.html";
  } else {
    authMessage("Account created! Check your email and click the confirmation link, then sign in.", true);
    signupForm.reset();
  }
});

// ---- Login ----
const signinForm = document.getElementById("signinForm");
signinForm?.addEventListener("submit", async event => {
  event.preventDefault();
  const email = authVal("email");
  const password = document.getElementById("password").value;

  if (!email || !password) return authMessage("Enter your email and password.", false);
  if (!db) return authMessage("Could not connect right now. Please try again later.", false);

  setBusy(signinForm, true);
  authMessage("Signing in...", true);

  const { error } = await db.auth.signInWithPassword({ email, password });
  setBusy(signinForm, false);

  if (error) {
    console.error("Sign in error:", error);
    if (/not confirmed/i.test(error.message)) {
      return authMessage("Please confirm your email first. Check your inbox for the link.", false);
    }
    return authMessage("Incorrect email or password.", false);
  }
  window.location.href = "index.html";
});

// ---- Sign in / sign up with Google ----
// The Google button is on both the Login and Registration pages.
document.getElementById("google")?.addEventListener("click", async () => {
  if (!db) return authMessage("Could not connect right now. Please try again later.", false);
  const { error } = await db.auth.signInWithOAuth({
    provider: "google",
    options: { redirectTo: pageUrl("index.html") }
  });
  if (error) {
    console.error("Google sign in error:", error);
    authMessage("Google sign-in is not available right now. Please use your email.", false);
  }
  // On success the browser is sent to Google, then back to the home page.
});

// ---- Forgot password: emailed code, then a new password ----
const resetForm = document.getElementById("resetForm");
const resetMsg = (text, ok) => authMessage(text, ok, "resetMessage");

document.getElementById("forgot")?.addEventListener("click", () => {
  signinForm.hidden = true;
  resetForm.hidden = false;
  document.getElementById("resetEmail").value = authVal("email");
  document.getElementById("resetEmail").focus();
});

document.getElementById("backToLogin")?.addEventListener("click", () => {
  resetForm.hidden = true;
  signinForm.hidden = false;
});

// Step 1: send the code
document.getElementById("sendCode")?.addEventListener("click", async () => {
  const email = authVal("resetEmail");
  if (!/^\S+@\S+\.\S+$/.test(email)) return resetMsg("Enter the email address of your account.", false);
  if (!db) return resetMsg("Could not connect right now. Please try again later.", false);

  setBusy(resetForm, true);
  resetMsg("Sending...", true);
  const { error } = await db.auth.resetPasswordForEmail(email);
  setBusy(resetForm, false);

  if (error) {
    console.error("Reset email error:", error);
    if (/seconds|rate limit/i.test(error.message)) {
      return resetMsg("Please wait a minute before asking for another code.", false);
    }
    return resetMsg("We could not send a code right now. Please try again later.", false);
  }
  // Same message whether or not the email has an account, so nobody can probe for accounts.
  document.getElementById("resetStep2").hidden = false;
  document.getElementById("resetCode").focus();
  resetMsg("If an account exists for that email, we have sent a code. Enter it below. It expires in 1 hour.", true);
});

// Step 2: check the code and set the new password
resetForm?.addEventListener("submit", async event => {
  event.preventDefault();
  const email = authVal("resetEmail");
  const code = authVal("resetCode").replace(/\s+/g, "");
  const password = document.getElementById("newPassword").value;
  const repeat = document.getElementById("newPassword2").value;

  if (!/^\d{6,10}$/.test(code)) return resetMsg("Enter the numeric code from your email.", false);
  if (password.length < 8) return resetMsg("Password must be at least 8 characters.", false);
  if (password !== repeat) return resetMsg("Passwords do not match.", false);

  setBusy(resetForm, true);
  resetMsg("Checking your code...", true);

  const { error: codeError } = await db.auth.verifyOtp({ email, token: code, type: "recovery" });
  if (codeError) {
    console.error("Code error:", codeError);
    setBusy(resetForm, false);
    return resetMsg("That code is wrong or has expired. Check it, or ask for a new one.", false);
  }

  // The code worked, so the visitor is now signed in. Set the new password.
  const { error: passError } = await db.auth.updateUser({ password });
  setBusy(resetForm, false);
  if (passError) {
    console.error("Password error:", passError);
    return resetMsg(passError.message || "Could not set the new password. Please try again.", false);
  }
  resetMsg("Password changed! Taking you to the home page...", true);
  setTimeout(() => { window.location.href = "index.html"; }, 1200);
});
