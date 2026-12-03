/* ===== Helpers ===== */
const $ = (id) => document.getElementById(id);
const clamp = (v, a = 0, b = 1) => Math.min(b, Math.max(a, v));
const fmt = (n) => Math.round(n).toLocaleString();
const esc = (s) => String(s).replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
const load = (k, d) => { try { return JSON.parse(localStorage.getItem(k)) ?? d; } catch { return d; } };
const save = (k, v) => localStorage.setItem(k, JSON.stringify(v));
const showMsg = (t, type = "danger") => { const m = $("msg"); m.textContent = t; m.className = "alert alert-" + type + " py-2"; };
async function hash(s) {
  if (!(window.crypto && crypto.subtle)) return btoa(unescape(encodeURIComponent(s)));
  const b = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(s));
  return [...new Uint8Array(b)].map((x) => x.toString(16).padStart(2, "0")).join("");
}

/* ===== Auth (demo only: stored in this browser) ===== */
if ($("signupForm")) $("signupForm").addEventListener("submit", async (e) => {
  e.preventDefault();
  const name = $("name").value.trim(), email = $("email").value.trim().toLowerCase(), pw = $("password").value;
  if (!name || !/^\S+@\S+\.\S+$/.test(email)) return showMsg("Enter a valid name and email.");
  if (pw.length < 6) return showMsg("Password must be at least 6 characters.");
  const users = load("fw_users", []);
  if (users.some((u) => u.email === email)) return showMsg("That email is already registered.");
  users.push({ name, email, role: $("role").value, pw: await hash(pw) });
  save("fw_users", users);
  showMsg("Account created! Redirecting…", "success");
  setTimeout(() => (location.href = "login.html"), 800);
});
if ($("loginForm")) $("loginForm").addEventListener("submit", async (e) => {
  e.preventDefault();
  const email = $("email").value.trim().toLowerCase(), pw = await hash($("password").value);
  const u = load("fw_users", []).find((x) => x.email === email && x.pw === pw);
  if (!u) return showMsg("Incorrect email or password.");
  save("fw_session", { name: u.name, email: u.email, role: u.role });
  location.href = "dashboard.html";
});

/* ===== State ===== */
const SEED = [
  { id: "riverside", name: "Riverside", pop: 4200, elev: 3, river: 0.2, hist: 9, vuln: 28, x: 100, y: 200 },
  { id: "lowland", name: "Lowland", pop: 3100, elev: 5, river: 0.6, hist: 7, vuln: 24, x: 200, y: 230 },
  { id: "poblacion", name: "Poblacion", pop: 6800, elev: 12, river: 1.0, hist: 5, vuln: 20, x: 210, y: 130 },
  { id: "coastal", name: "Coastal Strip", pop: 2500, elev: 2, river: 1.5, hist: 6, vuln: 26, x: 330, y: 220 },
  { id: "midhill", name: "Mid-Hill", pop: 2900, elev: 28, river: 1.8, hist: 2, vuln: 18, x: 120, y: 90 },
  { id: "upland", name: "Upland", pop: 1800, elev: 55, river: 2.8, hist: 1, vuln: 15, x: 320, y: 70 },
];
const DEFAULT = () => ({ areas: JSON.parse(JSON.stringify(SEED)), reports: [], rain: 120, days: 3,
  stock: { food: 3000, water: 25000, evac: 1200, med: 120, boat: 6 } });
let S = load("fw_state", null) || DEFAULT();
const commit = () => save("fw_state", S);

/* ===== Model ===== */
const W = { rain: 0.35, reports: 0.2, elev: 0.15, hist: 0.15, river: 0.1, vuln: 0.05 };
const RES = ["food", "water", "evac", "med", "boat"];
const RL = { food: "Food packs", water: "Water (L)", evac: "Evac. spaces", med: "Med kits", boat: "Boats" };
const SEV = { Minor: 1, Moderate: 2, Severe: 3 };
const LEVELS = [
  { max: 30, label: "Low", bg: "bg-success", color: "#198754" },
  { max: 55, label: "Moderate", bg: "bg-warning text-dark", color: "#ffc107" },
  { max: 75, label: "High", bg: "bg-orange", color: "#fd7e14" },
  { max: 101, label: "Critical", bg: "bg-danger", color: "#dc3545" },
];
const badge = (l) => `<span class="badge ${l.bg}">${l.label}</span>`;

function assess() {
  return S.areas.map((a) => {
    const reps = S.reports.filter((r) => r.areaId === a.id);
    const sev = reps.reduce((s, r) => s + (SEV[r.severity] || 1), 0);
    const score = 100 * (W.rain * clamp(S.rain / 250) + W.reports * clamp(sev / 20) + W.elev * clamp(1 - a.elev / 40) +
      W.hist * clamp(a.hist / 12) + W.river * clamp(1 - a.river / 3) + W.vuln * clamp(a.vuln / 40));
    const affected = Math.min(a.pop, Math.round(a.pop * Math.pow(score / 100, 1.5) * (1 + a.vuln / 200)));
    const d = S.days;
    const need = { food: Math.ceil(affected / 4.5) * d, water: affected * 3 * d, evac: Math.ceil(affected * 0.6),
      med: Math.ceil(affected / 40), boat: score >= 55 ? Math.ceil(affected / 200) : 0 };
    return { ...a, reps: reps.length, score, level: LEVELS.find((l) => score < l.max), affected, need };
  });
}
function allocate(res) {
  const out = res.map(() => ({}));
  RES.forEach((r) => {
    let left = Math.max(0, +S.stock[r] || 0), open = res.map((_, i) => i).filter((i) => res[i].need[r] > 0);
    const given = res.map(() => 0);
    for (let it = 0; it < 25 && left > 0.5 && open.length; it++) {
      const ws = open.reduce((s, i) => s + res[i].need[r] * res[i].score, 0);
      if (!ws) break;
      let used = 0;
      open.forEach((i) => {
        const add = Math.min((left * res[i].need[r] * res[i].score) / ws, res[i].need[r] - given[i]);
        given[i] += add; used += add;
      });
      left -= used;
      open = open.filter((i) => given[i] < res[i].need[r] - 0.5);
    }
    res.forEach((_, i) => (out[i][r] = Math.floor(given[i] + 0.0001)));
  });
  return out;
}
const coverage = (r, a) => RES.reduce((s, k) => s + (r.need[k] ? a[k] / r.need[k] : 1), 0) / RES.length;
const covColor = (p) => (p >= 80 ? "success" : p >= 50 ? "warning" : "danger");

/* ===== App pages =====
   ALL layout (cards, tables, map, bars, alerts) is written in the HTML files.
   Repeating pieces (table rows, map dots, bars) are <template> blocks in the HTML.
   This code only: checks login, does the math, saves data, and puts text/numbers into those boxes. */
const session = load("fw_session", null);
const page = document.body.dataset.page;

/* clone a <template> from the HTML, and put text into its [data-f="..."] slots */
const clone = (id) => $(id).content.firstElementChild.cloneNode(true);
const put = (root, field, value) => { root.querySelector(`[data-f="${field}"]`).textContent = value; };
const show = (id, on) => $(id).classList.toggle("d-none", !on);

function csv(name, rows) {
  const a = document.createElement("a");
  a.href = URL.createObjectURL(new Blob([rows.map((r) => r.map((c) => `"${String(c).replace(/"/g, '""')}"`).join(",")).join("\n")], { type: "text/csv" }));
  a.download = name; a.click();
}
const PAGES = {};

/* ===== Dashboard ===== */
PAGES.dashboard = () => {
  const draw = () => {
    $("rain").value = S.rain; $("rainVal").textContent = S.rain; $("days").value = S.days;
    const res = assess(), al = allocate(res);
    const tot = res.reduce((s, r) => s + r.affected, 0), hi = res.filter((r) => r.score >= 55);
    const cov = Math.round((res.reduce((s, r, i) => s + coverage(r, al[i]), 0) / (res.length || 1)) * 100);

    show("alertHigh", hi.length > 0); show("alertOk", hi.length === 0);
    $("hiCount").textContent = hi.length; $("hiNames").textContent = hi.map((r) => r.name).join(", ");

    $("kAffected").textContent = fmt(tot);
    $("kHigh").textContent = `${hi.length} / ${res.length}`;
    $("kHouseholds").textContent = fmt(tot / 4.5);
    $("kCoverage").textContent = cov + "%";
    $("kCoverage").className = "fs-4 fw-bold text-" + covColor(cov);

    $("mapDots").replaceChildren(...res.map((r) => {
      const g = clone("tplDot").firstElementChild, rad = 10 + Math.sqrt(r.pop) / 3;
      const c = g.querySelector("circle"), t = g.querySelector("text");
      c.setAttribute("cx", r.x); c.setAttribute("cy", r.y); c.setAttribute("r", rad); c.setAttribute("fill", r.level.color);
      c.querySelector("title").textContent = `${r.name}: risk ${r.score.toFixed(0)}`;
      t.setAttribute("x", r.x); t.setAttribute("y", r.y + rad + 12); t.textContent = r.name;
      return g;
    }));

    $("bars").replaceChildren(...res.map((r) => {
      const b = clone("tplBar");
      put(b, "name", r.name); put(b, "count", `${fmt(r.affected)} of ${fmt(r.pop)}`);
      const f = b.querySelector('[data-f="fill"]');
      f.style.width = (r.affected / (r.pop || 1)) * 100 + "%"; f.style.background = r.level.color;
      return b;
    }));

    $("prio").replaceChildren(...res.slice().sort((a, b) => b.score - a.score).map((r) => {
      const row = clone("tplPrioRow");
      put(row, "name", r.name); put(row, "score", r.score.toFixed(0)); put(row, "reps", r.reps);
      put(row, "affected", fmt(r.affected)); put(row, "elev", r.elev + " m"); put(row, "river", r.river + " km");
      put(row, "level", r.level.label); row.querySelector('[data-f="level"]').className = "badge " + r.level.bg;
      return row;
    }));
  };
  $("rain").oninput = (e) => { S.rain = +e.target.value; commit(); draw(); };
  $("days").oninput = (e) => { S.days = Math.max(1, +e.target.value || 1); commit(); draw(); };
  document.querySelectorAll("[data-p]").forEach((b) => (b.onclick = () => { S.rain = +b.dataset.p; commit(); draw(); }));
  draw();
};

/* ===== Flood reports ===== */
PAGES.reports = () => {
  $("rDate").valueAsDate = new Date();
  const draw = () => {
    $("rArea").replaceChildren(...S.areas.map((a) => new Option(a.name, a.id)));
    const name = (id) => (S.areas.find((a) => a.id === id) || { name: "(deleted)" }).name;
    show("noReports", S.reports.length === 0);
    $("repBody").replaceChildren(...S.reports.slice().sort((a, b) => b.date.localeCompare(a.date)).map((r) => {
      const row = clone("tplRepRow");
      put(row, "date", r.date); put(row, "area", name(r.areaId)); put(row, "depth", r.depth + " cm"); put(row, "note", r.note || "");
      put(row, "sev", r.severity);
      row.querySelector('[data-f="sev"]').className = "badge " + (r.severity === "Severe" ? "bg-danger" : r.severity === "Moderate" ? "bg-warning text-dark" : "bg-secondary");
      row.querySelector("[data-del]").onclick = () => { S.reports = S.reports.filter((x) => x.id !== r.id); commit(); draw(); };
      return row;
    }));
  };
  $("repForm").onsubmit = (e) => {
    e.preventDefault();
    S.reports.push({ id: "r" + Date.now(), areaId: $("rArea").value, date: $("rDate").value, severity: $("rSev").value,
      depth: Math.max(0, +$("rDepth").value || 0), note: $("rNote").value.trim() });
    commit(); $("rNote").value = ""; draw();
  };
  $("clearRep").onclick = () => { if (confirm("Delete all reports?")) { S.reports = []; commit(); draw(); } };
  draw();
};

/* ===== Areas & data ===== */
PAGES.areas = () => {
  const F = { name: "aName", pop: "aPop", elev: "aElev", river: "aRiver", hist: "aHist", vuln: "aVuln" };
  const clear = () => { $("areaForm").reset(); $("aId").value = ""; $("formTitle").textContent = "Add area"; };
  const draw = () => {
    $("areaBody").replaceChildren(...S.areas.map((a) => {
      const row = clone("tplAreaRow");
      put(row, "name", a.name); put(row, "pop", fmt(a.pop)); put(row, "elev", a.elev + " m");
      put(row, "river", a.river + " km"); put(row, "hist", a.hist); put(row, "vuln", a.vuln + "%");
      row.querySelector("[data-edit]").onclick = () => {
        $("aId").value = a.id; Object.entries(F).forEach(([k, id]) => ($(id).value = a[k]));
        $("formTitle").textContent = "Edit area"; scrollTo(0, 0);
      };
      row.querySelector("[data-del]").onclick = () => {
        if (!confirm("Delete this area and its reports?")) return;
        S.areas = S.areas.filter((x) => x.id !== a.id); S.reports = S.reports.filter((r) => r.areaId !== a.id);
        commit(); draw();
      };
      return row;
    }));
  };
  $("areaForm").onsubmit = (e) => {
    e.preventDefault();
    const vals = { name: $("aName").value.trim(), pop: +$("aPop").value, elev: +$("aElev").value, river: +$("aRiver").value, hist: +$("aHist").value, vuln: +$("aVuln").value };
    const id = $("aId").value;
    if (id) Object.assign(S.areas.find((a) => a.id === id), vals);
    else S.areas.push({ id: "a" + Date.now(), x: 40 + Math.random() * 320, y: 40 + Math.random() * 220, ...vals });
    commit(); clear(); draw();
  };
  $("cancelEdit").onclick = clear;
  $("resetData").onclick = () => { if (confirm("Reset everything to sample data?")) { S = DEFAULT(); commit(); clear(); draw(); } };
  draw();
};

/* ===== Allocation plan ===== */
PAGES.plan = () => {
  document.querySelectorAll("[data-s]").forEach((i) => {
    i.value = S.stock[i.dataset.s];
    i.oninput = () => { S.stock[i.dataset.s] = Math.max(0, +i.value || 0); commit(); draw(); };
  });
  let res, al;
  const draw = () => {
    res = assess(); al = allocate(res);
    RES.forEach((r) => {
      const need = res.reduce((s, x) => s + x.need[r], 0), given = al.reduce((s, a) => s + a[r], 0), gap = need - given;
      $("card_" + r).className = "card shadow-sm border-start border-4 border-" + (gap > 0 ? "danger" : "success");
      $("gap_" + r).textContent = gap > 0 ? "Short " + fmt(gap) : "Fully covered";
      $("need_" + r).textContent = "need " + fmt(need);
    });
    $("allocBody").replaceChildren(...res.map((r, i) => {
      const row = clone("tplAllocRow"), p = Math.round(coverage(r, al[i]) * 100);
      put(row, "name", r.name); put(row, "level", r.level.label); row.querySelector('[data-f="level"]').className = "badge " + r.level.bg;
      RES.forEach((k) => { put(row, k + "_a", fmt(al[i][k])); put(row, k + "_n", fmt(r.need[k])); });
      const bar = row.querySelector('[data-f="cov"]');
      bar.style.width = p + "%"; bar.textContent = p + "%"; bar.className = "progress-bar bg-" + covColor(p);
      return row;
    }));
  };
  $("exp").onclick = () => csv("allocation_plan.csv", [["Area", "Risk", "Level", "Affected", ...RES.flatMap((r) => [RL[r] + " allocated", RL[r] + " need"])],
    ...res.map((r, i) => [r.name, r.score.toFixed(0), r.level.label, r.affected, ...RES.flatMap((k) => [al[i][k], r.need[k]])])]);
  draw();
};

/* ===== Boot ===== */
if (page) {
  if (!session) location.href = "login.html";
  else {
    $("userName").textContent = session.name + " · " + session.role;
    $("logoutBtn").onclick = () => { localStorage.removeItem("fw_session"); location.href = "login.html"; };
    PAGES[page]();
  }
}
