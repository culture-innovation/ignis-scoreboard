/* IGNIS 연말대회 실시간 점수판 v1.1 — 데이터: Supabase(ignis_2026_matches · ignis_2026_players) */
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

  const state = { matches: new Map(), players: [], tab: null, open: null, pick: { r: null, s: null }, dirty: false, me: null, who: "" };
  try { state.who = localStorage.getItem(`${KEY}.who`) || ""; } catch (e) { /* 무시 */ }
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
    state.who = "";
    setMe({ name, pin, role: data });
    if (state.matches.size) setTab(data === "staff" ? firstOpenRound() : "mine");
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
    const mine = el("button", "", "내 대진");
    mine.type = "button";
    if (state.tab === "mine") mine.classList.add("on");
    mine.onclick = () => setTab("mine");
    nav.append(mine);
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
    const all = el("button", "", "전체 결과");
    all.type = "button";
    if (state.tab === "all") all.classList.add("on");
    all.onclick = () => setTab("all");
    nav.append(all);
  }

  /* 대회 당일 시계로 라운드 상태: now · past · future · ""(당일 아님) */
  const EVENT_DAY = "2026-12-13";
  function roundClock(n) {
    const d = new Date();
    const today = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
    if (today !== EVENT_DAY) return "";
    const [a, b] = ROUNDS[n - 1].time.split(" – ").map((t) => { const [h, m] = t.split(":").map(Number); return h * 60 + m; });
    const now = d.getHours() * 60 + d.getMinutes();
    return now < a ? "future" : now >= b ? "past" : "now";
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

  /* ---------- 내 대진: 몇 라운드 · 어느 코트 · 파트너 · 상대 · 결과 ---------- */
  function renderMine() {
    const view = $("view-other");
    view.textContent = "";
    const byName = new Map(state.players.map((p) => [p.name, p]));
    if (!state.who || !byName.has(state.who)) state.who = state.me && byName.has(state.me.name) ? state.me.name : "";

    const pickRow = el("div", "who-pick");
    pickRow.append(el("label", "", "선수"));
    const sel = el("select");
    sel.setAttribute("aria-label", "대진 볼 선수");
    if (!state.who) sel.append(new Option("선수를 고르세요", ""));
    for (const team of ["R", "S"]) {
      const og = document.createElement("optgroup");
      og.label = TEAM[team];
      for (const p of state.players.filter((x) => x.team === team)) og.append(new Option(p.name, p.name));
      sel.append(og);
    }
    sel.value = state.who;
    sel.onchange = () => { state.who = sel.value; try { localStorage.setItem(`${KEY}.who`, state.who); } catch (e) { /* 무시 */ } render(); };
    pickRow.append(sel);
    if (state.me && state.who !== state.me.name && byName.has(state.me.name)) {
      const back = el("button", "link", "내 대진");
      back.type = "button";
      back.onclick = () => { state.who = state.me.name; render(); };
      pickRow.append(back);
    }
    view.append(pickRow);
    if (!state.who) { view.append(el("p", "note-row", "대진에 없는 운영진은 위에서 선수를 골라 보세요")); return; }

    const me = byName.get(state.who);
    const side = me.team;
    const mine = [...state.matches.values()].filter((m) => [m.r1, m.r2, m.s1, m.s2].includes(me.name));
    let w = 0, d = 0, l = 0, diff = 0;
    for (const m of mine) {
      const res = result(m);
      if (!res) continue;
      if (res === "D") d++; else if (res === side) w++; else l++;
      diff += side === "R" ? m.r_score - m.s_score : m.s_score - m.r_score;
    }
    const sum = el("div", `me-card ${side.toLowerCase()}`);
    const h = el("div", "me-name");
    h.append(el("b", "", me.name), el("span", "team", TEAM[side]));
    if (me.captain) h.append(el("span", "cap", "팀장"));
    const cnt = {};
    for (const m of mine) cnt[m.event] = (cnt[m.event] || 0) + 1;
    const stats = el("div", "me-stats");
    for (const [k, v] of [["출전", `${mine.length}경기`], ["승", w], ["무", d], ["패", l], ["득실", diff > 0 ? `+${diff}` : diff]]) {
      const c = el("div", "st"); c.append(el("small", "", k), el("b", "", v)); stats.append(c);
    }
    sum.append(h, el("div", "me-ev", Object.entries(cnt).map(([k, v]) => `${k} ${v}`).join(" · ")), stats);
    view.append(sum);

    for (const r of ROUNDS) {
      if (r.n === 4) view.append(el("p", "note-row", "인터미션 11:40 – 11:50"));
      const m = mine.find((x) => x.round === r.n);
      const clock = roundClock(r.n);
      const slot = el("div", `slot${m ? "" : " rest"}${clock === "now" ? " now" : ""}${clock === "past" ? " past" : ""}`);
      const left = el("div", "s-when");
      left.append(el("b", "", `${r.n}R`), el("small", "", r.time));
      if (clock === "now") left.append(el("em", "", "지금"));
      slot.append(left);
      const body = el("div", "s-body");
      if (!m) {
        body.append(el("div", "s-rest", "휴식"));
      } else {
        const mySide = [m.r1, m.r2].includes(me.name) ? "R" : "S";
        const partner = mySide === "R" ? (m.r1 === me.name ? m.r2 : m.r1) : (m.s1 === me.name ? m.s2 : m.s1);
        const opp = mySide === "R" ? `${m.s1} · ${m.s2}` : `${m.r1} · ${m.r2}`;
        const top = el("div", "s-top");
        top.append(el("span", "s-court", `${m.court}코트`), el("span", "ev", m.event));
        const res = result(m);
        const my = mySide === "R" ? m.r_score : m.s_score;
        const their = mySide === "R" ? m.s_score : m.r_score;
        const tag = !res ? el("span", "res e", "결과 전")
          : el("span", `res ${res === "D" ? "d" : res === mySide ? mySide.toLowerCase() : "lose"}`,
            `${res === "D" ? "무" : res === mySide ? "승" : "패"} ${my} : ${their}`);
        top.append(tag);
        const pl = el("div", "s-line"); pl.append(el("small", "", "파트너"), el("span", "", partner));
        const ol = el("div", "s-line"); ol.append(el("small", "", "상대"), el("span", "", opp));
        body.append(top, pl, ol);
      }
      slot.append(body);
      view.append(slot);
    }
  }

  /* ---------- 전체 결과: 라운드별 4경기 + 라운드 승점 ---------- */
  function renderAll() {
    const view = $("view-other");
    view.textContent = "";
    const staff = isStaff();
    for (const r of ROUNDS) {
      if (r.n === 4) view.append(el("p", "note-row", "인터미션 11:40 – 11:50"));
      const ms = [...state.matches.values()].filter((m) => m.round === r.n).sort((a, b) => a.court - b.court);
      let rp = 0, sp = 0;
      for (const m of ms) {
        const res = result(m);
        if (res === "R") { rp += 3; sp -= 1; } else if (res === "S") { sp += 3; rp -= 1; } else if (res === "D") { rp += 1; sp += 1; }
      }
      const box = el("div", "all-round");
      const hd = el("div", "all-head");
      hd.append(el("b", "", `${r.n}R`), el("span", "", r.time));
      const k = ms.filter(done).length;
      const pts = el("span", "all-pts");
      if (k) {
        pts.append(el("b", "r", `${TEAM.R} ${rp > 0 ? "+" : ""}${rp}`), document.createTextNode(" · "), el("b", "s", `${TEAM.S} ${sp > 0 ? "+" : ""}${sp}`));
      } else pts.textContent = "결과 전";
      hd.append(pts);
      box.append(hd);
      for (const m of ms) {
        const res = result(m);
        const row = el(staff ? "button" : "div", "all-row");
        if (staff) { row.type = "button"; row.onclick = () => openSheet(m.id); }
        const c = el("div", "a-court"); c.append(el("b", "", m.court), el("small", "", m.event));
        const a = el("div", `a-pair r${res === "S" ? " lose" : ""}${res === "R" ? " win" : ""}`);
        a.append(el("span", "", m.r1), el("span", "", m.r2));
        const sc = el("div", `a-score${done(m) ? "" : " empty"}`);
        if (done(m)) {
          sc.append(el("b", `r${res === "S" ? " lose" : ""}`, m.r_score), el("i", "", ":"), el("b", `s${res === "R" ? " lose" : ""}`, m.s_score));
        } else sc.textContent = staff ? "입력" : "–";
        const b = el("div", `a-pair s${res === "R" ? " lose" : ""}${res === "S" ? " win" : ""}`);
        b.append(el("span", "", m.s1), el("span", "", m.s2));
        row.append(c, a, sc, b);
        box.append(row);
      }
      view.append(box);
    }
  }

  function render() {
    if (!state.matches.size) return;
    renderTop();
    renderTabs();
    const isRound = /^r[1-6]$/.test(state.tab);
    $("view-rounds").hidden = !isRound;
    $("view-other").hidden = isRound;
    if (isRound) renderRound();
    else if (state.tab === "all") renderAll();
    else renderMine();
  }

  function setTab(t) {
    state.tab = t;
    try { history.replaceState(null, "", `#${t}`); } catch (e) { /* 무시 */ }
    render();
    window.scrollTo({ top: 0 });
  }

  function defaultTab() {
    const h = location.hash.slice(1);
    if (h === "mine" || h === "all" || /^r[1-6]$/.test(h)) return h;
    if (!isStaff()) return "mine";
    return firstOpenRound();
  }
  function firstOpenRound() {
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
