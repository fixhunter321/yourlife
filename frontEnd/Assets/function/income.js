import { updateMonthlyIncome } from "./yourcostLogic.js";

const inputEl = document.getElementById("input");
const saveBtn = document.getElementById("save");
/*format tambah . setlah 3 angka*/
function formatIncome(value) {
    const angka = value.replace(/\D/g, "");

    return angka.replace(/\B(?=(\d{3})+(?!\d))/g, ".");
}
inputEl.addEventListener("input", () => {
    inputEl.value = formatIncome(inputEl.value);
});
async function check() {
    const nilai = inputEl.value.replace(/\./g, "").trim();
    const amount = Number(nilai);

    if (
        nilai === "" ||
        !Number.isFinite(amount) ||
        amount < 0
    ) {
        alert("Masukkan angka income yang valid!");
        return;
    }

    saveBtn.disabled = true;

    try {
        const now = new Date();

        const month = [
            now.getFullYear(),
            String(now.getMonth() + 1).padStart(2, "0"),
            "01"
        ].join("-");

        await window.yourCostCRUD.updateMonthlyIncome(
            month,
            amount
        );

        window.dispatchEvent(
            new CustomEvent("monthly-income-updated")
        );

        alert("Income berhasil disimpan!");

    } catch (error) {
        console.error("Save income error:", error);
        alert(error.message || "Gagal menyimpan income.");

    } finally {
        saveBtn.disabled = false;
    }
}

saveBtn.addEventListener("click", check);