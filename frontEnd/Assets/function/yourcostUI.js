import {
    addCategory,
    getCategories,
    updateCategory,
    getRemainingMoney,
    MAX_CUSTOM_CATEGORIES,
    CATEGORY_NAME_MAX_LENGTH,
    normalizeCategoryName
} from "./yourcostLogic.js";

const categoryList = document.querySelector(".boxCategory");
const addCategoryBtn = document.querySelector(".addBTN");
const MAX_CATEGORIES_LIMIT = 10;

let categories = [];
let draft = null;

function isEditableCategory(item) {
    if (!item) return false;
    if (!item.is_default) return true;

    const normalizedName = normalizeCategoryName(item.name).toLocaleLowerCase("id-ID");
    return (
        item.category_key === "care_and_maintenance" ||
        item.category_key === "lifestyle" ||
        [
            "care and maintenance",
            "perawatan",
            "perawatan dan perbaikan",
            "perawatan & pemeliharaan",
            "lifestyle",
            "gaya hidup"
        ].includes(normalizedName)
    );
}

function categoryBoxes() {
    if (!categoryList) return [];
    return [...categoryList.querySelectorAll(":scope > .category1")];
}

function getAmountCell(box) {
    return box.querySelectorAll(":scope > .category2")[1];
}

function showMessage(message, type = "info") {
    if (typeof window.toast === "function") {
        window.toast(message, type);
    } else {
        window.alert(message);
    }
}

function friendlyError(error) {
    return (
        error?.message ||
        "Kategori gagal disimpan. Periksa koneksi lalu coba lagi."
    );
}

function buildCategoryBox() {
    const template = categoryList.querySelector(":scope > .category1");

    if (!template) {
        throw new Error("Template kategori .category1 tidak ditemukan.");
    }

    const box = template.cloneNode(true);

    box.removeAttribute("data-category-key");
    box.removeAttribute("data-category-id");
    box.removeAttribute("data-draft");
    box.dataset.custom = "true";

    const cells = box.querySelectorAll(":scope > .category2");

    if (cells.length < 2) {
        throw new Error("Struktur kategori harus memiliki dua .category2.");
    }

    cells[0].textContent = "";
    cells[1].textContent = "0";

    return box;
}

function updateAddButton() {
    if (!addCategoryBtn) return;

    const customCount = categories.filter(item => !item.is_default).length;
    const maxAllowed = Math.min(
        MAX_CATEGORIES_LIMIT,
        Number.isFinite(MAX_CUSTOM_CATEGORIES) ? MAX_CUSTOM_CATEGORIES : MAX_CATEGORIES_LIMIT
    );
    const isFull =
        categories.length >= MAX_CATEGORIES_LIMIT || customCount >= maxAllowed;

    addCategoryBtn.disabled = isFull || Boolean(draft);

    addCategoryBtn.title = isFull
        ? `Batas kategori tercapai: maksimal ${MAX_CATEGORIES_LIMIT} kategori.`
        : "Tambah kategori";
}

function renderCustomCategories() {
    if (!categoryList) return;

    categoryBoxes()
        .filter(box => box.dataset.custom === "true" && box.dataset.draft !== "true")
        .forEach(box => box.remove());

    for (const item of categories.filter(item => !item.is_default)) {
        let box = categoryList.querySelector(
            `:scope > .category1[data-category-id="${CSS.escape(String(item.id))}"]`
        );

        if (!box) {
            box = buildCategoryBox();
            box.dataset.categoryId = item.id;
            categoryList.appendChild(box);
        }

        const cells = box.querySelectorAll(":scope > .category2");
        if (cells[0] && !cells[0].querySelector("input")) {
            cells[0].textContent = item.name;
        }
        if (cells[1]) {
            cells[1].textContent = "0";
        }

        if (isEditableCategory(item)) {
            enableCategoryEditing(box, item);
        }
    }

    if (draft?.box && !draft.box.isConnected) {
        categoryList.appendChild(draft.box);
    }

    updateAddButton();
}

async function loadCategories() {
    if (!categoryList) return;

    try {
        categories = await getCategories();
        renderCustomCategories();

        for (const item of categories.filter(c => c.is_default)) {
            const box = item.category_key
                ? categoryList.querySelector(
                      `:scope > .category1[data-category-key="${CSS.escape(item.category_key)}"]`
                  )
                : null;

            if (!box) continue;

            box.dataset.categoryId = item.id;
            const nameCell = box.querySelector(":scope > .category2");
            if (nameCell && !nameCell.querySelector("input")) {
                nameCell.textContent = item.name;
            }

            if (isEditableCategory(item)) {
                enableCategoryEditing(box, item);
            }
        }
    } catch (error) {
        console.error("Gagal memuat kategori:", error);
        showMessage(friendlyError(error), "error");
    }
}

function cancelDraft() {
    if (!draft) return;

    draft.closed = true;
    draft.box.remove();
    draft = null;

    updateAddButton();
}

function startCategoryDraft() {
    if (!categoryList) return;

    if (draft) {
        draft.input.focus();
        return;
    }

    const customCount = categories.filter(item => !item.is_default).length;
    const maxAllowed = Math.min(
        MAX_CATEGORIES_LIMIT,
        Number.isFinite(MAX_CUSTOM_CATEGORIES) ? MAX_CUSTOM_CATEGORIES : MAX_CATEGORIES_LIMIT
    );

    if (categories.length >= MAX_CATEGORIES_LIMIT || customCount >= maxAllowed) {
        showMessage(
            `Batas kategori tercapai: maksimal ${MAX_CATEGORIES_LIMIT} kategori.`,
            "error"
        );
        updateAddButton();
        return;
    }

    const box = buildCategoryBox();
    box.dataset.draft = "true";

    const nameCell = box.querySelector(":scope > .category2");

    const input = document.createElement("input");
    input.type = "text";
    input.className = "categoryNameInput";
    input.maxLength = CATEGORY_NAME_MAX_LENGTH;
    input.placeholder = "Nama kategori";
    input.autocomplete = "off";
    input.setAttribute("aria-label", "Nama kategori baru");

    nameCell.textContent = "";
    nameCell.appendChild(input);

    draft = {
        box,
        input,
        saving: false,
        closed: false,
        failedValue: null
    };

    categoryList.appendChild(box);
    updateAddButton();

    input.addEventListener("keydown", event => {
        if (event.key === "Enter") {
            event.preventDefault();
            commitDraft("enter");
        } else if (event.key === "Escape") {
            event.preventDefault();
            cancelDraft();
        }
    });

    input.addEventListener("input", () => {
        input.removeAttribute("aria-invalid");
        if (draft) {
            draft.failedValue = null;
        }
    });

    input.addEventListener("blur", () => {
        if (!draft || draft.closed || draft.saving) return;
        commitDraft("blur");
    });

    input.focus();
}

async function commitDraft(trigger) {
    const current = draft;

    if (!current || current.closed || current.saving) return;

    const name = normalizeCategoryName(current.input.value);

    if (!name) {
        if (trigger === "blur") {
            cancelDraft();
        } else {
            current.input.setAttribute("aria-invalid", "true");
            showMessage("Nama kategori tidak boleh kosong.", "error");
        }
        return;
    }

    if (trigger === "blur" && current.failedValue === name) return;

    current.saving = true;
    current.input.readOnly = true;

    try {
        const saved = await addCategory(name);

        const existingIndex = categories.findIndex(c => c.id === saved.id);
        if (existingIndex >= 0) {
            categories[existingIndex] = saved;
        } else {
            categories.push(saved);
        }

        current.closed = true;
        current.box.remove();
        draft = null;

        renderCustomCategories();

    } catch (error) {
        current.saving = false;
        current.input.readOnly = false;
        current.failedValue = name;

        current.input.setAttribute("aria-invalid", "true");

        showMessage(friendlyError(error), "error");

        if (trigger === "enter") {
            current.input.focus();
        }
    }
}

function enableCategoryEditing(box, category) {
    const nameCell = box.querySelector(":scope > .category2");
    if (!nameCell || nameCell.dataset.editBound === "true") return;

    nameCell.dataset.editBound = "true";

    nameCell.addEventListener("click", () => {
        if (nameCell.querySelector("input")) return;

        const placeholderText = "....klik untuk edit...";
        const currentText = normalizeCategoryName(nameCell.textContent);
        const oldName =
            currentText && currentText !== placeholderText
                ? currentText
                : normalizeCategoryName(category.name);

        const input = document.createElement("input");
        input.type = "text";
        input.maxLength = CATEGORY_NAME_MAX_LENGTH;
        input.value = oldName;
        input.className = "categoryNameInput";

        nameCell.textContent = "";
        nameCell.appendChild(input);

        input.focus();
        input.select();

        let finished = false;
        let saving = false;
        let skipBlurSave = false;

        function setLabel(text) {
            const clean = normalizeCategoryName(text);
            nameCell.textContent = clean || placeholderText;
        }

        async function save() {
            if (finished || saving) return;

            const newName = normalizeCategoryName(input.value);

            if (!newName) {
                finished = true;
                skipBlurSave = true;
                setLabel(placeholderText);
                return;
            }

            if (newName === oldName) {
                finished = true;
                skipBlurSave = true;
                setLabel(oldName || placeholderText);
                return;
            }

            saving = true;
            input.disabled = true;

            try {
                const updated = await updateCategory(category.id, newName);
                category.name = updated.name;
                finished = true;
                skipBlurSave = true;
                setLabel(updated.name);
            } catch (error) {
                console.error("Gagal memperbarui kategori:", error);
                finished = true;
                skipBlurSave = true;
                setLabel(placeholderText);
            } finally {
                saving = false;
            }
        }

        function cancel() {
            if (finished || saving) return;
            finished = true;
            skipBlurSave = true;
            setLabel(oldName || placeholderText);
        }

        input.addEventListener("keydown", event => {
            if (event.key === "Enter") {
                event.preventDefault();
                skipBlurSave = true;
                save();
            } else if (event.key === "Escape") {
                event.preventDefault();
                cancel();
            }
        });

        input.addEventListener("blur", () => {
            if (finished || saving || skipBlurSave) return;
            save();
        });
    });
}

// INITIALIZE UI
if (!categoryList || !addCategoryBtn) {
    console.error(
        "Add Category gagal diinisialisasi: .boxCategory atau .addBTN tidak ditemukan."
    );
} else {
    addCategoryBtn.addEventListener("click", startCategoryDraft);

    loadCategories().catch(error => {
        console.error("Gagal memuat kategori:", error);
        showMessage(friendlyError(error), "error");
    });
}
//window event listener for income (dibuat manusia)
window.addEventListener("yourcost-summary-updated", event => {
    const summary = event.detail;
    if (!summary) return;

    const incomeEl = document.querySelector(".totalincome");
    if (incomeEl) {
        incomeEl.textContent = Number(summary.totalIncome || 0).toLocaleString("id-ID");
    }

    const totalEl = document.querySelector(".totalNUM");
    if (totalEl) {
        totalEl.textContent = Number(summary.totalExpense || 0).toLocaleString("id-ID");
    }

    const totalsByName = summary.categoryTotals || {};
    const normalizedTotals = Object.fromEntries(
        Object.entries(totalsByName).map(([k, v]) => [
            normalizeCategoryName(k).toLocaleLowerCase("id-ID"),
            Number(v || 0)
        ])
    );

    document.querySelectorAll(".boxCategory > .category1").forEach(box => {
        const cells = box.querySelectorAll(":scope > .category2");
        if (!cells[1]) return;

        const catId = box.dataset.categoryId;
        const matchedCat = catId
            ? categories.find(c => String(c.id) === String(catId))
            : null;
        const label = normalizeCategoryName(
            matchedCat?.name || cells[0]?.textContent
        ).toLocaleLowerCase("id-ID");

        if (label && Object.hasOwn(normalizedTotals, label)) {
            cells[1].textContent = normalizedTotals[label].toLocaleString("id-ID");
        }
    });
});

function formatRupiahNumber(value) {
    return Number(value || 0).toLocaleString("id-ID");
}

export function renderRemainingMoney(remainingMoney) {
    const sisaEl = document.getElementById("sisa");
    if (!sisaEl) return;

    sisaEl.textContent = formatRupiahNumber(remainingMoney);
}

export async function loadRemainingMoney(year, month) {
    try {
        const { remainingMoney } = await getRemainingMoney(year, month);
        renderRemainingMoney(remainingMoney);
        return remainingMoney;
    } catch (error) {
        console.error("Gagal mengambil sisa uang:", error);
        renderRemainingMoney(0);
        return 0;
    }
}