import { initializeApp } from "https://www.gstatic.com/firebasejs/10.12.2/firebase-app.js";
import {
  getAuth,
  signInWithEmailAndPassword,
  onAuthStateChanged,
  signOut,
  getIdTokenResult,
  sendPasswordResetEmail,
} from "https://www.gstatic.com/firebasejs/10.12.2/firebase-auth.js";
import {
  getFirestore,
  collection,
  getDocs,
  getDoc,
  doc,
  query,
  limit,
  orderBy,
  documentId,
  startAfter,
} from "https://www.gstatic.com/firebasejs/10.12.2/firebase-firestore.js";
import { adminConfig } from "./admin-config.js";
import { firebaseConfig } from "./firebase-config.js";
import {
  escapeHtml as e,
  dateOf,
  localDay,
  number,
  fold,
  resolveOwners,
  filterTransactions,
  totals,
  csv,
} from "./core.js";
const $ = (s) => document.querySelector(s),
  fmt = (n) => new Intl.NumberFormat("vi-VN").format(number(n)),
  money = (n) => fmt(n) + " đ";
const configured = Boolean(
  firebaseConfig.apiKey &&
  !firebaseConfig.apiKey.startsWith("YOUR_") &&
  firebaseConfig.projectId,
);
let management=freshManagement();
let auth,
  db,
  epoch = 0,
  busy = false,
  toastTimer,
  modalSequence = 0;
let state = {
  page: "dashboard",
  users: [],
  transactions: [],
  indexes: [],
  admin: false,
  loading: false,
  complete: false,
  loadedAt: null,
  filters: { uid: "", search: "", kind: "", category: "", from: "", to: "" },
  userSearch: "",
  survey: "",
  pageNumber: 1,
};
if (configured) {
  const app = initializeApp(firebaseConfig);
  auth = getAuth(app);
  db = getFirestore(app);
}
$("#projectHint").textContent =
  "Project Firebase: " + (firebaseConfig.projectId || "chưa cấu hình");
function toast(text) {
  clearTimeout(toastTimer);
  $("#toast").textContent = text;
  $("#toast").className = "show";
  toastTimer = setTimeout(() => ($("#toast").className = ""), 4500);
}
function errorText(err) {
  if (err.code === "permission-denied")
    return "Firestore từ chối truy cập. Kiểm tra quyền admin và Security Rules.";
  return err.message || "Không thể thực hiện thao tác.";
}
function notice(text = "", error = false) {
  $("#notice").textContent = text;
  $("#notice").className = text ? (error ? "notice error" : "notice") : "";
}
function requireAdmin() {
  if (!state.admin || !auth?.currentUser)
    throw Error("Phiên quản trị không còn hiệu lực.");
}
async function readPages(path, cap) {
  let result = [],
    last;
  while (result.length < cap) {
    const size = Math.min(500, cap - result.length);
    const args = [orderBy(documentId()), limit(size)];
    if (last) args.push(startAfter(last));
    const snap = await getDocs(query(collection(db, ...path), ...args));
    result.push(...snap.docs.map((d) => ({ ...d.data(), id: d.id })));
    if (snap.size < size) return { rows: result, complete: true };
    last = snap.docs.at(-1);
  }
  const tail = await getDocs(
    query(
      collection(db, ...path),
      orderBy(documentId()),
      startAfter(last),
      limit(1),
    ),
  );
  return { rows: result, complete: tail.empty };
}
async function load() {
  requireAdmin();
  if (state.loading) return;
  const ticket = epoch;
  state.loading = true;
  $("#refreshBtn").disabled = true;
  $("#connectionStatus").textContent = "Đang tải…";
  notice();
  try {
    const result = await Promise.allSettled([
      readPages(["info"], 2000),
      readPages(["spending"], 10000),
      readPages(["data"], 2000),
    ]);
    if (ticket !== epoch) return;
    const labels = ["Hồ sơ", "Giao dịch", "Chỉ mục người dùng"];
    const failures = result
      .map((r, i) =>
        r.status === "rejected" ? labels[i] + ": " + errorText(r.reason) : "",
      )
      .filter(Boolean);
    const value = (i) =>
      result[i].status === "fulfilled" ? result[i].value.rows : [];
    state.users = value(0);
    state.indexes = value(2);
    state.transactions = resolveOwners(value(1), state.indexes);
    state.complete = result.every(
      (r) => r.status === "fulfilled" && r.value.complete,
    );
    state.loadedAt = new Date();
    $("#connectionStatus").textContent = state.complete
      ? "Đã cập nhật"
      : "Dữ liệu chưa đầy đủ";
    notice(
      failures.length
        ? failures.join(" · ")
        : state.complete
          ? ""
          : "Đã đạt giới hạn tải. Tổng, bộ lọc và CSV chỉ áp dụng cho dữ liệu đã tải.",
      failures.length > 0,
    );
    render();
    await loadExtras();
    if (state.page === "accounts") await loadAccounts();
    if (state.page === "budgets") await loadBudgets();
    if (state.page === "system") await loadSystem();
  } catch (err) {
    if (ticket === epoch) notice(errorText(err), true);
  } finally {
    if (ticket === epoch) {
      state.loading = false;
      $("#refreshBtn").disabled = false;
    }
  }
}
function userName(uid) {
  return state.users.find((u) => u.id === uid)?.name || uid || "Chưa xác định";
}
function rows() {
  return filterTransactions(state.transactions, state.filters).sort(
    (a, b) =>
      number(dateOf(b.date ?? b.dateTime).getTime()) -
      number(dateOf(a.date ?? a.dateTime).getTime()),
  );
}
function badge(text, cls = "") {
  return `<span class="badge ${cls}">${e(text)}</span>`;
}
function stats(list) {
  const t = totals(list);
  return `<div class="stats"><div class="card"><small>GIAO DỊCH</small><strong>${fmt(t.count)}</strong><span>Trong phạm vi lọc</span></div><div class="card"><small>TỔNG THU VÀO</small><strong class="green">${money(t.income)}</strong><span>Giao dịch tiền dương</span></div><div class="card"><small>TỔNG CHI RA</small><strong>${money(t.expense)}</strong><span>Giao dịch tiền âm</span></div><div class="card"><small>CHÊNH LỆCH THU − CHI</small><strong class="${t.net < 0 ? "red" : "green"}">${money(t.net)}</strong><span>Không phải số dư tài khoản</span></div></div>`;
}
function dateControls() {
  return `<div class="toolbar"><label>Từ ngày<input type="date" data-filter="from" value="${e(state.filters.from)}"></label><label>Đến ngày<input type="date" data-filter="to" value="${e(state.filters.to)}"></label><button class="secondary" data-period="month">Tháng này</button><button class="secondary" data-period="all">Toàn bộ</button></div>`;
}
function dashboard() {
  const list = filterTransactions(state.transactions, {
    from: state.filters.from,
    to: state.filters.to,
  });
  const groups = new Map(),
    months = new Map();
  for (const t of list) {
    const key = localDay(t.date ?? t.dateTime ?? t.date_time).slice(0, 7);
    if (key) months.set(key, [...(months.get(key) || []), t]);
    if (number(t.money) < 0) {
      const name =
        t.parentName ||
        t.typeName ||
        t.categoryId ||
        String(t.type ?? "Chưa phân loại");
      groups.set(name, (groups.get(name) || 0) + Math.abs(number(t.money)));
    }
  }
  const ranked = [...groups].sort((a, b) => b[1] - a[1]).slice(0, 6),
    max = Math.max(1, ...ranked.map((x) => x[1]));
  const periods = [...months].sort().slice(-6),
    countMax = Math.max(1, ...periods.map(([, v]) => v.length));
  const recent = [...list]
    .sort(
      (a, b) =>
        number(dateOf(b.date ?? b.dateTime ?? b.date_time).getTime()) -
        number(dateOf(a.date ?? a.dateTime ?? a.date_time).getTime()),
    )
    .slice(0, 6);
  return `<div class="hero"><div><span class="eyebrow">LUXFINANCE OVERVIEW</span><h3>Toàn cảnh hoạt động tài chính</h3><p>${fmt(state.users.length)} hồ sơ · ${fmt(state.transactions.length)} giao dịch đã tải · ${state.loadedAt ? "Cập nhật " + e(state.loadedAt.toLocaleTimeString("vi-VN")) : "Chưa tải dữ liệu"}</p></div><button class="secondary" data-page="users">Quản lý người dùng →</button></div><div class="section-row"><h3>Dòng tiền trong hệ thống</h3>${dateControls()}</div>${stats(list)}<div class="split"><section class="card"><div class="section-row"><h3>Hoạt động theo tháng</h3><span class="badge">Số giao dịch</span></div><div class="activity-chart">${periods.map(([key, v]) => `<div class="activity-column"><b>${v.length}</b><div class="activity-track"><i style="height:${(v.length / countMax) * 100}%"></i></div><small>${e(key)}</small></div>`).join("") || empty("Chưa có giao dịch trong kỳ.")}</div></section><section class="card"><h3>Danh mục chi nhiều nhất</h3>${ranked.map(([key, amount]) => `<div class="bar-row"><div><span>${e(key)}</span><b>${money(amount)}</b></div><div class="bar"><i style="width:${(amount / max) * 100}%"></i></div></div>`).join("") || empty("Chưa có khoản chi trong kỳ.")}</section></div><div class="section-row"><h3>Giao dịch mới nhất trong kỳ</h3><button class="secondary" data-page="transactions">Xem tất cả →</button></div>${transactionTable(recent)}<section class="card monthly-totals"><h3>Thu chi theo tháng</h3>${table(
    ["Tháng", "Số giao dịch", "Thu vào", "Chi ra"],
    periods.map(([key, v]) => {
      const t = totals(v);
      return `<tr><td>${e(key)}</td><td>${v.length}</td><td class="green">${money(t.income)}</td><td>${money(t.expense)}</td></tr>`;
    }),
  )}</section>`;
}
function empty(text) {
  return `<div class="empty">${e(text)}</div>`;
}
function table(headers, body) {
  return `<div class="table-wrap"><table><thead><tr>${headers.map((h) => `<th>${e(h)}</th>`).join("")}</tr></thead><tbody>${body.join("") || `<tr><td colspan="${headers.length}" class="empty">Không có dữ liệu phù hợp.</td></tr>`}</tbody></table></div>`;
}
function paginate(list) {
  const pages = Math.max(1, Math.ceil(list.length / 20));
  state.pageNumber = Math.max(1, Math.min(state.pageNumber, pages));
  return {
    visible: list.slice((state.pageNumber - 1) * 20, state.pageNumber * 20),
    controls: `<div class="pagination"><span>${list.length} kết quả · Trang ${state.pageNumber}/${pages}</span><div><button class="secondary" data-pager="-1" ${state.pageNumber === 1 ? "disabled" : ""}>Trước</button><button class="secondary" data-pager="1" ${state.pageNumber === pages ? "disabled" : ""}>Sau</button></div></div>`,
  };
}
function users() {
  const list = state.users.filter(
    (u) =>
      (!state.userSearch ||
        fold(
          [u.name, u.email, u.id, u.job, u.currentAddress].join(" "),
        ).includes(fold(state.userSearch))) &&
      (!state.survey ||
        Boolean(u.hasCompletedSurvey) === (state.survey === "yes")),
  );
  const p = paginate(list);
  return `<div class="section-row"><div class="toolbar"><input id="userSearch" placeholder="Tên, email, UID, nghề nghiệp…" value="${e(state.userSearch)}"><select id="surveyFilter"><option value="">Tất cả khảo sát</option><option value="yes" ${state.survey === "yes" ? "selected" : ""}>Đã hoàn thành</option><option value="no" ${state.survey === "no" ? "selected" : ""}>Chưa hoàn thành</option></select></div><button class="secondary" data-export="users">Xuất CSV</button></div>${table(
    ["Người dùng", "UID", "Khảo sát", "Số dư hồ sơ", "Giao dịch", "Quản lý"],
    p.visible.map(
      (u) =>
        `<tr><td><b>${e(u.name || "Chưa cập nhật")}</b><small>${e(u.email || u.job || "—")}</small></td><td><code>${e(u.id)}</code></td><td>${badge(u.hasCompletedSurvey ? "Hoàn thành" : "Chưa hoàn thành", u.hasCompletedSurvey ? "green" : "orange")}</td><td>${money(u.money)}</td><td>${state.transactions.filter((t) => t.owner === u.id).length}</td><td><button class="secondary" data-user="${e(u.id)}">Chi tiết</button></td></tr>`,
    ),
  )}${p.controls}`;
}
function transactionTable(list) {
  return table(
    ["Ngày / giờ", "Người dùng", "Danh mục", "Ghi chú", "Số tiền", ""],
    list.map((t) => {
      const d = dateOf(t.date ?? t.dateTime ?? t.date_time),
        n = number(t.money);
      return `<tr><td>${isNaN(d) ? "Chưa có ngày" : e(d.toLocaleString("vi-VN"))}</td><td>${e(userName(t.owner))}${t.ownerConflict ? badge("Xung đột UID", "orange") : ""}</td><td>${e(t.typeName || t.categoryId || t.type || "—")}</td><td class="note-cell">${e(t.note || "—")}</td><td class="${n > 0 ? "green" : "red"}"><b>${n > 0 ? "+" : ""}${money(n)}</b></td><td><button class="secondary" data-tx="${e(t.id)}">Chi tiết</button></td></tr>`;
    }),
  );
}
function transactions() {
  const f = state.filters,
    list = rows(),
    p = paginate(list);
  const keys = [
    ...new Set(
      state.transactions.map((t) => String(t.categoryId ?? t.type ?? "")),
    ),
  ].filter(Boolean);
  return `<div class="section-row"><h3>Lịch sử giao dịch</h3><button class="secondary" data-export="transactions">Xuất kết quả CSV</button></div><div class="filter-panel"><input id="txSearch" placeholder="Ghi chú, UID, danh mục, địa điểm…" value="${e(f.search)}"><select data-filter="uid"><option value="">Tất cả người dùng</option>${state.users.map((u) => `<option value="${e(u.id)}" ${f.uid === u.id ? "selected" : ""}>${e(u.name || u.id)}</option>`).join("")}</select><select data-filter="kind"><option value="">Thu và chi</option><option value="income" ${f.kind === "income" ? "selected" : ""}>Khoản thu</option><option value="expense" ${f.kind === "expense" ? "selected" : ""}>Khoản chi</option></select><select data-filter="category"><option value="">Tất cả danh mục</option>${keys.map((k) => `<option value="${e(k)}" ${f.category === k ? "selected" : ""}>${e(state.transactions.find((t) => String(t.categoryId ?? t.type) === k)?.typeName || k)}</option>`).join("")}</select>${dateControls()}<button class="secondary" id="resetFilters">Xóa bộ lọc</button></div>${stats(list)}${transactionTable(p.visible)}${p.controls}`;
}
function quality() {
  const unknown = state.transactions.filter((t) => !t.owner),
    conflicts = state.transactions.filter((t) => t.ownerConflict),
    invalid = state.transactions.filter(
      (t) =>
        !localDay(t.date ?? t.dateTime ?? t.date_time) ||
        !Number.isFinite(Number(t.money)),
    );
  return `<div class="stats"><div class="card"><small>CHƯA RÕ NGƯỜI DÙNG</small><strong>${unknown.length}</strong></div><div class="card"><small>XUNG ĐỘT NGƯỜI DÙNG</small><strong>${conflicts.length}</strong></div><div class="card"><small>NGÀY / SỐ TIỀN CẦN KIỂM TRA</small><strong>${invalid.length}</strong></div><div class="card"><small>PHẠM VI DỮ LIỆU</small><strong>${state.complete ? "Đầy đủ" : "Một phần"}</strong></div></div><section class="card"><h3>Giao dịch cần kiểm tra</h3><p class="muted">Đối chiếu cả UID trong giao dịch và chỉ mục data/&lt;uid&gt;. Không tự gán người dùng khi có xung đột.</p>${transactionTable([...new Map([...unknown, ...conflicts, ...invalid].map((t) => [t.id, t])).values()].slice(0, 50))}</section>`;
}
function render(focusId) {
  const pos = focusId ? $("#" + focusId)?.selectionStart : null;
  const titles = {
    dashboard: "Tổng quan",
    accounts: "Tài khoản Authentication",
    budgets: "Quản lý ngân sách",
    system: "Cấu hình hệ thống",
    users: "Người dùng",
    transactions: "Giao dịch",
    monitor: "AI & API",
    notifications: "Thông báo",
    audit: "Nhật ký quản trị",
    review: "Đánh giá bất thường",
    quality: "Kiểm tra dữ liệu",
  };
  $("#pageTitle").textContent = titles[state.page];
  $(".sidebar").classList.remove("open");
  document
    .querySelectorAll(".nav[data-page]")
    .forEach((n) =>
      n.classList.toggle("active", n.dataset.page === state.page),
    );
  $("#content").innerHTML = {
    dashboard,
    accounts, budgets, system,
    users,
    transactions,
    monitor,
    notifications,
    audit,
    review,
    quality,
  }[state.page]();
  bind();
  bindExtras();
  bindManagement();
  if (focusId) {
    const input = $("#" + focusId);
    input?.focus();
    if (pos != null) input?.setSelectionRange(pos, pos);
  }
}
function navigate(page) {
  state.page = page;
  state.pageNumber = 1;
  render();
  if (page === "review") loadReview();
  if (page === "accounts") loadAccounts();
  if (page === "budgets") loadBudgets();
  if (page === "system") loadSystem();
}
function bind() {
  document
    .querySelectorAll("[data-page]")
    .forEach((b) => (b.onclick = () => navigate(b.dataset.page)));
  document.querySelectorAll("[data-pager]").forEach(
    (b) =>
      (b.onclick = () => {
        state.pageNumber += Number(b.dataset.pager);
        render();
      }),
  );
  document.querySelectorAll("[data-filter]").forEach(
    (b) =>
      (b.onchange = () => {
        state.filters[b.dataset.filter] = b.value;
        if (
          state.filters.from &&
          state.filters.to &&
          state.filters.from > state.filters.to
        ) {
          toast("Ngày bắt đầu phải trước ngày kết thúc.");
          state.filters[b.dataset.filter] = "";
        }
        state.pageNumber = 1;
        render();
      }),
  );
  document.querySelectorAll("[data-period]").forEach(
    (b) =>
      (b.onclick = () => {
        const d = new Date();
        state.filters.from =
          b.dataset.period === "month"
            ? localDay(new Date(d.getFullYear(), d.getMonth(), 1))
            : "";
        state.filters.to = b.dataset.period === "month" ? localDay(d) : "";
        state.pageNumber = 1;
        render();
      }),
  );
  for (const [id, key] of [["userSearch", "userSearch"]])
    if ($("#" + id))
      $("#" + id).oninput = (event) => {
        state[key] = event.target.value;
        state.pageNumber = 1;
        render(id);
      };
  if ($("#txSearch"))
    $("#txSearch").oninput = (event) => {
      state.filters.search = event.target.value;
      state.pageNumber = 1;
      render("txSearch");
    };
  for (const [id, key] of [["surveyFilter", "survey"]])
    if ($("#" + id))
      $("#" + id).onchange = (event) => {
        state[key] = event.target.value;
        state.pageNumber = 1;
        render();
      };
  $("#resetFilters")?.addEventListener("click", () => {
    state.filters = {
      uid: "",
      search: "",
      kind: "",
      category: "",
      from: "",
      to: "",
    };
    state.pageNumber = 1;
    render();
  });
  document
    .querySelectorAll("[data-user]")
    .forEach((b) => (b.onclick = () => openUser(b.dataset.user)));
  document
    .querySelectorAll("[data-tx]")
    .forEach((b) => (b.onclick = () => openTransaction(b.dataset.tx)));
  document
    .querySelectorAll("[data-export]")
    .forEach((b) => (b.onclick = () => exportData(b.dataset.export)));
}
function modal(title, body) {
  modalSequence++;
  $("#modalTitle").textContent = title;
  $("#modalBody").innerHTML = body;
  if (!$("#modal").open) $("#modal").showModal();
}
function label(name, title, value, type = "text") {
  return `<label>${e(title)}<input name="${name}" type="${type}" value="${e(value)}"></label>`;
}
async function saveForm(form, action) {
  if (busy) return;
  requireAdmin();
  busy = true;
  const button = form.querySelector("[type=submit]");
  button.disabled = true;
  const ticket = epoch;
  try {
    await action();
    if (ticket !== epoch) return;
    $("#modal").close();
    toast("Đã lưu thay đổi.");
    await load();
  } catch (err) {
    if (ticket === epoch) {
      form.querySelector(".form-error").textContent = errorText(err);
      button.disabled = false;
    }
  } finally {
    busy = false;
  }
}
function openTransaction(id) {
  const t = state.transactions.find((t) => t.id === id);
  if (!t) return;
  modal(
    "Chi tiết giao dịch",
    `<div class="detail-grid">${[
      ["ID", t.id],
      ["Người dùng", userName(t.owner)],
      ["Danh mục", t.typeName || t.categoryId || t.type],
      ["Số tiền", money(t.money)],
      ["Ngày", localDay(t.date ?? t.dateTime ?? t.date_time)],
      ["Nguồn UID", t.ownerSource],
    ]
      .map(([k, v]) => `<div><small>${e(k)}</small><b>${e(v)}</b></div>`)
      .join(
        "",
      )}</div><form id="txForm">${label("note", "Ghi chú", t.note || "")}${label("location", "Địa điểm", t.location || "")}<p class="form-error error" role="alert"></p><button type="submit" class="primary">Lưu ghi chú / địa điểm</button></form>`,
  );
  $("#txForm").onsubmit = (event) => {
    event.preventDefault();
    const f = new FormData(event.target);
    saveForm(event.target, () =>
      api("/transactions/" + encodeURIComponent(id), {
        method: "PATCH",
        body: {
          note: String(f.get("note")).trim(),
          location: String(f.get("location")).trim(),
        },
      }),
    );
  };
}
async function openUser(uid) {
  const u = state.users.find((u) => u.id === uid);
  if (!u) return;
  const t = state.transactions.filter((t) => t.owner === uid);
  modal(
    "Hồ sơ người dùng",
    `${stats(t)}<div class="detail-grid"><div><small>UID</small><code>${e(uid)}</code></div><div><small>Số dư hồ sơ</small><b>${money(u.money)}</b></div></div><form id="userForm">${label("name", "Họ tên", u.name || "")}${label("job", "Nghề nghiệp", u.job || "")}${label("currentAddress", "Địa chỉ", u.currentAddress || "")}<p class="form-error error" role="alert"></p><button class="primary" type="submit">Lưu hồ sơ</button><button type="button" class="secondary" id="userTransactions">Xem giao dịch</button></form><section id="accountArea">Đang kiểm tra tài khoản Authentication…</section><section id="budgetArea"><h3>Ngân sách</h3><p class="muted">Đối chiếu categoryId/parentId hoặc type. Chỉ tính giao dịch đã tải; dữ liệu cũ thiếu parentId có thể chưa tổng hợp đủ danh mục cha.</p><label>Tháng<input type="month" id="budgetMonth" value="${localDay(new Date()).slice(0, 7)}"></label><div id="budgetRows">Đang tải…</div></section>`,
  );
  $("#userForm").onsubmit = (event) => {
    event.preventDefault();
    const f = new FormData(event.target);
    saveForm(event.target, () =>
      api("/users/" + encodeURIComponent(uid) + "/profile", {
        method: "PATCH",
        body: {
          name: String(f.get("name")).trim(),
          job: String(f.get("job")).trim(),
          currentAddress: String(f.get("currentAddress")).trim(),
        },
      }),
    );
  };
  $("#userTransactions").onclick = () => {
    state.filters.uid = uid;
    $("#modal").close();
    navigate("transactions");
  };
  let budgets = [];
  const ticket = epoch,
    dialogTicket = modalSequence;
  loadAccount(uid, dialogTicket, ticket);
  const showBudgets = () => {
    const month = $("#budgetMonth")?.value;
    if (!month) return;
    const list = budgets.filter(
      (b) => `${b.year}-${String(b.month).padStart(2, "0")}` === month,
    );
    $("#budgetRows").innerHTML = table(
      ["Danh mục", "Hạn mức", "Đã chi", "Trạng thái"],
      list.map((b) => {
        const spent = t
          .filter(
            (x) =>
              localDay(x.date ?? x.dateTime ?? x.date_time).startsWith(month) &&
              number(x.money) < 0 &&
              (b.categoryId
                ? x.categoryId === b.categoryId || x.parentId === b.categoryId
                : String(x.type) === String(b.type)),
          )
          .reduce((sum, x) => sum + Math.abs(number(x.money)), 0);
        const cap = number(b.limitMoney ?? b.limit);
        return `<tr><td>${e(b.typeName || b.categoryId || b.type)}</td><td>${money(cap)}</td><td>${money(spent)}</td><td>${badge(b.isActive === false ? "Đã tắt" : spent > cap ? "Vượt " + money(spent - cap) : "Trong hạn mức", spent > cap ? "orange" : "green")}</td></tr>`;
      }),
    );
  };
  $("#budgetMonth").onchange = showBudgets;
  try {
    const result = await readPages(["budget", uid, "items"], 2000);
    if (
      ticket !== epoch ||
      dialogTicket !== modalSequence ||
      !$("#modal").open ||
      !$("#budgetMonth")
    )
      return;
    budgets = result.rows;
    showBudgets();
    if (!result.complete)
      $("#budgetRows").insertAdjacentHTML(
        "afterbegin",
        '<p class="error">Ngân sách vượt giới hạn tải; bảng này chỉ là một phần.</p>',
      );
  } catch (err) {
    if (ticket === epoch && dialogTicket === modalSequence && $("#budgetRows"))
      $("#budgetRows").textContent = errorText(err);
  }
}
function exportData(type) {
  requireAdmin();
  let values;
  if (type === "transactions") {
    values = [
      [
        "ID",
        "UID",
        "Người dùng",
        "Ngày giờ",
        "Danh mục",
        "Ghi chú",
        "Địa điểm",
        "Số tiền",
      ],
      ...rows().map((t) => [
        t.id,
        t.owner,
        userName(t.owner),
        isNaN(dateOf(t.date ?? t.dateTime ?? t.date_time))
          ? ""
          : dateOf(t.date ?? t.dateTime ?? t.date_time).toISOString(),
        t.typeName || t.categoryId || t.type,
        t.note,
        t.location,
        t.money,
      ]),
    ];
  } else {
    values = [
      [
        "UID",
        "Họ tên",
        "Email hồ sơ",
        "Nghề nghiệp",
        "Địa chỉ",
        "Số dư",
        "Hoàn thành khảo sát",
      ],
      ...state.users
        .filter(
          (u) =>
            (!state.userSearch ||
              fold(
                [u.name, u.email, u.id, u.job, u.currentAddress].join(" "),
              ).includes(fold(state.userSearch))) &&
            (!state.survey ||
              Boolean(u.hasCompletedSurvey) === (state.survey === "yes")),
        )
        .map((u) => [
          u.id,
          u.name,
          u.email,
          u.job,
          u.currentAddress,
          u.money,
          u.hasCompletedSurvey,
        ]),
    ];
  }
  const url = URL.createObjectURL(
    new Blob([csv(values)], { type: "text/csv;charset=utf-8" }),
  );
  const a = document.createElement("a");
  a.href = url;
  a.download = `LuxFinance_${type}_${localDay(new Date())}.csv`;
  a.click();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
  toast("Đã xuất " + (values.length - 1) + " dòng theo bộ lọc.");
}
$("#closeModal").onclick = () => {
  if (!busy) $("#modal").close();
};
$("#modal").addEventListener("cancel", (event) => {
  if (busy) event.preventDefault();
});
$("#menuBtn").onclick = () => $(".sidebar").classList.toggle("open");
$("#refreshBtn").onclick = () => load().catch((err) => toast(errorText(err)));
$("#logoutBtn").onclick = () =>
  signOut(auth).catch((err) => toast(errorText(err)));
$("#loginForm").onsubmit = async (event) => {
  event.preventDefault();
  $("#loginError").textContent = "";
  if (!configured) {
    $("#loginError").textContent = "Chưa cấu hình Firebase.";
    return;
  }
  const button = event.target.querySelector("button");
  button.disabled = true;
  try {
    await signInWithEmailAndPassword(
      auth,
      $("#loginEmail").value.trim(),
      $("#loginPassword").value,
    );
  } catch {
    $("#loginError").textContent =
      "Không đăng nhập được. Kiểm tra thông tin và kết nối.";
  } finally {
    button.disabled = false;
  }
};
if (configured)
  onAuthStateChanged(auth, async (user) => {
    const ticket = ++epoch;
    reviewSequence++;
    reviewState = initialReview();
    clearTimeout(analysisPollTimer);
    analysisJob = null;
    analysisBundleId = "";
    evaluationReadMeta = null;
    extrasSequence++;
    analysisBusy = false;
    analysisSelection = { uid: "", month: localDay(new Date()).slice(0, 7) };
    state.admin = false;
    management = freshManagement();
    extra = {
      status: null,
      evaluations: [],
      logs: [],
      campaigns: [],
      error: "",
    };
    $("#app").classList.add("hidden");
    $("#loginPage").classList.remove("hidden");
    $("#modal").close();
    state.users = [];
    state.transactions = [];
    state.indexes = [];
    state.loading = false;
    state.complete = false;
    state.loadedAt = null;
    state.filters = {
      uid: "",
      search: "",
      kind: "",
      category: "",
      from: "",
      to: "",
    };
    state.userSearch = "";
    state.survey = "";
    state.auditSearch = "";
    state.page = "dashboard";
    state.pageNumber = 1;
    $("#content").replaceChildren();
    $("#connectionStatus").textContent = "Chưa tải";
    $("#refreshBtn").disabled = false;
    notice();
    if (!user) return;
    try {
      const [roleDoc, token] = await Promise.all([
        getDoc(doc(db, "users", user.uid)),
        getIdTokenResult(user, true),
      ]);
      if (ticket !== epoch) return;
      const role = roleDoc.exists() ? roleDoc.data() : {};
      if (
        role.isActive === false ||
        !(
          (role.role === "admin" && role.isActive === true) ||
          token.claims.admin === true
        )
      )
        throw Error("Tài khoản chưa được cấp quyền admin hoặc đã bị tắt.");
      state.admin = true;
      $("#adminEmail").textContent = user.email || user.uid;
      $("#loginPassword").value = "";
      $("#loginPage").classList.add("hidden");
      $("#app").classList.remove("hidden");
      await load();
      const remembered = sessionStorage.getItem(
        "luxfinanceAdminAiJob:" + user.uid,
      );
      if (remembered) {
        analysisJob = { id: remembered, status: "running", progress: [] };
        pollAnalysis(remembered, ticket);
      }
    } catch (err) {
      if (ticket !== epoch) return;
      $("#loginError").textContent = errorText(err);
      await signOut(auth);
    }
  });

let reviewSequence = 0;
let reviewState = initialReview();
let analysisBundleId = "";
let evaluationReadMeta = null;
let extrasSequence = 0;
let analysisJob = null;
let analysisPollTimer = null;
let analysisSelection = { uid: "", month: localDay(new Date()).slice(0, 7) };
let analysisBusy = false;
let extra = {
  status: null,
  evaluations: [],
  logs: [],
  campaigns: [],
  error: "",
};
async function api(path, options = {}) {
  requireAdmin();
  const controller = new AbortController(),
    timer = setTimeout(
      () => controller.abort(),
      options.timeoutMs || adminConfig.requestTimeoutMs,
    );
  const user = auth.currentUser,
    ticket = epoch;
  try {
    const token = await user.getIdToken();
    if (ticket !== epoch) throw Error("Phiên đăng nhập đã thay đổi.");
    const endpoint = adminConfig.apiBaseUrl.replace(/\/$/, "") + "/api/v1/admin" + path;
    const response = await fetch(
      endpoint,
      {
        method: options.method || "GET",
        signal: controller.signal,
        headers: {
          Authorization: "Bearer " + token,
          "Content-Type": "application/json",
        },
        ...(options.body ? { body: JSON.stringify(options.body) } : {}),
      },
    );
    const data = await response.json().catch(() => ({}));
    if (!response.ok) {
      const error = Error(
        (typeof data.detail === "string"
          ? data.detail
          : "Yêu cầu quản trị thất bại") +
          " [" + response.status + " · " + (options.method || "GET") + " " + new URL(endpoint, location.href).pathname + "]" +
          (response.status === 404 && (!data.detail || data.detail === "Not Found") ? " Kiểm tra backend đúng phiên bản tại cổng 8000 và API trong /docs." : ""),
      );
      error.status = response.status;
      throw error;
    }
    if (ticket !== epoch) throw Error("Phiên đăng nhập đã thay đổi.");
    return data;
  } catch (err) {
    if (err.name === "AbortError")
      throw Error(
        "Backend phản hồi quá lâu. Kiểm tra lại trạng thái trước khi thử thao tác lần nữa.",
      );
    throw err;
  } finally {
    clearTimeout(timer);
  }
}
async function loadExtras() {
  const ticket = epoch,
    sequence = ++extrasSequence;
  const query = new URLSearchParams({ source: "admin_job" });
  if (analysisSelection.uid) query.set("userId", analysisSelection.uid);
  if (analysisSelection.month) {
    const [year, month] = analysisSelection.month.split("-");
    query.set("year", year);
    query.set("month", Number(month));
  }
  if (analysisBundleId) query.set("jobId", analysisBundleId);
  const result = await Promise.allSettled([
    api("/status"),
    api("/evaluations?" + query),
    api("/audit"),
    api("/notifications"),
  ]);
  if (ticket !== epoch || sequence !== extrasSequence) return;
  evaluationReadMeta =
    result[1].status === "fulfilled" ? result[1].value : null;
  const keys = ["status", "evaluations", "logs", "campaigns"];
  extra.error = "";
  result.forEach((r, i) => {
    if (r.status === "fulfilled") extra[keys[i]] = i ? r.value.items : r.value;
    else {
      extra[keys[i]] = i ? [] : null;
      extra.error +=
        (extra.error ? " · " : "") +
        ["Trạng thái", "Đánh giá AI", "Nhật ký", "Thông báo"][i] +
        ": " +
        errorText(r.reason);
    }
  });
  if (["monitor", "audit", "notifications"].includes(state.page)) render();
  if (state.page === "review") await loadReview();
}
const at = (value) => {
  const d = dateOf(value);
  return isNaN(d) ? "—" : d.toLocaleString("vi-VN");
};
function backendNotice() {
  return extra.error
    ? `<div class="inline-notice">${e(extra.error)}<p>Kiểm tra admin-config.js và chạy backend quản trị đi kèm.</p></div>`
    : "";
}
function monitor() {
  const s = extra.status;
  const records = activeEvaluationRecords();
  const bundleId = analysisBundleId || records[0]?.jobId || "";
  return `${backendNotice()}${evaluationReadMeta?.truncated ? '<div class="inline-notice">Kết quả nằm trong phạm vi tải giới hạn. Dùng mã lần chạy để đọc đúng ba bản ghi.</div>' : ""}${analysisControls()}<div class="hero"><div><span class="eyebrow">SYSTEM HEALTH</span><h3>Theo dõi hệ thống & mô hình</h3><p>Trạng thái kết nối thực tế và kết quả đánh giá được lưu từ các lần thực nghiệm.</p></div><button class="primary" id="checkServices">Kiểm tra lại</button></div><div class="stats"><div class="card"><small>ADMIN API</small><strong>${s ? "Đã kết nối" : "Chưa kết nối"}</strong><span>${s ? e(at(s.checkedAt)) : "Chưa kiểm tra thành công"}</span></div><div class="card"><small>FIRESTORE</small><strong>${s?.firestore === "ok" ? "Hoạt động" : "Chưa xác định"}</strong><span>Kiểm tra bằng một lần đọc thật</span></div><div class="card"><small>BẢN GHI AI / CHẨN ĐOÁN</small><strong>${extra.evaluations.length}</strong><span>Tối đa 100 kết quả phù hợp trong 500 bản gần nhất</span></div><div class="card"><small>PHẠM VI DỮ LIỆU</small><strong>${state.complete ? "Đã tải đủ" : "Một phần"}</strong><span>Theo giới hạn của lần tải hiện tại</span></div></div><div class="section-row"><div><h3>Kết quả cùng một lần chạy</h3><p class="muted">${analysisSelection.uid ? e(analysisSelection.month) + " · " + e(bundleId || "Chưa có lần chạy") : "Chọn người dùng để xem kết quả."}</p></div><div class="toolbar"><button id="exportModelBundle" class="secondary" ${!bundleId ? "disabled" : ""}>Xuất tổng hợp CSV</button><button class="secondary" data-page="review">Gán nhãn & kiểm chứng bất thường →</button></div></div><div class="model-grid">${[
    "LSTM",
    "K-Means",
    "Isolation Forest",
  ]
    .map((name) => {
      const entries = records.filter(
        (v) => v.model === name && v.jobId === bundleId,
      );
      const v = entries[0];
      return `<section class="card"><span class="model-label">${e(name)}</span><h3>${v ? recordStatus(v) : "Chưa có bản ghi"}</h3>${
        v
          ? `<p class="muted">${e(v.dataset || "Chưa ghi tập dữ liệu")} · ${e(at(v.createdAt))}</p><div class="metric-list">${
              Object.entries(v.metrics || {})
                .map(
                  ([k, val]) =>
                    `<div><span>${e(metricLabel(k))}</span><b>${e(metricValue(k, val))}</b></div>`,
                )
                .join("") || empty("Chưa ghi chỉ số đánh giá.")
            }</div><p class="muted">${e(v.notes || "")}</p>${expandedModelDetails(v)}`
          : empty(
              "Chọn người dùng/tháng và chạy phân tích trên admin. Mỗi thẻ chỉ hiển thị kết quả của cùng một mã lần chạy.",
            )
      }</section>`;
    })
    .join(
      "",
    )}</div><section class="card"><h3>Lịch sử phân tích và đánh giá</h3>${table(
    ["Mô hình", "Tập dữ liệu", "Thời điểm", "Chỉ số"],
    extra.evaluations.map(
      (v) =>
        `<tr><td>${e(v.model)}</td><td>${e(v.dataset)}</td><td>${e(at(v.createdAt))}</td><td>${e(
          Object.entries(v.metrics || {})
            .map(([k, v]) => k + ": " + v)
            .join(" · "),
        )}</td></tr>`,
    ),
  )}</section>`;
}
function pushStatus(p) {
  if (!p) return "Thông báo cũ: chưa gửi FCM";
  const label = {sending:"Đang gửi / chưa có kết quả", no_devices:"Không có token thiết bị", accepted:"FCM đã chấp nhận", partial:"Gửi một phần", failed:"FCM từ chối", unknown:"Chưa xác định kết quả", legacy:"Thông báo cũ"}[p.status] || p.status;
  return `${label} · ${p.accepted ?? "—"} thành công / ${p.failed ?? "—"} lỗi / ${p.unknown ?? "—"} chưa rõ · ${p.usersWithoutToken ?? "—"} người thiếu token` + (Object.keys(p.errors || {}).length ? " · " + Object.keys(p.errors).join(", ") : "");
}
function notifications() {
  return `${backendNotice()}<div class="hero"><div><span class="eyebrow">COMMUNICATIONS</span><h3>Thông báo từ LuxFinance</h3><p>Gửi vào hộp thông báo trong ứng dụng. Xem lại nội dung và người nhận trước khi gửi.</p></div><button class="primary" id="composeNotification">+ Soạn thông báo</button></div><section class="card"><h3>Lịch sử gửi</h3>${table(
    ["Tiêu đề", "Người nhận", "Người gửi", "Thời gian", "Trạng thái"],
    extra.campaigns.map(
      (v) =>
        `<tr><td><b>${e(v.title)}</b><small>${e(v.body)}</small></td><td>${e(v.recipientCount)}</td><td>${e(v.actorEmail || v.actorUid)}</td><td>${e(at(v.createdAt))}</td><td>${badge("Đã lưu inbox", "green") + `<small>${e(pushStatus(v.push))}</small>`}</td></tr>`,
    ),
  )}<p class="muted">Tối đa 100 đợt gần nhất. FCM chấp nhận không đồng nghĩa điện thoại đã hiển thị hoặc người dùng đã đọc.</p></section>`;
}
function audit() {
  const list = extra.logs.filter(
    (v) =>
      !state.auditSearch ||
      fold([v.action, v.actorEmail, v.actorUid, v.targetId].join(" ")).includes(
        fold(state.auditSearch),
      ),
  );
  const p = paginate(list);
  return `${backendNotice()}<div class="section-row"><div><h3>Lịch sử thao tác quản trị</h3><p class="muted">Tối đa 200 sự kiện gần nhất do backend ghi nhận.</p></div><input id="auditSearch" placeholder="Tìm người thực hiện, thao tác, UID…" value="${e(state.auditSearch || "")}"></div>${table(
    ["Thời điểm", "Người thực hiện", "Thao tác", "Đối tượng", "Chi tiết"],
    p.visible.map(
      (v) =>
        `<tr><td>${e(at(v.createdAt))}</td><td>${e(v.actorEmail || v.actorUid)}</td><td>${e({ profile_update: "Cập nhật hồ sơ", transaction_update: "Sửa ghi chú giao dịch", account_status: "Đổi trạng thái tài khoản", session_revoke: "Thu hồi phiên", budget_update: "Cập nhật ngân sách", notification_send: "Gửi thông báo", ai_analysis_run: "Chạy phân tích AI", anomaly_label: "Gán nhãn kiểm chứng", anomaly_report: "Lập báo cáo kiểm chứng" }[v.action] || v.action)}</td><td><code>${e(v.targetId)}</code></td><td>${e(JSON.stringify(v.details || {}))}</td></tr>`,
    ),
  )}${p.controls}`;
}
function bindExtras() {
  bindReview();
  $("#exportModelBundle")?.addEventListener("click", exportModelBundle);
  document.querySelectorAll("[data-open-review]").forEach(
    (button) =>
      (button.onclick = () => {
        reviewState.runId = button.dataset.openReview;
        reviewState.pinRun = true;
        reviewState.cursor = null;
        reviewState.history = [];
        navigate("review");
      }),
  );
  $("#loadBundle")?.addEventListener("click", () => {
    const value = $("#bundleLookup").value.trim();
    if (
      value &&
      !/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(
        value,
      )
    ) {
      toast("Mã lần chạy phải là UUID.");
      return;
    }
    analysisBundleId = value;
    loadExtras();
  });
  $("#analysisUid")?.addEventListener("change", (event) => {
    analysisSelection.uid = event.target.value;
    analysisBundleId = "";
    render();
    loadExtras();
  });
  $("#analysisMonth")?.addEventListener("change", (event) => {
    analysisSelection.month = event.target.value;
    analysisBundleId = "";
    render();
    loadExtras();
  });
  $("#runAnalysis")?.addEventListener("click", startAnalysis);
  $("#resumeAnalysis")?.addEventListener("click", () =>
    pollAnalysis(analysisJob.id, epoch),
  );
  $("#checkServices")?.addEventListener("click", async (event) => {
    event.target.disabled = true;
    await loadExtras();
  });
  $("#composeNotification")?.addEventListener("click", composeNotification);
  $("#auditSearch")?.addEventListener("input", (event) => {
    state.auditSearch = event.target.value;
    state.pageNumber = 1;
    render("auditSearch");
  });
}
async function loadAccount(uid, dialogTicket, ticket) {
  try {
    const u = await api("/users/" + encodeURIComponent(uid));
    if (ticket !== epoch || dialogTicket !== modalSequence || !$("#modal").open)
      return;
    $("#accountArea").innerHTML =
      `<h3>Tài khoản đăng nhập</h3><div class="detail-grid"><div><small>Email Authentication</small><b>${e(u.email || "—")}</b></div><div><small>Xác minh email</small>${badge(u.emailVerified ? "Đã xác minh" : "Chưa xác minh", u.emailVerified ? "green" : "orange")}</div><div><small>Trạng thái</small>${badge(u.disabled ? "Đã khóa" : "Đang hoạt động", u.disabled ? "orange" : "green")}</div><div><small>Đăng nhập gần nhất</small><b>${e(u.lastSignInTime || "—")}</b></div></div><button class="secondary" id="toggleAccount" ${u.isAdmin || uid === auth.currentUser.uid ? "disabled" : ""}>${u.disabled ? "Mở khóa tài khoản" : "Khóa tài khoản"}</button><p class="muted">Khóa/mở khóa qua Firebase Authentication. Tài khoản quản trị được bảo vệ khỏi thao tác này.</p>`;
    $("#toggleAccount").onclick = () => {
      modal(
        u.disabled ? "Mở khóa tài khoản" : "Khóa tài khoản",
        `<form id="statusForm"><p>${u.disabled ? "Cho phép" : "Chặn"} đăng nhập tài khoản <b>${e(u.email || uid)}</b>?</p><p class="form-error error" role="alert"></p><button type="submit" class="primary">Xác nhận ${u.disabled ? "mở khóa" : "khóa"}</button></form>`,
      );
      $("#statusForm").onsubmit = (event) => {
        event.preventDefault();
        saveForm(event.target, () =>
          api("/users/" + encodeURIComponent(uid) + "/status", {
            method: "PATCH",
            body: { disabled: !u.disabled },
          }),
        );
      };
    };
  } catch (err) {
    if (ticket === epoch && dialogTicket === modalSequence && $("#accountArea"))
      $("#accountArea").textContent = errorText(err);
  }
}
function composeNotification() {
  modal(
    "Soạn thông báo",
    `<form id="notificationForm"><label>Tiêu đề<input name="title" required maxlength="150" placeholder="Ví dụ: Cập nhật LuxFinance"></label><label>Nội dung<textarea name="body" required maxlength="3000" rows="5"></textarea></label><label>Người nhận<select name="recipient"><option value="">Chọn người dùng</option><option value="__all">Tất cả hồ sơ đã tải (${state.users.length})</option>${state.users.map((u) => `<option value="${e(u.id)}">${e(u.name || u.id)} — ${e(u.id)}</option>`).join("")}</select></label><p class="muted">Mỗi lần tối đa 200 người nhận. “Tất cả” chỉ gồm hồ sơ đã tải, không đại diện toàn bộ Firebase Authentication.</p><p class="form-error error" role="alert"></p><button class="primary" type="submit">Xem trước</button></form>`,
  );
  $("#notificationForm").onsubmit = (event) => {
    event.preventDefault();
    const f = new FormData(event.target),
      title = String(f.get("title")).trim(),
      body = String(f.get("body")).trim(),
      recipient = f.get("recipient");
    const recipients =
      recipient === "__all"
        ? state.users.map((u) => u.id)
        : recipient
          ? [recipient]
          : [];
    if (!title || !body || !recipients.length || recipients.length > 200) {
      event.target.querySelector(".form-error").textContent =
        "Nhập đủ nội dung và chọn từ 1 đến 200 người nhận.";
      return;
    }
    const id = crypto.randomUUID();
    modal(
      "Xác nhận gửi thông báo",
      `<form id="confirmNotification"><div class="notification-preview"><span class="model-label">LUXFINANCE · THÔNG BÁO</span><h3>${e(title)}</h3><p class="prewrap">${e(body)}</p></div><p>Gửi đến <b>${recipients.length}</b> người dùng.</p><details><summary>Danh sách người nhận</summary><p>${recipients.map((uid) => e(userName(uid)) + " (" + e(uid) + ")").join("<br>")}</p></details><p class="form-error error" role="alert"></p><button class="primary" type="submit">Gửi thông báo</button></form>`,
    );
    $("#confirmNotification").onsubmit = (event) => {
      event.preventDefault();
      saveForm(event.target, () =>
        api("/notifications", {
          method: "POST",
          body: { id, title, body, recipients },
          timeoutMs: 120000,
        }),
      );
    };
  };
}

function recordStatus(record) {
  return (
    {
      evaluated: "Đã có chỉ số đánh giá",
      diagnostic: "Thống kê phát hiện",
      not_ready: "Chưa đủ điều kiện đánh giá",
    }[record.status] || "Kết quả gần nhất"
  );
}
function analysisControls() {
  const locked =
    analysisBusy ||
    ["queued", "running", "unknown"].includes(analysisJob?.status);
  return `<section class="card analysis-panel"><div><h3>Chạy trên dữ liệu thật</h3><p class="muted">LSTM: holdout lịch sử đến cuối tháng đã chọn. K-Means và Isolation Forest: phân tích giao dịch trong tháng. Mỗi lần một người dùng, tối đa 5.000 ID giao dịch.</p></div><div class="toolbar"><label>Người dùng<select id="analysisUid" ${locked ? "disabled" : ""}><option value="">Chọn người dùng</option>${state.users.map((u) => `<option value="${e(u.id)}" ${analysisSelection.uid === u.id ? "selected" : ""}>${e(u.name || u.id)} · ${e(u.id)}</option>`).join("")}</select></label><label>Tháng<input id="analysisMonth" type="month" min="2000-01" max="${localDay(new Date()).slice(0, 7)}" value="${e(analysisSelection.month)}" ${locked ? "disabled" : ""}></label><button id="runAnalysis" class="primary" ${locked ? "disabled" : ""}>${locked ? "Đang phân tích…" : "Chạy phân tích"}</button></div><div class="toolbar bundle-lookup"><label>Mã lần chạy (để trống lấy gần nhất)<input id="bundleLookup" value="${e(analysisBundleId)}" placeholder="UUID từ lịch sử hoặc tác vụ"></label><button id="loadBundle" class="secondary">Đọc kết quả</button></div>${analysisJob ? `<div class="job-progress" role="status"><b>${e({ queued: "Đang chờ", running: "Đang chạy", completed: "Đã hoàn tất", partial: "Có mô hình chạy lỗi", failed: "Lượt phân tích thất bại", interrupted: "Tác vụ bị gián đoạn", unknown: "Chưa xác định trạng thái" }[analysisJob.status] || analysisJob.status)}</b>${(analysisJob.progress || []).map((v) => `<p>${e(v.model)}: ${e(v.status === "failed" ? "Lỗi " + v.error : recordStatus(v))}</p>`).join("")}${analysisJob.error ? `<p class="error">${e(analysisJob.error)}</p>` : ""}${analysisJob.status === "unknown" ? '<button id="resumeAnalysis" class="secondary">Kiểm tra lại trạng thái</button>' : ""}</div>` : ""}</section>`;
}
async function startAnalysis() {
  if (analysisBusy) return;
  const uid = $("#analysisUid").value,
    month = $("#analysisMonth").value;
  if (
    !uid ||
    !/^\d{4}-\d{2}$/.test(month) ||
    month > localDay(new Date()).slice(0, 7)
  ) {
    toast("Chọn người dùng và tháng hiện tại hoặc quá khứ.");
    return;
  }
  analysisSelection = { uid, month };
  analysisBusy = true;
  const ticket = epoch,
    id = crypto.randomUUID(),
    [year, mm] = month.split("-").map(Number);
  analysisJob = { id, status: "queued", progress: [] };
  sessionStorage.setItem("luxfinanceAdminAiJob:" + auth.currentUser.uid, id);
  render();
  try {
    const job = await api("/evaluations/run", {
      method: "POST",
      body: { id, userId: uid, year, month: mm },
      timeoutMs: 60000,
    });
    if (ticket !== epoch) return;
    analysisBusy = false;
    analysisJob = job;
    render();
    pollAnalysis(id, ticket);
  } catch (err) {
    if (ticket !== epoch) return;
    analysisBusy = false;
    // A timeout can occur after the server accepted a job: retain its ID for status lookup.
    analysisJob = {
      id,
      status: err.status && err.status < 500 ? "failed" : "unknown",
      progress: [],
      error: errorText(err),
    };
    render();
  }
}
async function pollAnalysis(id, ticket) {
  clearTimeout(analysisPollTimer);
  try {
    const job = await api("/evaluations/jobs/" + encodeURIComponent(id));
    if (ticket !== epoch) return;
    analysisJob = job;
    if (state.page === "monitor") render();
    if (["queued", "running"].includes(job.status)) {
      analysisPollTimer = setTimeout(() => pollAnalysis(id, ticket), 3000);
    } else {
      sessionStorage.removeItem("luxfinanceAdminAiJob:" + auth.currentUser.uid);
      analysisBundleId = id;
      await loadExtras();
      if (ticket === epoch && state.page === "monitor") render();
    }
  } catch (err) {
    if (ticket !== epoch) return;
    if (err.status === 404)
      sessionStorage.removeItem("luxfinanceAdminAiJob:" + auth.currentUser.uid);
    analysisJob = {
      id,
      status: err.status === 404 ? "failed" : "unknown",
      progress: analysisJob?.progress || [],
      error: errorText(err),
    };
    if (state.page === "monitor") render();
  }
}

function initialReview() {
  return {
    runs: [],
    reports: [],
    runId: "",
    run: null,
    items: [],
    cursor: null,
    next: null,
    history: [],
    reveal: false,
    loading: false,
    error: "",
    pendingReport: null,
  };
}
function percent(value) {
  return typeof value === "number" && Number.isFinite(value)
    ? (value * 100).toFixed(2) + "%"
    : "—";
}
function reportTable(report) {
  return table(
    [
      "Phương pháp",
      "Mẫu đã đánh giá",
      "TP",
      "FP",
      "TN",
      "FN",
      "Precision",
      "Recall",
      "F1",
      "Accuracy",
    ],
    [
      ["Isolation Forest thô", report.rawIsolationForest],
      ["Kết quả hybrid của app", report.hybrid],
    ].map(
      ([name, v]) =>
        `<tr><td>${e(name)}</td><td>${e(v.evaluated)}${v.excludedReviewed ? `<small>${v.excludedReviewed} nhãn chưa có dự đoán hợp lệ</small>` : ""}</td>${["TP", "FP", "TN", "FN"].map((k) => `<td>${e(v[k])}</td>`).join("")}${["precision", "recall", "F1", "accuracy"].map((k) => `<td>${percent(v[k])}</td>`).join("")}</tr>`,
    ),
  );
}
function review() {
  const r = reviewState,
    run = r.run;
  const reports = r.reports.filter((v) => !r.runId || v.runId === r.runId);
  return `<div class="hero"><div><span class="eyebrow">MODEL VERIFICATION</span><h3>Kiểm chứng bất thường bằng nhãn thực tế</h3><p>Gán nhãn theo chứng từ và bối cảnh người dùng. Nhãn chỉ phục vụ đánh giá, không đưa ngược vào mô hình hoặc sửa giao dịch.</p></div><button id="reloadReview" class="secondary" ${r.loading ? "disabled" : ""}>Tải lại</button></div>${r.error ? `<div class="inline-notice error">${e(r.error)}</div>` : ""}<section class="card review-controls"><label>Tập kết quả phân tích<select id="reviewRun" ${r.loading ? "disabled" : ""}><option value="">Chọn tập</option>${r.runs.map((v) => `<option value="${e(v.id)}" ${v.id === r.runId ? "selected" : ""}>${e(userName(v.userId))} · ${v.month}/${v.year} · ${e(at(v.createdAt))} · ${v.targetCount} giao dịch</option>`).join("")}</select></label><label class="check-label"><input id="revealPredictions" type="checkbox" ${r.reveal ? "checked" : ""}>Hiện dự đoán AI (có thể ảnh hưởng việc gán nhãn)</label><p class="muted">Hiển thị tối đa 50 tập gần nhất. Tập cũ chưa có snapshot: vào AI & API chạy lại phân tích một lần.</p></section>${
    !run
      ? empty(
          r.loading
            ? "Đang tải…"
            : "Chưa có tập để gán nhãn. Chạy phân tích AI cho người dùng và tháng cần kiểm tra.",
        )
      : `<div class="stats"><div class="card"><small>GIAO DỊCH TRONG SNAPSHOT</small><strong>${run.targetCount}</strong></div><div class="card"><small>ĐÃ KIỂM CHỨNG</small><strong>${run.reviewedCount}</strong></div><div class="card"><small>BÌNH THƯỜNG</small><strong>${run.normalCount}</strong></div><div class="card"><small>BẤT THƯỜNG</small><strong>${run.anomalyCount}</strong></div></div><div class="inline-notice"><b>${e(run.baselineMode || "Chưa có baseline")}</b><p>${e(run.protocolNote || "")}</p><p>${e(run.message || "")}</p>${run.dataReadiness ? `<p>Tháng chọn: ${run.dataReadiness.targetTransactions} khoản chi · Lịch sử: ${run.dataReadiness.historyTransactions} khoản chi · Tập tham chiếu: ${run.dataReadiness.referenceTransactions}/${run.dataReadiness.minimumReferenceForModel} mẫu tối thiểu để chạy IF. Cần ${run.dataReadiness.minimumHistoricalBaseline} khoản chi lịch sử để dùng baseline các tháng trước.</p>` : ""}${run.scope?.coverage ? `<p>Đã đọc ${e(run.scope.coverage.loaded)} giao dịch · Thiếu document: ${e(run.scope.coverage.missing)} · Xung đột UID: ${e(run.scope.coverage.ownerConflicts)}</p>` : ""}</div><div class="section-row"><h3>Gán nhãn thủ công · phiên bản bộ nhãn ${e(run.labelRevision)}</h3><div class="toolbar"><button id="exportReviewData" class="secondary" ${r.loading ? "disabled" : ""}>Xuất dữ liệu & nhãn CSV</button><button id="createReviewReport" class="primary" ${!run.reviewedCount || r.loading ? "disabled" : ""}>Tính chỉ số kiểm chứng</button></div></div>${table(
          [
            "Ngày",
            "Ghi chú / danh mục",
            "Số tiền",
            "Nhãn kiểm chứng",
            ...(r.reveal ? ["IF thô / Hybrid"] : []),
            "Thao tác",
          ],
          r.items.map(
            (v, i) =>
              `<tr><td>${e(at(v.date))}</td><td><b>${e(v.typeName)}</b><small>${e(v.note || "—")}</small><small>${e(v.transactionId)}</small></td><td>${money(v.money)}</td><td>${badge({ normal: "Bình thường", anomaly: "Bất thường", unreviewed: "Chưa kiểm chứng" }[v.actualLabel] || "Chưa kiểm chứng", v.actualLabel === "anomaly" ? "orange" : v.actualLabel === "normal" ? "green" : "")}<small>${e(v.reason || "")}</small></td>${r.reveal ? `<td>${v.rawIfPrediction === null ? "IF chưa chạy" : v.rawIfPrediction ? "Bất thường" : "Bình thường"} / ${v.hybridPrediction ? "Bất thường" : "Bình thường"}</td>` : ""}<td><button class="secondary" data-label-row="${i}">Gán / sửa nhãn</button></td></tr>`,
          ),
        )}<div class="pagination"><span>${r.items.length} giao dịch trên trang · Bao gồm cả có và không bị cảnh báo</span><div><button id="reviewPrevious" class="secondary" ${!r.history.length || r.loading ? "disabled" : ""}>Trước</button><button id="reviewNext" class="secondary" ${!r.next || r.loading ? "disabled" : ""}>Sau</button></div></div><section class="card"><h3>Báo cáo kiểm chứng đã lưu</h3><p class="muted">Báo cáo giữ phiên bản bộ nhãn lúc tính. “—” là chỉ số không xác định, không thay bằng 0.</p>${reports.map((v) => `<article class="review-report"><div class="section-row"><div><b>${e(at(v.createdAt))}</b><p class="muted">${v.reviewedCount}/${v.targetCount} nhãn · phiên bản ${v.labelRevision} · bình thường ${v.normalCount} / bất thường ${v.anomalyCount}</p></div><button class="secondary" data-report-csv="${e(v.id)}">Xuất báo cáo CSV</button></div>${reportTable(v)}${v.warnings.map((text) => `<p class="muted">• ${e(text)}</p>`).join("")}</article>`).join("") || empty("Chưa có báo cáo. Kiểm chứng giao dịch trước rồi tính chỉ số.")}</section>`
  }`;
}
async function loadReview() {
  const ticket = epoch,
    sequence = ++reviewSequence;
  reviewState.loading = true;
  if (state.page === "review") render();
  try {
    const results = await Promise.all([
      api("/anomaly-review/runs"),
      api("/anomaly-review/reports"),
    ]);
    if (ticket !== epoch || sequence !== reviewSequence) return;
    reviewState.runs = results[0].items;
    reviewState.reports = results[1].items;
    reviewState.error = "";
    if (
      reviewState.pinRun &&
      reviewState.runId &&
      !reviewState.runs.some((v) => v.id === reviewState.runId)
    ) {
      const requested = await api(
        "/anomaly-review/runs/" + encodeURIComponent(reviewState.runId),
      );
      if (ticket !== epoch || sequence !== reviewSequence) return;
      reviewState.runs.unshift(requested);
    }
    if (!reviewState.runs.some((v) => v.id === reviewState.runId)) {
      reviewState.runId = reviewState.runs[0]?.id || "";
      reviewState.cursor = null;
      reviewState.history = [];
    }
    reviewState.loading = false;
    if (reviewState.runId) await loadReviewItems();
    else {
      reviewState.run = null;
      reviewState.items = [];
      if (state.page === "review") render();
    }
  } catch (err) {
    if (ticket === epoch && sequence === reviewSequence) {
      reviewState.loading = false;
      reviewState.error = errorText(err);
      if (state.page === "review") render();
    }
  }
}
async function loadReviewItems() {
  const ticket = epoch,
    sequence = ++reviewSequence,
    r = reviewState;
  r.loading = true;
  if (state.page === "review") render();
  try {
    const result = await api(
      "/anomaly-review/runs/" +
        encodeURIComponent(r.runId) +
        "/items?reveal=" +
        r.reveal +
        (r.cursor ? "&cursor=" + encodeURIComponent(r.cursor) : ""),
    );
    if (ticket !== epoch || sequence !== reviewSequence) return;
    r.run = result.run;
    r.items = result.items;
    r.next = result.nextCursor;
    r.error = "";
    r.loading = false;
    if (state.page === "review") render();
  } catch (err) {
    if (ticket === epoch && sequence === reviewSequence) {
      r.loading = false;
      r.error = errorText(err);
      if (state.page === "review") render();
    }
  }
}
function bindReview() {
  $("#reloadReview")?.addEventListener("click", loadReview);
  $("#reviewRun")?.addEventListener("change", (event) => {
    reviewState.runId = event.target.value;
    reviewState.cursor = null;
    reviewState.history = [];
    reviewState.run = null;
    reviewState.items = [];
    reviewState.pendingReport = null;
    if (reviewState.runId) loadReviewItems();
    else render();
  });
  $("#revealPredictions")?.addEventListener("change", (event) => {
    reviewState.reveal = event.target.checked;
    if (reviewState.runId) loadReviewItems();
    else render();
  });
  $("#reviewNext")?.addEventListener("click", () => {
    reviewState.history.push(reviewState.cursor);
    reviewState.cursor = reviewState.next;
    loadReviewItems();
  });
  $("#reviewPrevious")?.addEventListener("click", () => {
    reviewState.cursor = reviewState.history.pop() || null;
    loadReviewItems();
  });
  document
    .querySelectorAll("[data-label-row]")
    .forEach(
      (button) =>
        (button.onclick = () =>
          openManualLabel(Number(button.dataset.labelRow))),
    );
  $("#createReviewReport")?.addEventListener("click", createManualReport);
  $("#exportReviewData")?.addEventListener("click", exportReviewData);
  document
    .querySelectorAll("[data-report-csv]")
    .forEach(
      (button) =>
        (button.onclick = () => exportReport(button.dataset.reportCsv)),
    );
}
function openManualLabel(index) {
  const row = reviewState.items[index],
    runId = reviewState.runId,
    reveal = reviewState.reveal,
    ticket = epoch;
  if (!row) return;
  modal(
    "Kiểm chứng giao dịch",
    `<form id="manualLabelForm"><div class="detail-grid"><div><small>Giao dịch</small><b>${e(row.note || row.typeName)}</b><p>${e(at(row.date))} · ${money(row.money)}</p></div><div><small>ID snapshot</small><code>${e(row.transactionId)}</code></div></div><p class="muted">Đánh giá theo chứng từ/bối cảnh thực tế và tiêu chí thống nhất. Không mặc định giao dịch số tiền lớn là bất thường.</p><label>Kết luận<select name="actualLabel">${[
      ["unreviewed", "Chưa đủ căn cứ"],
      ["normal", "Bình thường"],
      ["anomaly", "Bất thường"],
    ]
      .map(
        ([value, text]) =>
          `<option value="${value}" ${row.actualLabel === value ? "selected" : ""}>${text}</option>`,
      )
      .join(
        "",
      )}</select></label><label>Căn cứ kiểm chứng<textarea name="reason" rows="4" required maxlength="2000" placeholder="Ví dụ: Đã đối chiếu hóa đơn và người dùng xác nhận…">${e(row.reason || "")}</textarea></label><p class="muted">${reveal ? "Bạn đã bật xem dự đoán; lần gán nhãn này sẽ ghi nhận điều đó." : "Dự đoán đang ẩn trong phiên gán nhãn này."}</p><p class="form-error error" role="alert"></p><button class="primary" type="submit">Lưu nhãn kiểm chứng</button></form>`,
  );
  $("#manualLabelForm").onsubmit = async (event) => {
    event.preventDefault();
    if (busy) return;
    const form = event.target,
      f = new FormData(form),
      button = form.querySelector("[type=submit]");
    busy = true;
    button.disabled = true;
    try {
      await api(
        "/anomaly-review/runs/" + encodeURIComponent(runId) + "/label",
        {
          method: "PATCH",
          body: {
            transactionId: row.transactionId,
            actualLabel: f.get("actualLabel"),
            reason: String(f.get("reason")).trim(),
            expectedVersion: row.labelVersion,
            predictionVisibleAtReview: reveal,
          },
        },
      );
      if (ticket !== epoch) return;
      $("#modal").close();
      toast("Đã lưu nhãn. Dữ liệu giao dịch và mô hình không thay đổi.");
      await loadReview();
    } catch (err) {
      if (ticket === epoch) {
        form.querySelector(".form-error").textContent = errorText(err);
        button.disabled = false;
      }
    } finally {
      busy = false;
    }
  };
}
async function createManualReport() {
  const r = reviewState,
    ticket = epoch;
  if (!r.run || r.loading) return;
  if (
    !r.pendingReport ||
    r.pendingReport.runId !== r.runId ||
    r.pendingReport.revision !== r.run.labelRevision
  )
    r.pendingReport = {
      id: crypto.randomUUID(),
      runId: r.runId,
      revision: r.run.labelRevision,
    };
  const pending = r.pendingReport;
  r.loading = true;
  render();
  try {
    await api(
      "/anomaly-review/runs/" + encodeURIComponent(r.runId) + "/reports",
      {
        method: "POST",
        body: { id: pending.id, expectedRevision: pending.revision },
        timeoutMs: 60000,
      },
    );
    if (ticket !== epoch) return;
    r.loading = false;
    toast("Đã lưu báo cáo theo phiên bản nhãn hiện tại.");
    await loadReview();
  } catch (err) {
    if (ticket === epoch) {
      r.loading = false;
      r.error = errorText(err);
      if (state.page === "review") render();
    }
  }
}
function downloadReviewCsv(rows, filename) {
  const url = URL.createObjectURL(
    new Blob([csv(rows)], { type: "text/csv;charset=utf-8" }),
  );
  const link = document.createElement("a");
  link.href = url;
  link.download = filename;
  link.click();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}
async function exportReviewData() {
  const r = reviewState,
    ticket = epoch,
    runId = r.runId;
  if (!runId || r.loading) return;
  r.loading = true;
  render();
  const rows = [
    [
      "runId",
      "transactionId",
      "money",
      "date",
      "typeName",
      "note",
      "actualLabel",
      "reason",
      "reviewedBy",
      "labelVersion",
    ],
  ];
  try {
    let cursor = null,
      count = 0,
      version = null;
    do {
      const page = await api(
        "/anomaly-review/runs/" +
          encodeURIComponent(runId) +
          "/items?reveal=false" +
          (cursor ? "&cursor=" + encodeURIComponent(cursor) : ""),
      );
      if (ticket !== epoch) return;
      if (version === null) version = page.run.labelRevision;
      if (version !== page.run.labelRevision)
        throw Error("Bộ nhãn thay đổi trong khi xuất; tải lại và thử lại.");
      for (const v of page.items)
        rows.push([
          runId,
          v.transactionId,
          v.money,
          v.date,
          v.typeName,
          v.note,
          v.actualLabel,
          v.reason,
          v.reviewedBy,
          v.labelVersion,
        ]);
      cursor = page.nextCursor;
      if (++count > 101) throw Error("Vượt giới hạn xuất dữ liệu.");
    } while (cursor);
    const latest = await api(
      "/anomaly-review/runs/" + encodeURIComponent(runId),
    );
    if (ticket !== epoch) return;
    if (latest.labelRevision !== version)
      throw Error("Bộ nhãn thay đổi trong khi xuất; tải lại và thử lại.");
    downloadReviewCsv(rows, "LuxFinance_labels_" + runId + ".csv");
  } catch (err) {
    if (ticket === epoch) r.error = errorText(err);
  } finally {
    if (ticket === epoch) {
      r.loading = false;
      if (state.page === "review") render();
    }
  }
}
function exportReport(id) {
  const report = reviewState.reports.find((v) => v.id === id);
  if (!report) return;
  const rows = [
    [
      "reportId",
      "runId",
      "labelRevision",
      "method",
      "evaluated",
      "TP",
      "FP",
      "TN",
      "FN",
      "precision_0_1",
      "recall_0_1",
      "F1_0_1",
      "accuracy_0_1",
      "reviewedCount",
      "targetCount",
      "baselineMode",
      "warnings",
    ],
  ];
  for (const [name, v] of [
    ["raw_isolation_forest", report.rawIsolationForest],
    ["hybrid", report.hybrid],
  ])
    rows.push([
      id,
      report.runId,
      report.labelRevision,
      name,
      v.evaluated,
      v.TP,
      v.FP,
      v.TN,
      v.FN,
      v.precision ?? "",
      v.recall ?? "",
      v.F1 ?? "",
      v.accuracy ?? "",
      report.reviewedCount,
      report.targetCount,
      report.baselineMode,
      report.warnings.join(" | "),
    ]);
  downloadReviewCsv(rows, "LuxFinance_verification_" + id + ".csv");
}

function metricLabel(key) {
  return (
    {
      MAE_LSTM_VND: "MAE LSTM trên holdout (₫)",
      MAE_baseline_VND: "MAE baseline cùng holdout (₫)",
      validationSamples: "Số mẫu holdout",
      validationHorizonDays: "Horizon mỗi cửa sổ (ngày)",
      K: "Số cụm K",
      sampleSize: "Số giao dịch",
      featureCount: "Số đặc trưng",
      Silhouette: "Silhouette · cao hơn tốt hơn",
      DaviesBouldin: "Davies–Bouldin · thấp hơn tốt hơn",
      CalinskiHarabasz: "Calinski–Harabasz · cao hơn tốt hơn",
      WithinClusterSSE: "SSE nội cụm trên dữ liệu chuẩn hóa",
      contamination: "Contamination (tham số)",
      targetTransactions: "Giao dịch trong tháng",
      hybridDetected: "Bất thường hybrid",
      isolationForestTriggered: "IF sau quy tắc định kỳ",
      ruleTriggered: "Quy tắc kích hoạt",
      historyTransactionsUsed: "Giao dịch lịch sử dùng tham chiếu",
      hybridAnomalyRatePercent: "Tỷ lệ bất thường hybrid (%)",
    }[key] || key
  );
}
function metricValue(key, value) {
  if (typeof value !== "number") return value;
  if (key.endsWith("_VND")) return fmt(Math.round(value));
  return Number(value.toFixed(5));
}
function expandedModelDetails(record) {
  const details = record.details || {};
  if (record.model === "LSTM") {
    if (!details.readiness)
      return '<p class="muted">Bản ghi cũ chưa có chẩn đoán số ngày. Chạy lại phân tích trên admin để lấy chi tiết.</p>';
    return `<div class="model-details"><h4>Điều kiện LSTM theo engine hiện tại</h4><p class="muted">${e(details.firstDate || "Chưa có ngày đầu")} → ${e(details.lastDate || "Chưa có ngày cuối")} · Chuỗi ${e(details.historyDays)} ngày · Cửa sổ đầu vào ${e(details.sequenceLength)} ngày</p>${details.readiness.map((v) => `<div class="readiness-row"><span>${v.met ? "✓" : "○"} ${e(v.label)}</span><b>${v.actual !== undefined ? e(v.actual) + " / " + e(v.required) : v.met ? "Có" : "Chưa có"}</b>${v.missing ? `<small>Còn thiếu ${e(v.missing)}</small>` : ""}</div>`).join("")}<p class="muted">${e(details.note || "")}</p><h4>Backtest baseline riêng · ${e(details.baselineSamples)} mẫu</h4>${
      Object.entries(details.baselineMetrics || {}).length
        ? table(
            ["Chỉ số baseline", "Giá trị"],
            Object.entries(details.baselineMetrics).map(
              ([k, v]) =>
                `<tr><td>${e({ MAE_VND: "MAE (₫)", RMSE_VND: "RMSE (₫)", WMAPE_percent: "WMAPE (%)" }[k] || k)}</td><td>${e(metricValue(k, v))}</td></tr>`,
            ),
          )
        : empty("Chưa đủ ít nhất 42 ngày cho backtest baseline hiện tại.")
    }<p class="muted">${e(details.baselineMeaning || "")} Không so sánh trực tiếp bộ backtest này với holdout LSTM nếu khác mốc/horizon.</p></div>`;
  }
  if (record.model === "K-Means") {
    if (!details.clusters)
      return '<p class="muted">Chạy lại phân tích admin để lấy đặc điểm từng cụm và chỉ số bổ sung.</p>';
    return `<div class="model-details"><h4>Đặc điểm từng cụm</h4>${table(
      ["Cụm / đặc điểm", "Số GD", "Tỷ trọng", "Bình quân", "Tổng chi"],
      details.clusters.map(
        (v) =>
          `<tr><td><b>${e(v.name || "Cụm " + v.id)}</b><small>${e(
            Object.entries(v.topCategories || {})
              .map(([name, count]) => name + " (" + count + ")")
              .join(", "),
          )}</small></td><td>${e(v.transactionCount)}</td><td>${e(v.percentage)}%</td><td>${money(v.averageAmount)}</td><td>${money(v.totalAmount)}</td></tr>`,
      ),
    )}<p class="muted">${e(details.metricMeaning || "")} SSE phụ thuộc số cụm K; không dùng riêng SSE để kết luận K tối ưu.</p></div>`;
  }
  if (record.model === "Isolation Forest") {
    const report = record.verificationReport;
    return `<div class="model-details"><h4>Kiểm chứng bằng nhãn thực tế</h4>${
      report
        ? `<p class="muted">Báo cáo ${e(at(report.createdAt))} · ${report.reviewedCount}/${report.targetCount} nhãn · phiên bản ${report.labelRevision}</p>${!record.verificationReportIsCurrent ? '<div class="inline-notice">Bộ nhãn đã thay đổi sau báo cáo này. Vào Đánh giá bất thường để tính lại.</div>' : ""}${table(
            ["Chỉ số", "IF thô", "Hybrid"],
            ["precision", "recall", "F1", "accuracy"].map(
              (k) =>
                `<tr><td>${e(k)}</td><td>${percent(report.rawIsolationForest[k])}</td><td>${percent(report.hybrid[k])}</td></tr>`,
            ),
          )}<details><summary>Ma trận và phạm vi đánh giá</summary>${reportTable(report)}${report.warnings.map((v) => `<p class="muted">${e(v)}</p>`).join("")}</details>`
        : '<p class="muted">Chưa có báo cáo nhãn cho đúng snapshot này. Số cảnh báo không phải độ chính xác.</p>'
    }${record.reviewSnapshotId ? `<button class="secondary" data-open-review="${e(record.reviewSnapshotId)}">Gán nhãn / xem báo cáo của lần này</button>` : '<p class="muted">Chạy lại tác vụ admin để tạo snapshot kiểm chứng.</p>'}</div>`;
  }
  return "";
}

function activeEvaluationRecords() {
  const [year, month] = analysisSelection.month.split("-").map(Number);
  return extra.evaluations.filter(
    (v) =>
      v.recordSource !== "app_inference" &&
      v.jobId &&
      v.userId === analysisSelection.uid &&
      v.scope?.year === year &&
      v.scope?.month === month,
  );
}
function exportModelBundle() {
  const records = activeEvaluationRecords(),
    id = analysisBundleId || records[0]?.jobId;
  if (!id) return;
  const rows = [
    [
      "jobId",
      "userId",
      "year",
      "month",
      "model",
      "evaluationKind",
      "metric",
      "value",
      "meaning",
    ],
  ];
  for (const record of records.filter((v) => v.jobId === id)) {
    const add = (metric, value, meaning = record.notes) =>
      rows.push([
        id,
        record.userId,
        record.scope.year,
        record.scope.month,
        record.model,
        record.evaluationKind,
        metric,
        value,
        meaning,
      ]);
    for (const [key, value] of Object.entries(record.metrics || {}))
      add(key, value);
    for (const gate of record.details?.readiness || []) {
      add("readiness." + gate.key + ".met", gate.met, gate.label);
      if (gate.actual !== undefined)
        add("readiness." + gate.key + ".actual", gate.actual, gate.label);
      if (gate.required !== undefined)
        add("readiness." + gate.key + ".required", gate.required, gate.label);
    }
    for (const [key, value] of Object.entries(
      record.details?.baselineMetrics || {},
    ))
      add("baseline_walkforward." + key, value, record.details.baselineMeaning);
    for (const cluster of record.details?.clusters || [])
      for (const key of [
        "transactionCount",
        "percentage",
        "averageAmount",
        "totalAmount",
      ])
        add("cluster." + cluster.id + "." + key, cluster[key], cluster.name);
  }
  downloadReviewCsv(rows, "LuxFinance_models_" + id + ".csv");
}

function freshManagement(){return {accounts:[],token:null,next:null,history:[],search:'',budgetUid:'',budgets:[],system:null,error:'',loading:false,sequence:0,truncated:false};}

async function managementLoad(page,fn){
  const m=management, ticket=epoch, seq=++m.sequence;
  m.loading=true;m.error='';if(state.page===page)render();
  try {const data=await fn();if(ticket!==epoch||m!==management||seq!==m.sequence)return;return data;}
  catch(err){if(ticket===epoch&&m===management&&seq===m.sequence)m.error=errorText(err);}
  finally{if(ticket===epoch&&m===management&&seq===m.sequence){m.loading=false;if(state.page===page)render();}}
}
async function loadAccounts(){const m=management;await managementLoad('accounts',async()=>{const seq=m.sequence;const r=await api('/accounts'+(m.token?'?pageToken='+encodeURIComponent(m.token):''));if(m===management&&seq===m.sequence){m.accounts=r.items;m.next=r.nextPageToken;}});}
async function loadBudgets(){const m=management; if(!m.budgetUid)return;await managementLoad('budgets',async()=>{const seq=m.sequence;const r=await api('/users/'+encodeURIComponent(m.budgetUid)+'/budgets');if(m===management&&seq===m.sequence){m.budgets=r.items;m.truncated=r.truncated;}});}
async function loadSystem(){const m=management;await managementLoad('system',async()=>{const seq=m.sequence;const r=await api('/system');if(m===management&&seq===m.sequence)m.system=r;});}
function managementNotice(){return (management.error?`<p class="inline-notice error">${e(management.error)}</p>`:'')+(management.loading?'<p class="muted" role="status">Đang tải dữ liệu…</p>':'');}
function accounts(){const m=management;const list=m.accounts.filter(u=>fold([u.uid,u.email,u.displayName].join(' ')).includes(fold(m.search)));return `<div class="hero"><div><span class="eyebrow">IDENTITY MANAGEMENT</span><h3>Quản lý tài khoản đăng nhập</h3><p>Danh sách Firebase Authentication độc lập với hồ sơ Firestore. Tìm kiếm trong trang hiện tại.</p></div><button class="secondary" id="reloadAccounts">Tải lại</button></div>${managementNotice()}<div class="toolbar"><input id="accountSearch" placeholder="Email, tên hoặc UID" value="${e(m.search)}"></div>${table(['Tài khoản','UID','Quyền','Trạng thái','Email','Thao tác'],list.map(u=>`<tr><td><b>${e(u.email||'—')}</b><small>${e(u.displayName||'')}</small></td><td><code>${e(u.uid)}</code></td><td>${badge(u.isAdmin?'Admin':'Người dùng')}</td><td>${badge(u.disabled?'Đã khóa':'Hoạt động',u.disabled?'orange':'green')}</td><td>${badge(u.emailVerified?'Đã xác minh':'Chưa xác minh')}</td><td><button class="secondary" data-account="${e(u.uid)}">Quản lý</button></td></tr>`))}<div class="pagination"><span>${list.length} tài khoản trên trang</span><div><button id="accountsPrev" class="secondary" ${!m.history.length||m.loading?'disabled':''}>Trước</button><button id="accountsNext" class="secondary" ${!m.next||m.loading?'disabled':''}>Sau</button></div></div>`;}
function budgets(){const m=management;return `<div class="hero"><div><span class="eyebrow">BUDGET MANAGEMENT</span><h3>Quản lý ngân sách</h3><p>Điều chỉnh hạn mức hoặc bật/tắt ngân sách hiện có. Không thay đổi số dư ví.</p></div></div><section class="card"><label>Người dùng<select id="budgetUser"><option value="">Chọn người dùng</option>${state.users.map(u=>`<option value="${e(u.id)}" ${m.budgetUid===u.id?'selected':''}>${e(u.name||u.id)}</option>`).join('')}</select></label>${managementNotice()}${m.truncated?'<p class="inline-notice">Chỉ hiển thị tối đa 500 ngân sách.</p>':''}${table(['Danh mục','Kỳ','Hạn mức','Trạng thái','Thao tác'],m.budgets.map(b=>`<tr><td>${e(b.typeName||b.categoryId||b.type)}</td><td>${e(b.month)}/${e(b.year)}</td><td>${money(b.limitMoney??b.limit)}</td><td>${badge(b.isActive===false?'Đã tắt':'Hoạt động')}</td><td><button class="secondary" data-budget="${e(b.id)}">Chỉnh sửa</button></td></tr>`))}</section>`;}
function system(){const s=management.system;return `<div class="hero"><div><span class="eyebrow">SYSTEM CONFIGURATION</span><h3>Cấu hình và vận hành</h3><p>Cấu hình chỉ đọc, không hiển thị khóa riêng hay token.</p></div><button id="reloadSystem" class="secondary">Kiểm tra lại</button></div>${managementNotice()}<section class="card">${table(['Thông số','Giá trị'],Object.entries(s||{}).map(([k,v])=>`<tr><td>${e(k)}</td><td>${e(v)}</td></tr>`))}<p class="muted">AI được cấu hình không đồng nghĩa với server AI đang hoạt động. Dùng AI & API để kiểm tra và chạy phân tích.</p></section>`;}
function bindManagement(){const m=management;
  $('#reloadAccounts')?.addEventListener('click',loadAccounts);
  $('#reloadSystem')?.addEventListener('click',loadSystem);
  $('#accountSearch')?.addEventListener('input',ev=>{m.search=ev.target.value;render('accountSearch');});
  $('#accountsNext')?.addEventListener('click',()=>{if(m.next){m.history.push(m.token);m.token=m.next;loadAccounts();}});
  $('#accountsPrev')?.addEventListener('click',()=>{if(m.history.length){m.token=m.history.pop();loadAccounts();}});
  $('#budgetUser')?.addEventListener('change',ev=>{m.sequence++;m.loading=false;m.budgetUid=ev.target.value;m.budgets=[];m.truncated=false;m.error='';render();loadBudgets();});
  document.querySelectorAll('[data-account]').forEach(b=>b.onclick=()=>manageAccount(b.dataset.account));
  document.querySelectorAll('[data-budget]').forEach(b=>b.onclick=()=>manageBudget(b.dataset.budget));
}
function manageAccount(uid){const u=management.accounts.find(x=>x.uid===uid);if(!u)return;const protectedAccount=u.isAdmin||uid===auth.currentUser.uid;
  modal('Quản lý tài khoản',`<p><b>${e(u.email||uid)}</b></p><p class="muted">${e(uid)}</p><p>Ngày tạo: ${e(at(u.createdAt))} · Đăng nhập gần nhất: ${e(at(u.lastSignIn))}</p><div class="toolbar"><button id="accountToggle" class="secondary" ${protectedAccount?'disabled':''}>${u.disabled?'Mở khóa':'Khóa tài khoản'}</button><button id="accountRevoke" class="secondary" ${protectedAccount?'disabled':''}>Thu hồi phiên</button><button id="accountReset" class="secondary" ${!u.email||protectedAccount?'disabled':''}>Gửi email đặt lại mật khẩu</button></div><p class="muted">Tài khoản admin được bảo vệ. Token cũ có thể còn hiệu lực đến khi hết hạn ở dịch vụ không kiểm tra thu hồi.</p>`);
  const confirmAction=(title,fn)=>{modal(title,`<form id="mgConfirm"><p>Xác nhận thao tác với <b>${e(u.email||uid)}</b>?</p><p class="form-error error"></p><button type="submit" class="primary">Xác nhận</button></form>`);$('#mgConfirm').onsubmit=ev=>{ev.preventDefault();saveForm(ev.target,fn);};};
  $('#accountToggle').onclick=()=>confirmAction(u.disabled?'Mở khóa tài khoản':'Khóa tài khoản',()=>api('/users/'+encodeURIComponent(uid)+'/status',{method:'PATCH',body:{disabled:!u.disabled}}));
  $('#accountRevoke').onclick=()=>confirmAction('Thu hồi phiên đăng nhập',()=>api('/users/'+encodeURIComponent(uid)+'/revoke-sessions',{method:'POST'}));
  $('#accountReset').onclick=()=>confirmAction('Gửi email đặt lại mật khẩu',()=>sendPasswordResetEmail(auth,u.email));
}
function manageBudget(id){const b=management.budgets.find(x=>x.id===id),uid=management.budgetUid;if(!b)return;
  modal('Chỉnh sửa ngân sách',`<form id="mgBudget"><p>${e(b.typeName||b.categoryId||b.type)} · ${e(b.month)}/${e(b.year)}</p><label>Hạn mức (VND)<input name="limit" type="number" min="1" max="1000000000000" step="1" required value="${e(b.limitMoney??b.limit)}"></label><label>Trạng thái<select name="active"><option value="yes" ${b.isActive!==false?'selected':''}>Hoạt động</option><option value="no" ${b.isActive===false?'selected':''}>Đã tắt</option></select></label><p class="form-error error"></p><button type="submit" class="primary">Lưu thay đổi</button></form>`);
  $('#mgBudget').onsubmit=ev=>{ev.preventDefault();const f=new FormData(ev.target);saveForm(ev.target,()=>api('/users/'+encodeURIComponent(uid)+'/budgets/'+encodeURIComponent(id),{method:'PATCH',body:{limitMoney:Number(f.get('limit')),isActive:f.get('active')==='yes'}}));};
}
