import { supabase } from "./config.js";
import { APP_ROUTES, appUrl } from "./routing.js";

const DATE_REGEX = /^\d{4}-\d{2}-\d{2}$/;
const MONTH_START_REGEX = /^\d{4}-\d{2}-01$/;

function isValidDateString(value) {
    if (typeof value !== "string" || !DATE_REGEX.test(value)) {
        return false;
    }
    const [y, m, d] = value.split("-").map(Number);
    const dt = new Date(Date.UTC(y, m - 1, d));
    return (
        dt.getUTCFullYear() === y &&
        dt.getUTCMonth() === m - 1 &&
        dt.getUTCDate() === d
    );
}

// LOGOUT
export async function logout() {
    const { error } = await supabase.auth.signOut({
        scope: "local"
    });

    if (error) {
        console.error("Logout gagal:", error.message);
        return;
    }

    window.location.replace(appUrl(APP_ROUTES.login));
}

document.getElementById("logoutBtn")
    ?.addEventListener("click", logout);

// USER
export async function getCurrentUserId() {
    const { data, error } = await supabase.auth.getUser();

    if (error) throw error;
    if (!data?.user) throw new Error("User belum login.");

    return data.user.id;
}

// INITIALIZE
export async function initializeYourCostData() {
    try {
        const {
            data: { session },
            error
        } = await supabase.auth.getSession();

        if (error) throw error;

        if (!session) {
            window.location.replace(appUrl(APP_ROUTES.login));
            return false;
        }

        const { error: categoryError } =
            await supabase.rpc("initialize_my_categories");

        if (categoryError) throw categoryError;

        const { error: incomeError } =
            await supabase.rpc("ensure_monthly_income");

        if (incomeError) throw incomeError;

        console.log("YourCost initialized successfully!");
        return true;
    } catch (error) {
        console.error("Initialization failed:", error.message);
        return false;
    }
}

// CREATE TRANSACTION
export async function addTransaction({
    category_id,
    amount,
    description = "",
    transaction_date,
    input_method = "manual"
}) {
    const user_id = await getCurrentUserId();
    const numericAmount = Number(amount);

    if (!category_id || !Number.isFinite(numericAmount) || numericAmount <= 0) {
        throw new Error("Kategori atau nominal tidak valid.");
    }

    if (!isValidDateString(transaction_date)) {
        throw new Error("Tanggal transaksi tidak valid.");
    }

    if (!["manual", "receipt"].includes(input_method)) {
        throw new Error("Metode input tidak valid.");
    }

    const cleanDescription =
        description == null ? null : String(description).trim() || null;

    const { data, error } = await supabase
        .from("transactions")
        .insert({
            user_id,
            category_id,
            amount: numericAmount,
            description: cleanDescription,
            transaction_date,
            input_method
        })
        .select()
        .single();

    if (error) throw error;

    return data;
}

// READ TRANSACTIONS
export async function getTransactions({
    page = 1,
    limit = 20,
    category_id,
    start_date,
    end_date
} = {}) {
    const user_id = await getCurrentUserId();

    if (
        !Number.isInteger(page) ||
        page < 1 ||
        !Number.isInteger(limit) ||
        limit < 1 ||
        limit > 100
    ) {
        throw new Error("Pagination tidak valid.");
    }

    if (start_date && !isValidDateString(start_date)) {
        throw new Error("Tanggal awal tidak valid.");
    }

    if (end_date && !isValidDateString(end_date)) {
        throw new Error("Tanggal akhir tidak valid.");
    }

    let query = supabase
        .from("transactions")
        .select("*")
        .eq("user_id", user_id)
        .order("transaction_date", { ascending: false })
        .order("created_at", { ascending: false })
        .range((page - 1) * limit, page * limit - 1);

    if (category_id) query = query.eq("category_id", category_id);
    if (start_date) query = query.gte("transaction_date", start_date);
    if (end_date) query = query.lte("transaction_date", end_date);

    const { data, error } = await query;

    if (error) throw error;

    return data;
}

// UPDATE TRANSACTION
export async function updateTransaction(id, changes) {
    if (!id) {
        throw new Error("ID transaksi tidak valid.");
    }

    if (!changes || typeof changes !== "object") {
        throw new Error("Data perubahan tidak valid.");
    }

    const user_id = await getCurrentUserId();

    const allowed = [
        "category_id",
        "amount",
        "description",
        "transaction_date"
    ];

    const updates = {};

    for (const key of allowed) {
        if (Object.hasOwn(changes, key)) {
            updates[key] = changes[key];
        }
    }

    if (!Object.keys(updates).length) {
        throw new Error("Tidak ada perubahan.");
    }

    if ("category_id" in updates && !updates.category_id) {
        throw new Error("Kategori tidak valid.");
    }

    if ("amount" in updates) {
        const numericAmount = Number(updates.amount);
        if (!Number.isFinite(numericAmount) || numericAmount <= 0) {
            throw new Error("Nominal tidak valid.");
        }
        updates.amount = numericAmount;
    }

    if ("description" in updates) {
        updates.description =
            updates.description == null
                ? null
                : String(updates.description).trim() || null;
    }

    if ("transaction_date" in updates && !isValidDateString(updates.transaction_date)) {
        throw new Error("Tanggal transaksi tidak valid.");
    }

    const { data, error } = await supabase
        .from("transactions")
        .update(updates)
        .eq("id", id)
        .eq("user_id", user_id)
        .select()
        .single();

    if (error) throw error;

    return data;
}

// DELETE TRANSACTION
export async function deleteTransaction(id) {
    if (!id) {
        throw new Error("ID transaksi tidak valid.");
    }

    const user_id = await getCurrentUserId();

    const { error } = await supabase
        .from("transactions")
        .delete()
        .eq("id", id)
        .eq("user_id", user_id);

    if (error) throw error;

    return true;
}

// CATEGORIES
export const MAX_CUSTOM_CATEGORIES = 10;
export const CATEGORY_NAME_MAX_LENGTH = 30;

export function normalizeCategoryName(name) {
    return String(name ?? "").replace(/\s+/g, " ").trim();
}

const nameKey = name =>
    normalizeCategoryName(name).toLocaleLowerCase("id-ID");

export async function getCategories() {
    const user_id = await getCurrentUserId();

    const { data, error } = await supabase
        .from("categories")
        .select("id, name, is_default, category_key, sort_order")
        .eq("user_id", user_id)
        .order("sort_order", { ascending: true });

    if (error) throw error;

    return data;
}

export async function addCategory(name) {
    const user_id = await getCurrentUserId();
    const cleanName = normalizeCategoryName(name);

    if (!cleanName) {
        throw new Error("Nama kategori tidak boleh kosong.");
    }

    if (cleanName.length > CATEGORY_NAME_MAX_LENGTH) {
        throw new Error(
            `Nama kategori maksimal ${CATEGORY_NAME_MAX_LENGTH} karakter.`
        );
    }

    const existing = await getCategories();

    if (existing.some(item => nameKey(item.name) === nameKey(cleanName))) {
        throw new Error("Nama kategori sudah dipakai. Gunakan nama lain.");
    }

    const customCount = existing.filter(item => !item.is_default).length;

    if (customCount >= MAX_CUSTOM_CATEGORIES) {
        throw new Error(`Batas kategori tercapai: hanya ${MAX_CUSTOM_CATEGORIES} kategori tambahan.`);
    }

    const { data, error } = await supabase
        .from("categories")
        .insert({
            user_id,
            name: cleanName,
            is_default: false,
            category_key: null
        })
        .select("id, name, is_default, category_key, sort_order")
        .single();

    if (error) {
        if (error.code === "23505") {
            throw new Error("Nama kategori sudah dipakai. Gunakan nama lain.");
        }
        throw error;
    }

    return data;
}

export async function updateCategory(id, name) {
    if (!id) {
        throw new Error("ID kategori tidak valid.");
    }

    const user_id = await getCurrentUserId();
    const cleanName = normalizeCategoryName(name);

    if (!cleanName) {
        throw new Error("Nama kategori tidak boleh kosong.");
    }

    if (cleanName.length > CATEGORY_NAME_MAX_LENGTH) {
        throw new Error(
            `Maksimal ${CATEGORY_NAME_MAX_LENGTH} karakter.`
        );
    }

    const existing = await getCategories();
    const target = existing.find(item => item.id === id);

    if (!target) {
        throw new Error("Kategori tidak ditemukan.");
    }

    const normalizedOldName = normalizeCategoryName(target.name).toLocaleLowerCase("id-ID");
    const isAllowedDefault =
        target.category_key === "lifestyle" ||
        target.category_key === "care_and_maintenance" ||
        [
            "lifestyle",
            "gaya hidup",
            "care and maintenance",
            "perawatan",
            "perawatan & pemeliharaan"
        ].includes(normalizedOldName);

    if (target.is_default && !isAllowedDefault) {
        throw new Error("Kategori default ini tidak boleh diubah.");
    }

    if (
        existing.some(
            item =>
                item.id !== id &&
                nameKey(item.name) === nameKey(cleanName)
        )
    ) {
        throw new Error("Nama kategori sudah digunakan.");
    }

    const { data, error } = await supabase
        .from("categories")
        .update({ name: cleanName })
        .eq("id", id)
        .eq("user_id", user_id)
        .select()
        .single();

    if (error) {
        console.error("updateCategory error:", {
            code: error.code,
            message: error.message,
            details: error.details,
            hint: error.hint
        });
        if (error.code === "23505") {
            throw new Error("Nama kategori sudah digunakan.");
        }
        throw error;
    }

    return data;
}

// MONTHLY SUMMARY
export async function getMonthlySummary(year, month) {
    const user_id = await getCurrentUserId();

    if (
        !Number.isInteger(year) ||
        !Number.isInteger(month) ||
        month < 1 ||
        month > 12
    ) {
        throw new Error("Periode tidak valid.");
    }

    const startDate = `${year}-${String(month).padStart(2, "0")}-01`;
    const nextMonth = new Date(year, month, 1);
    const endDate = [
        nextMonth.getFullYear(),
        String(nextMonth.getMonth() + 1).padStart(2, "0"),
        "01"
    ].join("-");

    const { data: income, error: incomeError } = await supabase
        .from("monthly_income")
        .select("amount")
        .eq("user_id", user_id)
        .eq("month", startDate)
        .maybeSingle();

    if (incomeError) throw incomeError;

    const { data: transactions, error: transactionError } = await supabase
        .from("transactions")
        .select("amount, category_id, categories(name)")
        .eq("user_id", user_id)
        .gte("transaction_date", startDate)
        .lt("transaction_date", endDate);

    if (transactionError) throw transactionError;

    const rows = transactions ?? [];
    const totalExpense = rows.reduce(
        (total, item) => total + Number(item.amount || 0),
        0
    );

    const categoryTotals = {};

    for (const item of rows) {
        const name = item.categories?.name || "Tidak diketahui";
        categoryTotals[name] =
            (categoryTotals[name] || 0) + Number(item.amount || 0);
    }

    const totalIncome = Number(income?.amount || 0);

    return {
        year,
        month,
        totalIncome,
        totalExpense,
        remainingMoney: totalIncome - totalExpense,
        transactionCount: rows.length,
        categoryTotals
    };
}

// WEEKLY SUMMARY
export async function getWeeklySummary(startDate, endDate) {
    if (!isValidDateString(startDate) || !isValidDateString(endDate)) {
        throw new Error("Rentang tanggal tidak valid.");
    }

    if (startDate > endDate) {
        throw new Error("Tanggal awal tidak boleh melebihi tanggal akhir.");
    }

    const user_id = await getCurrentUserId();

    const { data, error } = await supabase
        .from("transactions")
        .select("amount, category_id, categories(name)")
        .eq("user_id", user_id)
        .gte("transaction_date", startDate)
        .lte("transaction_date", endDate);

    if (error) throw error;

    const rows = data ?? [];
    const categoryTotals = {};

    for (const item of rows) {
        const name = item.categories?.name || "Tidak diketahui";
        categoryTotals[name] =
            (categoryTotals[name] || 0) + Number(item.amount || 0);
    }

    return {
        totalExpense: rows.reduce(
            (total, item) => total + Number(item.amount || 0),
            0
        ),
        transactionCount: rows.length,
        categoryTotals
    };
}

// YEARLY SUMMARY
export async function getYearlySummary(year) {
    if (!Number.isInteger(year)) {
        throw new Error("Tahun tidak valid.");
    }

    const user_id = await getCurrentUserId();
    const startDate = `${year}-01-01`;
    const endDate = `${year + 1}-01-01`;

    const { data, error } = await supabase
        .from("transactions")
        .select("amount, transaction_date")
        .eq("user_id", user_id)
        .gte("transaction_date", startDate)
        .lt("transaction_date", endDate);

    if (error) throw error;

    const rows = data ?? [];
    const totalExpense = rows.reduce(
        (total, item) => total + Number(item.amount || 0),
        0
    );

    return {
        year,
        totalExpense,
        transactionCount: rows.length
    };
}

// UPDATE MONTHLY INCOME
export async function updateMonthlyIncome(month, amount) {
    if (!MONTH_START_REGEX.test(month) || !isValidDateString(month)) {
        throw new Error("Format bulan tidak valid.");
    }

    const value = Number(amount);

    if (!Number.isFinite(value) || value < 0) {
        throw new Error("Nominal pendapatan tidak valid.");
    }

    const user_id = await getCurrentUserId();

    const { data, error } = await supabase
        .from("monthly_income")
        .upsert(
            {
                user_id,
                month,
                amount: value
            },
            {
                onConflict: "user_id,month"
            }
        )
        .select()
        .single();

    if (error) throw error;

    return data;
}

// SISA UANG (total pendapatan - total pengeluaran)
export async function getRemainingMoney(year, month) {
    const now = new Date();
    const targetYear = year ?? now.getFullYear();
    const targetMonth = month ?? now.getMonth() + 1;

    const summary = await getMonthlySummary(targetYear, targetMonth);
    const totalIncome = Number(summary.totalIncome || 0);
    const totalExpense = Number(summary.totalExpense || 0);
    const remainingMoney = totalIncome - totalExpense;

    return {
        year: targetYear,
        month: targetMonth,
        totalIncome,
        totalExpense,
        remainingMoney
    };
}

// EXPOSE CRUD
window.yourCostCRUD = {
    addTransaction,
    addCategory,
    getTransactions,
    updateCategory,
    updateTransaction,
    deleteTransaction,
    getCategories,
    getMonthlySummary,
    getWeeklySummary,
    getYearlySummary,
    updateMonthlyIncome,
    getRemainingMoney
};

console.log("CRUD dimuat:", window.yourCostCRUD);

// START
initializeYourCostData().then(async ready => {
    if (!ready) return;

    try {
        const now = new Date();
        const summary = await getMonthlySummary(
            now.getFullYear(),
            now.getMonth() + 1
        );

        window.dispatchEvent(
            new CustomEvent("yourcost-summary-updated", {
                detail: summary
            })
        );
    } catch (error) {
        console.error("Gagal memuat ringkasan dashboard:", error);
    }
});