import { supabase } from "./config.js";

const API_BASE_URL = "https://yourlife-backend.vercel.app/";

export async function getAccessToken() {
    const { data, error } = await supabase.auth.getSession();

    if (error) {
        throw new Error(error.message);
    }

    const token = data.session?.access_token;

    if (!token) {
        throw new Error("Sesi login tidak ditemukan. Silakan login ulang.");
    }

    return token;
}

function extractErrorMessage(result, fallback) {
    if (typeof result?.detail === "string") return result.detail;
    if (typeof result?.detail?.message === "string") return result.detail.message;
    if (typeof result?.message === "string") return result.message;
    return fallback;
}

export async function apiRequest(endpoint, options = {}) {
    const {
        token: customToken,
        requiresAuth = true,
        headers: customHeaders = {},
        body: requestBody,
        ...fetchOptions
    } = options;

    const headers = { ...customHeaders };

    if (requiresAuth) {
        const token = customToken || await getAccessToken();
        headers.Authorization = `Bearer ${token}`;
    }

    const isFormData = requestBody instanceof FormData;
    let finalBody = requestBody;

    if (requestBody !== undefined && requestBody !== null && !isFormData) {
        if (!headers["Content-Type"]) {
            headers["Content-Type"] = "application/json";
        }

        finalBody = typeof requestBody === "string"
            ? requestBody
            : JSON.stringify(requestBody);
    }

    const response = await fetch(`${API_BASE_URL}${endpoint}`, {
        ...fetchOptions,
        headers,
        body: finalBody,
    });

    const result = await response.json().catch(() => ({}));

    if (!response.ok) {
        throw new Error(
            extractErrorMessage(result, "Terjadi kesalahan pada server.")
        );
    }

    return result;
}

export async function apiUpload(endpoint, file) {
    if (!file) {
        throw new Error("File belum dipilih.");
    }

    const token = await getAccessToken();

    const formData = new FormData();
    formData.append("file", file);

    const response = await fetch(`${API_BASE_URL}${endpoint}`, {
        method: "POST",
        headers: {
            Authorization: `Bearer ${token}`,
        },
        body: formData,
    });

    const result = await response.json().catch(() => ({}));

    if (!response.ok) {
        throw new Error(
            extractErrorMessage(result, "Gagal mengunggah file.")
        );
    }

    return result;
}
