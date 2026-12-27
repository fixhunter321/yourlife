import { createClient } from
    "https://cdn.jsdelivr.net/npm/@supabase/supabase-js@2/+esm";

const SUPABASE_URL = "https://qdiaztsguryxuebuuvno.supabase.co";
const SUPABASE_KEY = "sb_publishable_W1T4gz7vqxHRC91zfdLyZQ_Ziiy47ZQ";

const supabase = createClient(
    SUPABASE_URL,
    SUPABASE_KEY
);

// Elemen HTML
const loginForm = document.getElementById("loginForm");
const emailInput = document.getElementById("email");
const passwordInput = document.getElementById("password");
const googleLoginBtn = document.getElementById("googleLoginBtn");
const message = document.getElementById("loginMessage");

const YOURCOST_PAGE = "/frontEnd/pages/yourrCost.html";

// Cek session yang sudah tersimpan
const { data, error } = await supabase.auth.getSession();

if (error) {
    console.error("Session error:", error.message);
}

if (data.session) {
    window.location.replace(YOURCOST_PAGE);
}
// Deteksi perubahan autentikasi
supabase.auth.onAuthStateChange((event, session) => {
    console.log("Auth event:", event);
    console.log("Session tersedia:", !!session);
});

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
            window.location.replace(YOURCOST_PAGE);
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
            redirectTo: "http://127.0.0.1:5500/frontEnd/index.html"
        }
    });

    if (error) {
        console.error("Google login error:", error);
        message.textContent = error.message;
        googleLoginBtn.disabled = false;
    }
});

console.log("TOKEN:", data.session?.access_token);
console.log("Session:", data.session);
console.log("Access Token:", data.session?.access_token);
console.log("Error:", error);