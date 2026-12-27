import { supabase } from "./config.js";
import { apiRequest } from "./API.js";
import { APP_ROUTES, appUrl } from "./routing.js";

const DASHBOARD_PAGE = appUrl(APP_ROUTES.dashboard);
const GOOGLE_REDIRECT = appUrl(APP_ROUTES.login);

const EMAIL_PATTERN = /^[^@\s]+@[^@\s]+\.[^@\s]+$/;
const MIN_PASSWORD_LENGTH = 8;

const form = document.getElementById("registerForm");
const emailInput = document.getElementById("email");
const passwordInput = document.getElementById("password");
const confirmInput = document.getElementById("confirmPassword");
const submitBtn = document.getElementById("registerSubmitBtn");
const googleBtn = document.getElementById("googleSignupBtn");
const messageEl = document.getElementById("registerMessage");

let isSubmitting = false;

function setMessage(text, tone = "") {
  if (!messageEl) return;
  messageEl.textContent = text;
  messageEl.classList.remove("is-error", "is-success");
  if (tone) messageEl.classList.add(`is-${tone}`);
}

function setBusy(isBusy) {
  isSubmitting = isBusy;
  if (submitBtn) {
    submitBtn.disabled = isBusy;
    submitBtn.textContent = isBusy ? "Creating account…" : "Create account";
  }
  if (googleBtn) {
    googleBtn.disabled = isBusy;
  }
}

function validateForm(email, password, confirmPassword) {
  if (!email) return "Enter your email address.";
  if (!EMAIL_PATTERN.test(email)) return "Enter a valid email address.";
  if (!password) return "Enter a password.";
  if (password.length < MIN_PASSWORD_LENGTH) {
    return `Password must be at least ${MIN_PASSWORD_LENGTH} characters.`;
  }
  if (!/[A-Za-z]/.test(password) || !/\d/.test(password)) {
    return "Password must include letters and numbers.";
  }
  if (!confirmPassword) return "Repeat your password.";
  if (password !== confirmPassword) return "Passwords do not match.";
  return null;
}

async function redirectIfSignedIn() {
  const { data, error } = await supabase.auth.getSession();
  if (error) return;
  if (!isSubmitting && data?.session) {
    window.location.replace(DASHBOARD_PAGE);
  }
}

redirectIfSignedIn();

form?.addEventListener("submit", async (event) => {
  event.preventDefault();
  if (isSubmitting) return;

  const email = emailInput.value.trim().toLowerCase();
  const password = passwordInput.value;
  const confirmPassword = confirmInput.value;

  const validationError = validateForm(email, password, confirmPassword);
  if (validationError) {
    setMessage(validationError, "error");
    return;
  }

  setMessage("Creating your account…");
  setBusy(true);

  try {
    const result = await apiRequest("/auth/register", {
      method: "POST",
      body: { email, password, confirm_password: confirmPassword },
      requiresAuth: false
    });

    // Jika backend sudah mengembalikan sesi Supabase, set langsung ke client
    const session = result?.session || result?.data?.session || null;
    if (session?.access_token && session?.refresh_token) {
      const { error: setSessionError } = await supabase.auth.setSession({
        access_token: session.access_token,
        refresh_token: session.refresh_token
      });

      if (setSessionError) {
        console.error("Set session failed:", setSessionError);
      } else {
        setMessage("Account created. Redirecting...", "success");
        window.location.replace(DASHBOARD_PAGE);
        return;
      }
    }

    // Fallback: auto-login via Supabase Auth
    const { data, error } = await supabase.auth.signInWithPassword({
      email,
      password
    });

    if (error) {
      console.error("Auto login failed:", error.status, error.message);
      const needsConfirm = /email not confirmed/i.test(error.message || "");
      setMessage(
        needsConfirm
          ? "Account created. Please verify your email first, then sign in."
          : `Account created, but auto-login failed: ${error.message}`,
        "error"
      );
      return;
    }

    if (!data?.session) {
      setMessage(
        "Account created, but no active session was returned. Check your email if confirmation is enabled.",
        "error"
      );
      return;
    }

    setMessage("Account created. Redirecting...", "success");
    window.location.replace(DASHBOARD_PAGE);
  } catch (error) {
    console.error("Register failed:", error);
    setMessage(error?.message || "Something went wrong. Try again.", "error");
  } finally {
    setBusy(false);
  }
});

googleBtn?.addEventListener("click", async () => {
  if (isSubmitting) return;
  setBusy(true);
  setMessage("Connecting to Google…");

  const { error } = await supabase.auth.signInWithOAuth({
    provider: "google",
    options: { redirectTo: GOOGLE_REDIRECT }
  });

  if (error) {
    console.error("Google sign up error:", error);
    setMessage(error.message, "error");
    setBusy(false);
  }
});