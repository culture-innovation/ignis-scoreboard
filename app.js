/* IGNIS 연말대회 실시간 점수판 v1 — 데이터: Supabase(ignis_2026_matches · ignis_2026_players) */
(() => {
  "use strict";
  const KEY = "ignis2026";
  const TEAM = { R: "루돌프", S: "산타" };
  const ROUNDS = [
    { n: 1, time: "10:10 – 10:40" }, { n: 2, time: "10:40 – 11:10" }, { n: 3, time: "11:10 – 11:40" },
    { n: 4, time: "11:50 – 12:20" }, { n: 5, time: "12:20 – 12:50" }, { n: 6, time: "12:50 – 13:20" },
  ];
  const TOTAL = 24;
  const $ = (id) => document.getElementById(id);
  const el = (tag, cls, text) => {
    const e = document.createElement(tag);
    if (cls) e.className = cls;
    if (text !== undefined && text !== null) e.textContent = String(text);
    return e;
  };

  const cfg = window.IGNIS_CONFIG || {};
  if (!cfg.url || !cfg.key || cfg.key === "API_KEY_SAMPLE" || !window.supabase) {
    $("view-rounds").append(el("p", "note-row", "설정(config.js)이 없어 점수를 불러올 수 없습니다."));
    return;
  }
  const sb = window.supabase.createClient(cfg.url, cfg.key, { auth: { persistSession: false } });

  const state = { matches: new Map(), players: [], tab: null, open: null, pick: { r: null, s: null }, dirty: false, me: null };
  const isStaff = () => state.me && state.me.role === "staff";

  /* ---------- 로그인: 일반 회원(보기) · 운영진(입력) — 확인은 서버 함수에서 ---------- */
  function loadSession() {
    try { return JSON.parse(localStorage.getItem(`${KEY}.session`) || "null"); } catch (e) { return null; }
  }
  function saveSession(s) {
    try { if (s) localStorage.setItem(`${KEY}.session`, JSON.stringify(s)); else localStorage.removeItem(`${KEY}.session`); } catch (e) { /* 무시 */ }
  }
  function showLogin(msg) {
    $("login").hidden = false;
    $("loginMsg").textContent = msg || "";
    $("me").hidden = true;
  }
  function setMe(s) {
    state.me = s;
    saveSession(s);
    $("login").hidden = true;
    const me = $("me");
    me.textContent = "";
    me.append(el("b", "", s.name));
    if (s.role === "staff") me.append(el("span", "tag", "운영진"));
    me.append(document.createTextNode(" · 로그아웃"));
    me.hidden = false;
    render();
  }
  function loginError(error) {
    return String(error && error.message).includes("locked")
      ? "여러 번 틀려서 잠시 막혔습니다. 10분 뒤 다시 해 주세요."
      : "연결에 실패했습니다. 인터넷 연결을 확인해 주세요.";
  }
  $("loginForm").onsubmit = async (e) => {
    e.preventDefault();
    const name = $("loginName").value.trim();
    const pin = $("loginPin").value.trim();
    $("loginBtn").disabled = true;
    const { data, error } = await sb.rpc("ignis_2026_login", { p_name: name, p_pin: pin });
    $("loginBtn").disabled = false;
    if (error) { $("loginMsg").textContent = loginError(error); return; }
    if (!data) { $("loginMsg").textContent = "이름 또는 비밀번호가 맞지 않습니다."; $("loginPin").value = ""; return; }
    $("loginPin").value = "";
    setMe({ name, pin, role: data });
  };
  $("me").onclick = () => { closeSheet(); state.me = null; saveSession(null); $("loginName").value = ""; showLogin(); render(); };
  async function restoreSession() {
    const s = loadSession();
    if (!s || !s.name || !s.pin) { showLogin(); return; }
    setMe(s);                                   // 화면은 바로 보여 주고
    const { data, error } = await sb.rpc("ignis_2026_login", { p_name: s.name, p_pin: s.pin });
    if (error) return;                          // 오프라인이면 그대로 둠
    if (!data) { state.me = null; saveSession(null); showLogin("비밀번호가 바뀌었습니다. 다시 로그인해 주세요."); render(); }
    else if (data !== s.role) setMe({ ...s, role: data });
  }

  /* ---------- 계산 ---------- */
  const done = (m) => m.r_score !== null && m.s_score !== null;
  const result = (m) => (!done(m) ? "" : m.r_score > m.s_score ? "R" : m.r_score < m.s_score ? "S" : "D");
  function totals() {
    let rp = 0, sp = 0, rg = 0, sg = 0, n = 0;
    for (const m of state.matches.values()) {
      if (!done(m)) continue;
      n++; rg += m.r_score; sg += m.s_score;
      const res = result(m);
      if (res === "R") { rp += 3; sp -= 1; } else if (res === "S") { sp += 3; rp -= 1; } else { rp += 1; sp += 1; }
    }
    return { rp, sp, rg, sg, n };
  }

  /* ---------- 그리기 ---------- */
  function renderTop() {
    const t = totals();
    $("rPts").textContent = t.rp; $("sPts").textContent = t.sp;
    $("rGames").textContent = t.rg; $("sGames").textContent = t.sg;
    $("progress").textContent = `${t.n} / ${TOTAL}경기`;
    const st = $("status");
    st.className = "status";
    if (t.n === 0) st.textContent = "결과 입력 전";
    else if (t.rp === t.sp) st.textContent = "승점 동률";
    else {
      const w = t.rp > t.sp ? "R" : "S";
      st.textContent = `${TEAM[w]} ${t.n < TOTAL ? "우세" : "승리"}`;
      st.classList.add(w.toLowerCase());
    }
  }

  function renderTabs() {
    const nav = $("tabs");
    nav.textContent = "";
    for (const r of ROUNDS) {
      const ms = [...state.matches.values()].filter((m) => m.round === r.n);
      const k = ms.filter(done).length;
      const b = el("button", "", `${r.n}R`);
      b.type = "button";
      b.append(el("span", "n", `${k}/${ms.length || 4}`));
      if (ms.length && k === ms.length) b.classList.add("done");
      if (state.tab === `r${r.n}`) b.classList.add("on");
      b.onclick = () => setTab(`r${r.n}`);
      nav.append(b);
    }
    const p = el("button", "", "개인 기록");
    p.type = "button";
    if (state.tab === "players") p.classList.add("on");
    p.onclick = () => setTab("players");
    nav.append(p);
  }

  function renderRound() {
    const view = $("view-rounds");
    view.textContent = "";
    const n = Number(state.tab.slice(1));
    const r = ROUNDS[n - 1];
    const ms = [...state.matches.values()].filter((m) => m.round === n).sort((a, b) => a.court - b.court);
    const head = el("div", "round-head");
    head.append(el("h2", "", `${n}R`), el("span", "", r.time), el("span", "cnt", `${ms.filter(done).length} / ${ms.length} 입력`));
    view.append(head);
    if (n === 4) view.append(el("p", "note-row", "인터미션 11:40 – 11:50"));
    for (const m of ms) view.append(matchCard(m));
    if (n === 3) view.append(el("p", "note-row", "다음: 인터미션 11:40 – 11:50"));
  }

  function matchCard(m) {
    const staff = isStaff();
    const card = el(staff ? "button" : "div", "match");
    if (staff) card.type = "button";
    const top = el("div", "m-top");
    top.append(el("span", "court", `${m.court}코트`), el("span", "ev", m.event));
    if (done(m) && m.updated_by) top.append(el("span", "by", `입력 ${m.updated_by}`));
    const res = result(m);
    const label = { R: `${TEAM.R} 승`, S: `${TEAM.S} 승`, D: "무승부", "": staff ? "점수 입력" : "결과 전" }[res];
    top.append(el("span", `res ${res ? res.toLowerCase() : "e"}`, label));
    const body = el("div", "m-body");
    const pr = el("div", "pair r"); pr.append(el("small", "", TEAM.R), el("span", "", `${m.r1} · ${m.r2}`));
    const ps = el("div", "pair s"); ps.append(el("small", "", TEAM.S), el("span", "", `${m.s1} · ${m.s2}`));
    const pts = el("div", "pts");
    const br = el("b", "r", done(m) ? m.r_score : "–");
    const bs = el("b", "s", done(m) ? m.s_score : "–");
    if (!done(m)) { br.classList.add("empty"); bs.classList.add("empty"); }
    if (res === "S") br.classList.add("lose");
    if (res === "R") bs.classList.add("lose");
    pts.append(br, el("i", "", ":"), bs);
    body.append(pr, pts, ps);
    card.append(top, body);
    if (staff) card.onclick = () => openSheet(m.id);
    return card;
  }

  function renderPlayers() {
    const view = $("view-players");
    view.textContent = "";
    const stat = new Map(state.players.map((p) => [p.name, { 남복: 0, 여복: 0, 혼복: 0, w: 0, d: 0, l: 0, diff: 0 }]));
    for (const m of state.matches.values()) {
      const res = result(m);
      for (const [side, names] of [["R", [m.r1, m.r2]], ["S", [m.s1, m.s2]]]) {
        for (const nm of names) {
          const s = stat.get(nm);
          if (!s) continue;
          s[m.event]++;
          if (!res) continue;
          if (res === "D") s.d++; else if (res === side) s.w++; else s.l++;
          s.diff += side === "R" ? m.r_score - m.s_score : m.s_score - m.r_score;
        }
      }
    }
    for (const team of ["R", "S"]) {
      const box = el("div", `ptable ${team.toLowerCase()}`);
      const tb = el("table");
      const hr = el("tr");
      hr.append(el("th", "t", TEAM[team]));
      for (const h of ["남복", "여복", "혼복", "출전", "승", "무", "패", "득실"]) hr.append(el("th", "", h));
      const thead = el("thead"); thead.append(hr); tb.append(thead);
      const body = el("tbody");
      const list = state.players.filter((p) => p.team === team);
      list.forEach((p, i) => {
        const s = stat.get(p.name);
        const tr = el("tr");
        if (p.gender === "M" && list[i + 1] && list[i + 1].gender === "W") tr.classList.add("gsep");
        const nm = el("td", "nm", p.name);
        nm.append(p.captain ? el("small", "cap", "팀장") : el("small", "", p.gender === "M" ? "남" : "여"));
        tr.append(nm);
        for (const k of ["남복", "여복", "혼복"]) tr.append(el("td", s[k] ? "" : "z", s[k] || "·"));
        tr.append(el("td", "", s.남복 + s.여복 + s.혼복));
        tr.append(el("td", "w", s.w), el("td", "", s.d), el("td", "", s.l));
        tr.append(el("td", "", s.diff > 0 ? `+${s.diff}` : s.diff));
        body.append(tr);
      });
      tb.append(body);
      box.append(tb);
      view.append(box);
    }
  }

  function render() {
    if (!state.matches.size) return;
    renderTop();
    renderTabs();
    const isP = state.tab === "players";
    $("view-rounds").hidden = isP;
    $("view-players").hidden = !isP;
    if (isP) renderPlayers(); else renderRound();
  }

  function setTab(t) {
    state.tab = t;
    try { history.replaceState(null, "", `#${t}`); } catch (e) { /* 무시 */ }
    render();
    window.scrollTo({ top: 0 });
  }

  function defaultTab() {
    const h = location.hash.slice(1);
    if (h === "players" || /^r[1-6]$/.test(h)) return h;
    for (const r of ROUNDS) {
      const ms = [...state.matches.values()].filter((m) => m.round === r.n);
      if (ms.some((m) => !done(m))) return `r${r.n}`;
    }
    return "r6";
  }

  /* ---------- 점수 입력 시트 ---------- */
  function openSheet(id) {
    if (!isStaff()) return;
    const m = state.matches.get(id);
    state.open = id; state.dirty = false;
    state.pick = { r: m.r_score, s: m.s_score };
    $("sheetTitle").textContent = `${m.round}R · ${m.court}코트 · ${m.event}`;
    $("pickRName").textContent = `${TEAM.R}  ${m.r1} · ${m.r2}`;
    $("pickSName").textContent = `${TEAM.S}  ${m.s1} · ${m.s2}`;
    drawChips();
    $("sheet").hidden = false;
  }
  function closeSheet() { $("sheet").hidden = true; state.open = null; }

  function drawChips(remoteNote) {
    for (const side of ["r", "s"]) {
      const box = $(side === "r" ? "pickR" : "pickS");
      box.textContent = "";
      for (let v = 0; v <= 8; v++) {
        const b = el("button", state.pick[side] === v ? "on" : "", v);
        b.type = "button";
        b.onclick = () => {
          state.pick[side] = v;
          const other = side === "r" ? "s" : "r";
          if (state.pick[other] === null) state.pick[other] = 8 - v;   // 8게임 합산: 반대편 자동 채움
          state.dirty = true;
          drawChips();
        };
        box.append(b);
      }
    }
    const { r, s } = state.pick;
    const hint = $("pickHint");
    hint.className = "hint";
    if (remoteNote) { hint.textContent = remoteNote; hint.classList.add("warn"); }
    else if (r === null || s === null) hint.textContent = "양 팀 게임 수를 고르세요";
    else if (r + s !== 8) { hint.textContent = `합계 ${r + s}게임 · 시간 제한으로 끝난 경기만 이렇게 입력`; hint.classList.add("warn"); }
    else hint.textContent = r === s ? "무승부" : `${r > s ? TEAM.R : TEAM.S} 승`;
    $("btnSave").disabled = r === null || s === null;
  }

  async function save(r, s) {
    const id = state.open;
    $("btnSave").disabled = true;
    const { data, error } = await sb.rpc("ignis_2026_set_score", {
      p_name: state.me.name, p_pin: state.me.pin, p_id: id, p_r: r, p_s: s,
    });
    if (error || !data || !data.id) {
      const msg = String(error && error.message);
      if (msg.includes("not_staff")) {
        closeSheet(); state.me = null; saveSession(null);
        showLogin("운영진 비밀번호로 다시 로그인해 주세요."); render();
        return;
      }
      toast(msg.includes("locked") ? "여러 번 틀려서 잠시 막혔습니다. 10분 뒤 다시 해 주세요."
        : "저장하지 못했습니다. 인터넷 연결을 확인하고 다시 눌러 주세요.", true);
      $("btnSave").disabled = false;
      return;
    }
    merge(data);
    closeSheet();
    render();
    toast(r === null ? "점수를 지웠습니다" : "저장했습니다");
  }

  $("btnSave").onclick = () => save(state.pick.r, state.pick.s);
  $("btnClear").onclick = () => save(null, null);
  $("sheetClose").onclick = closeSheet;
  $("sheet").onclick = (e) => { if (e.target === $("sheet")) closeSheet(); };

  let toastTimer;
  function toast(msg, err) {
    const t = $("toast");
    t.textContent = msg; t.className = err ? "toast err" : "toast"; t.hidden = false;
    clearTimeout(toastTimer);
    toastTimer = setTimeout(() => { t.hidden = true; }, err ? 4000 : 1800);
  }

  /* ---------- 데이터 ---------- */
  function merge(row) {
    const prev = state.matches.get(row.id);
    state.matches.set(row.id, row);
    if (state.open === row.id && prev && (prev.r_score !== row.r_score || prev.s_score !== row.s_score)) {
      if (!state.dirty) { state.pick = { r: row.r_score, s: row.s_score }; }
      drawChips("다른 사람이 방금 이 경기 점수를 바꿨습니다");
    }
  }

  async function loadAll() {
    const [m, p] = await Promise.all([
      sb.from("ignis_2026_matches").select("*").order("id"),
      state.players.length ? Promise.resolve({ data: state.players }) : sb.from("ignis_2026_players").select("*").order("sort"),
    ]);
    if (m.error || p.error) { setLive("off", "연결 끊김"); return false; }
    for (const row of m.data) merge(row);
    state.players = p.data;
    if (!state.tab) state.tab = defaultTab();
    render();
    return true;
  }

  function setLive(cls, text) {
    const l = $("live");
    l.className = `live ${cls}`;
    l.querySelector("span").textContent = text;
  }

  function subscribe() {
    sb.channel("ignis-2026")
      .on("postgres_changes", { event: "UPDATE", schema: "public", table: "ignis_2026_matches" }, (payload) => {
        merge(payload.new);
        render();
      })
      .subscribe((status) => {
        if (status === "SUBSCRIBED") { setLive("on", "실시간"); loadAll(); }   // 끊겼던 동안 바뀐 점수 다시 받기
        else if (status === "CHANNEL_ERROR" || status === "TIMED_OUT" || status === "CLOSED") setLive("off", "다시 연결 중");
      });
  }

  // 폰 화면이 꺼졌다 켜지면 최신 점수 다시 받기 + 30초마다 확인(실시간 연결이 끊긴 경우 대비)
  document.addEventListener("visibilitychange", () => { if (document.visibilityState === "visible") loadAll(); });
  window.addEventListener("online", loadAll);
  setInterval(() => { if (document.visibilityState === "visible") loadAll(); }, 30000);

  restoreSession();
  loadAll().then(subscribe);

  /* ---------- 확대 · 축소 ---------- */
  const Z = { min: 80, max: 200, step: 10 };
  let zoom = 100;
  try { zoom = Number(localStorage.getItem(`${KEY}.zoom`)) || 100; } catch (e) { /* 무시 */ }
  const q = Number(new URLSearchParams(location.search).get("zoom"));
  if (q) zoom = q;
  function applyZoom() {
    zoom = Math.min(Z.max, Math.max(Z.min, zoom));
    const lay = $("layout");
    lay.style.zoom = zoom / 100;
    const eff = window.innerWidth / (zoom / 100);
    lay.style.maxWidth = `${Math.min(720, eff)}px`;
    document.body.classList.toggle("w-sm", eff < 380);
    $("zoomReset").textContent = `${zoom}%`;
    $("zoomOut").disabled = zoom <= Z.min;
    $("zoomIn").disabled = zoom >= Z.max;
    try { localStorage.setItem(`${KEY}.zoom`, zoom); } catch (e) { /* 무시 */ }
  }
  $("zoomIn").onclick = () => { zoom += Z.step; applyZoom(); };
  $("zoomOut").onclick = () => { zoom -= Z.step; applyZoom(); };
  $("zoomReset").onclick = () => { zoom = 100; applyZoom(); };
  window.addEventListener("resize", applyZoom);
  applyZoom();
})();
