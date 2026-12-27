const LOCAL_HOSTNAMES = new Set(["localhost", "127.0.0.1", "::1"]);
const hostname = globalThis.location?.hostname;

export const API_BASE_URL = LOCAL_HOSTNAMES.has(hostname)
    ? "http://127.0.0.1:8000"
    : "https://yourlife-backend.vercel.app";

export function apiUrl(endpoint) {
    return new URL(endpoint.replace(/^\/+/, ""), `${API_BASE_URL}/`).toString();
}
