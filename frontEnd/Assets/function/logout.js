import { supabase } from "./config.js";
import { apiRequest } from "./API.js";
import { APP_ROUTES, appUrl } from "./routing.js";

const logoutBtn = document.getElementById("logoutBtn");
const deleteAccountBtn = document.getElementById("deleteAccountBtn");
const deleteConfirmText = document.getElementById("deleteConfirmText");

let deleteArmed = false;
let deleteInProgress = false;

// LOGOUT
logoutBtn.addEventListener("click", async () => {
    const { error } = await supabase.auth.signOut({ scope: "local" });

    if (error) {
        alert("Logout gagal: " + error.message);
        return;
    }

    window.location.href = appUrl(APP_ROUTES.login);
});

// DELETE ACCOUNT
deleteAccountBtn.addEventListener("click", async () => {
    if (deleteInProgress) return;

    // Klik pertama: minta konfirmasi
    if (!deleteArmed) {
        deleteArmed = true;
        deleteConfirmText.hidden = false;
        deleteAccountBtn.textContent = "Confirm Delete Account";
        return;
    }

    // Klik kedua: hapus akun
    deleteInProgress = true;
    deleteAccountBtn.disabled = true;
    deleteAccountBtn.textContent = "Deleting...";

    try {
        const { data, error } = await supabase.auth.getSession();

        if (error) throw error;

        const token = data.session?.access_token;

        if (!token) {
            throw new Error("Session tidak ditemukan. Silakan login ulang.");
        }

        await apiRequest("/auth/account", {
            method: "DELETE",
            token
        });

        await supabase.auth.signOut({ scope: "local" });

        alert("Akun berhasil dihapus.");
        window.location.href = appUrl(APP_ROUTES.login);

    } catch (error) {
        alert("Gagal menghapus akun: " + error.message);

        deleteArmed = false;
        deleteInProgress = false;
        deleteAccountBtn.disabled = false;
        deleteAccountBtn.textContent = "Delete Account";
        deleteConfirmText.hidden = true;
    }
});