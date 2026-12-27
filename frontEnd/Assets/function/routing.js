const FRONTEND_DIRECTORY = "/frontEnd";

const pathname = window.location.pathname;
const APP_ROOT =
    pathname === FRONTEND_DIRECTORY ||
    pathname.startsWith(`${FRONTEND_DIRECTORY}/`)
        ? `${FRONTEND_DIRECTORY}/`
        : "/";

export function appPath(path) {
    return `${APP_ROOT}${String(path).replace(/^\/+/, "")}`;
}

export function appUrl(path) {
    return new URL(appPath(path), window.location.origin).href;
}

export const APP_ROUTES = Object.freeze({
    login: "index.html",
    dashboard: "pages/yourrCost.html",
    register: "pages/register.html",
    account: "pages/logout.html",
    income: "pages/income.html",
    transactionDetails: "pages/rincian.html",
    addTransaction: "pages/add.html",
    yourChat: "pages/yourchat.html"
});
