// sisa.js (bisa di-import dari yourcostLogic.js / yourcostUI.js)
import { getMonthlySummary } from "./yourcostLogic.js";

function parseNumber(value) {
    if (typeof value === "number") return Number.isFinite(value) ? value : 0;
    const cleaned = String(value ?? "").replace(/[^\d-]/g, "");
    const num = Number(cleaned);
    return Number.isFinite(num) ? num : 0;
}

export function hitungSisa(totalIncome, totalExpense) {
    return parseNumber(totalIncome) - parseNumber(totalExpense);
}

export function setSisaElement(sisa, elementId = "sisa") {
    const el = document.getElementById(elementId);
    if (!el) return 0;

    const value = parseNumber(sisa);
    el.textContent = value.toLocaleString("id-ID");
    el.classList.toggle("is-negative", value < 0);
    return value;
}

export async function updateSisaFromSummary(year, month) {
    const now = new Date();
    const summary = await getMonthlySummary(
        year ?? now.getFullYear(),
        month ?? now.getMonth() + 1
    );

    const sisa =
        summary?.remainingMoney ??
        hitungSisa(summary?.totalIncome, summary?.totalExpense);

    return setSisaElement(sisa);
}

// Otomatis sinkron saat event ringkasan bulanan ter-dispatch di yourcostLogic.js
window.addEventListener("yourcost-summary-updated", event => {
    const summary = event.detail;
    if (!summary) return;

    const sisa =
        summary.remainingMoney ??
        hitungSisa(summary.totalIncome, summary.totalExpense);

    setSisaElement(sisa);
});