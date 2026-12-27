import { supabase } from "./config.js";
import { APP_ROUTES, appUrl } from "./routing.js";

// Elemen HTML
const loginForm = document.getElementById("loginForm");
const emailInput = document.getElementById("email");
const passwordInput = document.getElementById("password");
const googleLoginBtn = document.getElementById("googleLoginBtn");
const message = document.getElementById("loginMessage");

// Cek session yang sudah tersimpan
const { data, error } = await supabase.auth.getSession();

if (error) {
    console.error("Session error:", error.message);
}

if (data.session) {
    window.location.replace(appUrl(APP_ROUTES.dashboard));
}

// LOGIN EMAIL DAN PASSWORD
loginForm.addEventListener("submit", async (event) => {
    event.preventDefault();

    const email = emailInput.value.trim();
    const password = passwordInput.value;

    const loginButton = loginForm.querySelector(
        'button[type="submit"]'
    );

    message.textContent = "Sedang memproses login...";
    loginButton.disabled = true;

    try {
        const { data, error } = await supabase.auth.signInWithPassword({
            email: email,
            password: password
        });

        if (error) {
            throw error;
        }

        if (data.session) {
            message.textContent = "Login berhasil!";
            window.location.replace(appUrl(APP_ROUTES.dashboard));
        }

    } catch (error) {
        console.error("Login error:", error);
        message.textContent = error.message;

    } finally {
        loginButton.disabled = false;
    }
});

// LOGIN GOOGLE
googleLoginBtn.addEventListener("click", async () => {
    message.textContent = "Menghubungkan ke Google...";
    googleLoginBtn.disabled = true;

    const { error } = await supabase.auth.signInWithOAuth({
        provider: "google",
        options: {
            redirectTo: appUrl(APP_ROUTES.login)
        }
    });

    if (error) {
        console.error("Google login error:", error);
        message.textContent = error.message;
        googleLoginBtn.disabled = false;
    }
});
