
import {
    getWeeklySummary,
    getMonthlySummary,
    getYearlySummary
} from "./yourcostLogic.js";

// ==============================
// FORMAT RUPIAH
// ==============================

const rupiah = new Intl.NumberFormat("id-ID", {
    style: "currency",
    currency: "IDR",
    maximumFractionDigits: 0
});

function formatMoney(amount) {
    return rupiah.format(Number(amount) || 0);
}

// ==============================
// FORMAT TANGGAL
// ==============================

function formatDate(date) {
    const year = date.getFullYear();
    const month = String(date.getMonth() + 1).padStart(2, "0");
    const day = String(date.getDate()).padStart(2, "0");

    return `${year}-${month}-${day}`;
}

// ==============================
// RENTANG MINGGU SENIN-MINGGU
// ==============================

function getCurrentWeek() {
    const today = new Date();

    const start = new Date(today);
    const day = today.getDay();

    const difference = day === 0 ? -6 : 1 - day;

    start.setDate(today.getDate() + difference);

    const end = new Date(start);
    end.setDate(start.getDate() + 6);

    return {
        startDate: formatDate(start),
        endDate: formatDate(end)
    };
}

// ==============================
// MINGGU INI
// ==============================

async function loadWeeklyDetails() {
    const { startDate, endDate } = getCurrentWeek();

    const summary = await getWeeklySummary(
        startDate,
        endDate
    );

    const categoryTotals = summary.categoryTotals;

    // Ambil empat baris kategori dari HTML
    const rows = document.querySelectorAll(
        ".box > .rincian"
    );

    const categories = Object.entries(categoryTotals);

    // Isi kategori satu per satu
    rows.forEach((row, index) => {
        const categoryEl = row.querySelector(".category");
        const numberEl = row.querySelector(".number");

        if (!categoryEl || !numberEl) return;

        if (index < categories.length) {
            const [name, amount] = categories[index];

            categoryEl.textContent = name;
            numberEl.textContent = formatMoney(amount);

            row.style.display = "flex";
        } else {
            categoryEl.textContent = "";
            numberEl.textContent = "";
            row.style.display = "none";
        }
    });

    // Jika belum ada transaksi
    if (categories.length === 0 && rows.length > 0) {
        const categoryEl = rows[0].querySelector(".category");
        const numberEl = rows[0].querySelector(".number");

        categoryEl.textContent = "Belum ada transaksi";
        numberEl.textContent = formatMoney(0);

        rows[0].style.display = "flex";
    }

    // Total minggu ini
    document.getElementById("total2").textContent =
        formatMoney(summary.totalExpense);
}

// ==============================
// BULAN INI
// ==============================

async function loadMonthlyDetails() {
    const now = new Date();

    const summary = await getMonthlySummary(
        now.getFullYear(),
        now.getMonth() + 1
    );

    document.getElementById("TotalBulan").textContent =
        formatMoney(summary.totalExpense);
}

// ==============================
// TAHUN INI
// ==============================

async function loadYearlyDetails() {
    const year = new Date().getFullYear();

    const monthIds = [
        "januari",
        "Februari",
        "Maret",
        "April",
        "Mei",
        "Juni",
        "Juli",
        "Agustus",
        "September",
        "Oktober",
        "November",
        "Desember"
    ];

    // Ambil data seluruh bulan
    const monthlyData = await Promise.all(
        monthIds.map((_, index) => {
            return getMonthlySummary(year, index + 1);
        })
    );

    // Masukkan angka ke ID masing-masing
    monthlyData.forEach((summary, index) => {
        const element = document.getElementById(
            monthIds[index]
        );

        if (element) {
            element.textContent = formatMoney(
                summary.totalExpense
            );
        }
    });

    // Ambil total tahunan
    const yearlySummary = await getYearlySummary(year);

    console.log(
        `Total pengeluaran tahun ${year}:`,
        formatMoney(yearlySummary.totalExpense)
    );
}

// ==============================
// JALANKAN SEMUA FUNGSI
// ==============================

async function loadDetails() {
    try {
        await Promise.all([
            loadWeeklyDetails(),
            loadMonthlyDetails(),
            loadYearlyDetails()
        ]);

        console.log("Semua rincian berhasil dimuat!");

    } catch (error) {
        console.error("Gagal memuat rincian:", error);

        alert(
            error.message ||
            "Gagal mengambil data transaksi."
        );
    }
}

loadDetails();