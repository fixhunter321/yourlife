import { supabase } from "./config.js";

const MAX_AMOUNT = 1_000_000_000_000;

const $ = (s) => document.querySelector(s);
const form = $("#transactionForm");
const itemsBox = $("#txItems");
const dateInput = $("#txDate");
const titleInput = $("#txTitle");
const saveButton = $("#txSave");
const rupiah = new Intl.NumberFormat("id-ID", { style: "currency", currency: "IDR", maximumFractionDigits: 0 });

let categories = [];
let saving = false;
let attempt = null; // { signature, ids }: ID yang sama dipakai saat coba lagi
let cardNumber = 0;
const template = itemsBox.firstElementChild.cloneNode(true);
itemsBox.replaceChildren();

const cards = () => [...itemsBox.children];
const field = (card, name) => card.querySelector(`[name="${name}"]`);
const digits = (value) => Number(value.replace(/\D/g, ""));
const message = (text) => { $("#txMessage").textContent = text; };

function today() {
    const d = new Date();
    const pad = (n) => String(n).padStart(2, "0");
    return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
}

function uuid() {
    if (crypto.randomUUID) return crypto.randomUUID();
    // Cadangan untuk HTTP non-localhost
    return "10000000-1000-4000-8000-100000000000".replace(/[018]/g, (c) =>
        (+c ^ (crypto.getRandomValues(new Uint8Array(1))[0] & (15 >> (+c / 4)))).toString(16));
}

function check(input, error, errorElement) {
    const show = error && input.dataset.touched;
    input.setAttribute("aria-invalid", show ? "true" : "false");
    errorElement.textContent = show ? error : "";
    return !error;
}

function refresh() {
    const dateOk = check(dateInput, dateInput.value ? "" : "Pilih tanggal yang benar.", errorFor(dateInput));
    const titleOk = check(titleInput, titleInput.value.trim() ? "" : "Isi nama transaksi.", errorFor(titleInput));
    let valid = dateOk && titleOk;
    let total = 0;

    cards().forEach((card, index) => {
        card.querySelector(".item-number").textContent = `Barang ${index + 1}`;
        card.querySelector("[data-remove-item]").disabled = cards().length === 1;

        const name = field(card, "item_name");
        const amount = field(card, "item_amount");
        const category = field(card, "category_id");
        const value = digits(amount.value);
        total += value;

        const results = [
            check(name, name.value.trim() ? "" : "Isi nama barang.", errorFor(name)),
            check(amount, value <= 0 ? "Isi harga lebih dari 0." : value > MAX_AMOUNT ? "Harga terlalu besar." : "", errorFor(amount)),
            check(category, category.value ? "" : "Pilih kategori.", errorFor(category)),
        ];
        if (results.includes(false)) valid = false;
    });

    $("#txTotal").textContent = rupiah.format(total);
    $("#txItemCount").textContent = `${cards().length} barang`;
    $("#txAddItem").disabled = cards().length >= 100;
    saveButton.disabled = saving;

    let hint = $("#txHint");
    if (!hint) {
        hint = document.createElement("p");
        hint.id = "txHint";
        hint.className = "form-note";
        saveButton.after(hint);
    }
    hint.textContent = !categories.length ? "Belum bisa simpan: kategori belum termuat."
        : !valid ? "Masih ada isian yang belum lengkap." : "";
}

function errorFor(input) {
    let element = input.parentElement.querySelector(".error");
    if (!element) {
        element = document.createElement("p");
        element.className = "error";
        input.parentElement.append(element);
    }
    return element;
}

function fillCategories(select) {
    const previous = select.value;
    select.replaceChildren(new Option("Pilih kategori", ""), ...categories.map((c) => new Option(c.name, c.id)));
    select.value = categories.some((c) => c.id === previous) ? previous : "";
}

function addItem() {
    const card = template.cloneNode(true);
    cardNumber += 1;
    card.querySelectorAll("input, select").forEach((input) => {
        input.id = `${input.name}_${cardNumber}`;
        input.parentElement.querySelector("label").htmlFor = input.id;
    });
    fillCategories(field(card, "category_id"));

    field(card, "item_amount").addEventListener("input", (event) => {
        const value = digits(event.target.value.replace(/,\d{0,2}$/, ""));
        event.target.value = value ? value.toLocaleString("id-ID") : "";
    });
    card.querySelector("[data-remove-item]").addEventListener("click", () => {
        card.remove();
        refresh();
        $("#txAddItem").focus();
    });

    itemsBox.append(card);
    refresh();
    return card;
}

async function loadCategories() {
    const box = $("#txCategoryError");
    box.hidden = true;
    try {
        await currentUser();
        const init = await supabase.rpc("initialize_my_categories");
        if (init.error) throw init.error;
        const { data, error } = await supabase.from("categories")
            .select("id, name, category_key, is_default")
            .order("sort_order").order("name");
        if (error) throw error;
        categories = data || [];
        if (!categories.length) throw new Error("Belum ada kategori.");
        cards().forEach((card) => fillCategories(field(card, "category_id")));
        $("#catLifestyle").value = findCategory("catLifestyle")?.name || "";
        $("#catCustom").value = findCategory("catCustom")?.name || "";
    } catch (error) {
        console.error(error);
        box.querySelector("span").textContent = `Kategori gagal dimuat. ${friendly(error)}`;
        box.hidden = false;
    }
    refresh();
}

async function currentUser() {
    const { data, error } = await supabase.auth.getUser();
    if (error || !data.user) throw new Error("Sesi login tidak ditemukan.");
    return data.user;
}

// Satu insert untuk semua item: tersimpan semua atau tidak sama sekali.
async function insertRows(payload) {
    const user = await currentUser();
    const rows = payload.items.map((item) => ({
        id: item.id,
        user_id: user.id,
        category_id: item.category_id,
        amount: item.amount,
        description: `${payload.title} - ${item.name}`,
        transaction_date: payload.transaction_date,
        input_method: "manual",
    }));
    const { error } = await supabase.from("transactions").insert(rows);
    if (!error) return;
    if (error.code === "23505") {
        // Kiriman ulang: cek apakah semua baris memang sudah tersimpan.
        const found = await supabase.from("transactions").select("id").in("id", payload.items.map((i) => i.id));
        if (found.data?.length === rows.length) return;
    }
    throw error;
}

function friendly(error) {
    if (error.name === "TypeError" || /fetch|network/i.test(error.message)) return "Koneksi bermasalah. Coba lagi.";
    if (/sesi|token|login|jwt/i.test(error.message)) return "Sesi habis. Silakan login ulang.";
    return "Coba lagi sebentar.";
}

async function save(event) {
    event.preventDefault();
    if (saving) return;

    form.querySelectorAll("input, select").forEach((el) => { el.dataset.touched = "1"; });
    refresh();
    if (!categories.length) {
        message("⚠ Belum bisa simpan: kategori belum termuat.");
        return;
    }
    const invalid = form.querySelector('[aria-invalid="true"]');
    if (invalid) {
        message(`⚠ Belum bisa simpan: ${invalid.parentElement.querySelector(".error").textContent}`);
        invalid.focus();
        return;
    }

    const payload = {
        title: titleInput.value.trim(),
        transaction_date: dateInput.value,
        source: "manual",
        items: cards().map((card) => ({
            name: field(card, "item_name").value.trim(),
            amount: digits(field(card, "item_amount").value),
            category_id: field(card, "category_id").value,
        })),
    };

    const signature = JSON.stringify(payload);
    if (attempt?.signature !== signature) attempt = { signature, ids: payload.items.map(uuid) };
    payload.items.forEach((item, i) => { item.id = attempt.ids[i]; });

    saving = true;
    saveButton.disabled = true;
    saveButton.textContent = "Menyimpan…";
    $("#txFields").disabled = true;
    message("");

    try {
        await insertRows(payload);
        attempt = null;
        form.reset();
        dateInput.value = today();
        delete dateInput.dataset.touched;
        delete titleInput.dataset.touched;
        itemsBox.replaceChildren();
        addItem();
        message("✓ Transaksi tersimpan");
    } catch (error) {
        console.error("Gagal menyimpan transaksi:", error);
        message(`⚠ Transaksi belum tersimpan. ${friendly(error)}${error.code ? ` (kode ${error.code})` : ""}`);
    } finally {
        saving = false;
        saveButton.textContent = "Simpan Transaksi";
        $("#txFields").disabled = false;
        refresh();
    }
}

function findCategory(inputId) {
    return categories.find((c) => inputId === "catLifestyle" ? c.category_key === "lifestyle" : !c.is_default);
}

async function saveCategory(event) {
    const button = event.currentTarget;
    const inputId = button.dataset.saveCategory;
    const name = $(`#${inputId}`).value.trim();
    const note = $("#catMessage");
    const current = findCategory(inputId);

    if (!name) { note.textContent = "⚠ Isi nama kategori."; return; }
    if (!categories.length || (inputId === "catLifestyle" && !current)) {
        note.textContent = "⚠ Kategori belum termuat."; return;
    }

    button.disabled = true;
    try {
        let query;
        if (current) {
            query = supabase.from("categories").update({ name }).eq("id", current.id);
        } else {
            const { data, error } = await supabase.auth.getUser();
            if (error) throw error;
            query = supabase.from("categories")
                .insert({ user_id: data.user.id, name, is_default: false, sort_order: 5 });
        }
        const { error } = await query;
        if (error) throw error;
        await loadCategories();
        note.textContent = "✓ Kategori tersimpan";
    } catch (error) {
        console.error("Gagal menyimpan kategori:", error);
        note.textContent = "⚠ Kategori gagal disimpan.";
    } finally {
        button.disabled = false;
    }
}

document.querySelectorAll("[data-save-category]").forEach((b) => b.addEventListener("click", saveCategory));
form.addEventListener("input", () => { message(""); refresh(); });
form.addEventListener("change", refresh);
form.addEventListener("focusout", (event) => {
    if (event.target.matches("input, select")) {
        event.target.dataset.touched = "1";
        refresh();
    }
});
form.addEventListener("submit", save);
$("#txAddItem").addEventListener("click", () => field(addItem(), "item_name").focus());
$("#txRetry").addEventListener("click", loadCategories);

dateInput.value = today();
addItem();
loadCategories();