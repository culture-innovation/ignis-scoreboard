/* IGNIS 송년대회 실시간 점수판 v2.5 — 데이터: Supabase(ignis_2026_matches · ignis_2026_players) */
(() => {
  "use strict";
  const KEY = "ignis2026";
  const TEAM = { R: "루돌프", S: "산타" };
  const ORDER = ["S", "R"];   // 화면 왼쪽 산타 · 오른쪽 루돌프
  const ROUNDS = [
    { n: 1, time: "10:10 – 10:40" }, { n: 2, time: "10:40 – 11:10" }, { n: 3, time: "11:10 – 11:40" },
    { n: 4, time: "11:50 – 12:20" }, { n: 5, time: "12:20 – 12:50" }, { n: 6, time: "12:50 – 13:20" },
  ];
  const BREAK = "인터미션 11:40 – 11:50";
  const EVENT_DAY = "2026-12-13";
  const REVEAL_AT = Date.parse("2026-12-12T18:00:00+09:00");   // 대진 공개: 12.12(토) 18:00 KST
  const REVEAL_TEXT = "12.12(토) 18:00 공개 예정!";
  const TOTAL = 24;
  const MAX_PICK = 6;   // 결과 입력 버튼 0~6
  const $ = (id) => document.getElementById(id);
  const el = (tag, cls, text) => {
    const e = document.createElement(tag);
    if (cls) e.className = cls;
    if (text !== undefined && text !== null) e.textContent = String(text);
    return e;
  };
  const store = {
    get(k) { try { return localStorage.getItem(`${KEY}.${k}`); } catch (e) { return null; } },
    set(k, v) { try { if (v === null) localStorage.removeItem(`${KEY}.${k}`); else localStorage.setItem(`${KEY}.${k}`, v); } catch (e) { /* 무시 */ } },
  };

  const cfg = window.IGNIS_CONFIG || {};
  if (!cfg.url || !cfg.key || cfg.key === "API_KEY_SAMPLE" || !window.supabase) {
    $("view").append(el("p", "empty-note", "설정(config.js)이 없어 점수를 불러올 수 없습니다."));
    return;
  }
  const sb = window.supabase.createClient(cfg.url, cfg.key, { auth: { persistSession: false } });

  const state = {
    matches: new Map(), players: [], tab: null, round: 1, who: store.get("who") || "",
    open: null, pick: { r: null, s: null }, dirty: false, me: null,
  };
  const isStaff = () => !!state.me && state.me.role === "staff";
  const locked = () => !isStaff() && Date.now() < REVEAL_AT;   // 공개 전: 운영진만 대진 보기
  const OPEN_TABS = ["result", "rules", "team"];                          // 공개 전에도 보이는 탭
  const NO_SCORE_TABS = ["result", "rules"];                              // 상단 팀별 점수판을 숨기는 탭

  /* ---------- 계산 ---------- */
  const done = (m) => m.r_score !== null && m.s_score !== null;
  const result = (m) => (!done(m) ? "" : m.r_score > m.s_score ? "R" : m.r_score < m.s_score ? "S" : "D");
  const roundMatches = (n) => [...state.matches.values()].filter((m) => m.round === n).sort((a, b) => a.court - b.court);
  function points(ms) {
    let rp = 0, sp = 0;
    for (const m of ms) {
      const res = result(m);
      if (res === "R") { rp += 3; sp -= 1; } else if (res === "S") { sp += 3; rp -= 1; } else if (res === "D") { rp += 1; sp += 1; }
    }
    return { rp, sp };
  }
  const signed = (n) => (n > 0 ? `+${n}` : String(n));
  function roundClock(n) {
    const d = new Date();
    const today = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
    if (today !== EVENT_DAY) return "";
    const [a, b] = ROUNDS[n - 1].time.split(" – ").map((t) => { const [h, m] = t.split(":").map(Number); return h * 60 + m; });
    const now = d.getHours() * 60 + d.getMinutes();
    return now < a ? "future" : now >= b ? "past" : "now";
  }
  function firstOpenRound() {
    for (const r of ROUNDS) if (roundMatches(r.n).some((m) => !done(m))) return r.n;
    return 6;
  }

  /* ---------- 현재 점수 ---------- */
  function renderTop() {
    const all = [...state.matches.values()];
    const { rp, sp } = points(all);
    const n = all.filter(done).length;
    $("rPts").replaceChildren(String(rp), el("small", "", "P")); $("sPts").replaceChildren(String(sp), el("small", "", "P"));
    $("miniR").textContent = rp; $("miniS").textContent = sp;
    $("progress").textContent = `${n} / ${TOTAL}경기`;
    // 포인트 줄다리기: 50%에서 출발, 앞선 팀 쪽으로 밀림(차이가 클수록 더, 8~92% 사이)
    const pos = Math.min(92, Math.max(8, 50 + (50 * (sp - rp)) / (Math.abs(sp) + Math.abs(rp) + 8)));
    const tug = $("tug");
    tug.style.setProperty("--p", `${pos}%`);
    tug.classList.toggle("going", n > 0); tug.classList.toggle("lead-s", sp > rp); tug.classList.toggle("lead-r", rp > sp);
    const st = $("status");
    st.className = "hero-status";
    if (n === 0) st.textContent = "대회 시작 전";
    else if (rp === sp) st.textContent = "포인트 동률";
    else {
      const w = rp > sp ? "R" : "S";
      st.textContent = `${TEAM[w]} ${n < TOTAL ? `${Math.abs(rp - sp)}P 앞섬` : "승리"}`;
      st.classList.add(w.toLowerCase());
    }
  }

  function renderSeg() {
    for (const b of $("seg").querySelectorAll("button")) b.classList.toggle("on", b.dataset.tab === state.tab);
  }

  /* ---------- 경기 카드(라운드별 탭: 운영진은 눌러서 입력) ---------- */
  /* 산타 왼쪽 · 루돌프 오른쪽, 가운데 점수 */
  const scoreOf = (m, side) => (side === "R" ? m.r_score : m.s_score);
  const loses = (side, res) => !!res && res !== side && res !== "D";
  function scoreBox(m, cls) {
    const res = result(m);
    const sc = el("div", `${cls}${done(m) ? "" : " empty"}`);
    const [a, b] = ORDER;
    if (done(m)) sc.append(el("b", loses(a, res) ? "lose" : "", scoreOf(m, a)), el("em", "", ":"), el("b", loses(b, res) ? "lose" : "", scoreOf(m, b)));
    else sc.append(el("span", "", "경기 전"));
    return sc;
  }
  function sideBox(m, side, cls, label) {
    const d = el("div", `${cls} ${side.toLowerCase()}${loses(side, result(m)) ? " lose" : ""}`);
    if (label) d.append(el("span", "tname", TEAM[side]));
    d.append(el("span", "pl", side === "R" ? m.r1 : m.s1), el("span", "pl", side === "R" ? m.r2 : m.s2));
    return d;
  }
  function matchCard(m) {
    const staff = isStaff();
    const card = el(staff ? "button" : "div", "match");
    if (staff) { card.type = "button"; card.onclick = () => openSheet(m.id); }
    const head = el("div", "m-head");
    head.append(el("b", "", `${m.court}코트`), el("span", "", `· ${m.event}`));
    const res = result(m);
    const badge = res === "R" || res === "S" ? el("span", `badge ${res.toLowerCase()}`, `${TEAM[res]} 승`)
      : res === "D" ? el("span", "badge", "무승부") : el("span", `badge${staff ? " blue" : ""}`, staff ? "점수 입력" : "경기 전");
    head.append(badge);
    const vs = el("div", "vs");
    vs.append(sideBox(m, ORDER[0], "side", true), scoreBox(m, "vs-score"), sideBox(m, ORDER[1], "side", true));
    card.append(head, vs);
    if (done(m) && m.updated_by) {
      const f = el("div", "m-foot");
      f.append(el("span", "", `입력 ${m.updated_by}`));
      if (staff) f.append(el("span", "edit", "수정"));
      card.append(f);
    }
    return card;
  }

  function renderRound(view) {
    const chips = el("div", "chips-row");
    for (const r of ROUNDS) {
      const ms = roundMatches(r.n);
      const k = ms.filter(done).length;
      const b = el("button", `rchip${state.round === r.n ? " on" : ""}${ms.length && k === ms.length ? " done" : ""}`);
      b.type = "button";
      b.append(document.createTextNode(`${r.n}R`), el("small", "", k === ms.length && k ? "완료" : `${k}/${ms.length}`));
      b.onclick = () => { state.round = r.n; store.set("round", r.n); render(); };
      chips.append(b);
    }
    view.append(chips);
    const r = ROUNDS[state.round - 1];
    const ms = roundMatches(r.n);
    const t = el("h2", "sec-title");
    t.append(document.createTextNode(`${r.n}라운드`), el("small", "", r.time), el("span", "right", `${ms.filter(done).length} / ${ms.length} 입력`));
    view.append(t);
    if (r.n === 4) view.append(el("p", "pause", BREAK));
    for (const m of ms) view.append(matchCard(m));
    if (r.n === 3) view.append(el("p", "pause", `다음 ${BREAK}`));
  }

  /* ---------- 내 대진 ---------- */
  function renderMine(view) {
    const byName = new Map(state.players.map((p) => [p.name, p]));
    if (!state.who || !byName.has(state.who)) state.who = state.me && byName.has(state.me.name) ? state.me.name : "";

    const pickRow = el("div", "pick-player");
    const sel = el("select");
    sel.setAttribute("aria-label", "대진 볼 선수");
    if (!state.who) sel.append(new Option("선수를 고르세요", ""));
    for (const team of ORDER) {
      const og = document.createElement("optgroup");
      og.label = TEAM[team];
      for (const p of state.players.filter((x) => x.team === team)) og.append(new Option(p.name, p.name));
      sel.append(og);
    }
    sel.value = state.who;
    sel.onchange = () => { state.who = sel.value; store.set("who", state.who); render(); };
    pickRow.append(sel);
    if (state.me && state.who !== state.me.name && byName.has(state.me.name)) {
      const back = el("button", "back", "내 대진 보기");
      back.type = "button";
      back.onclick = () => { state.who = state.me.name; store.set("who", state.who); render(); };
      pickRow.append(back);
    }
    view.append(pickRow);
    if (!state.who) { view.append(el("p", "empty-note", "대진에 없는 운영진은\n위에서 선수를 골라 보세요")); return; }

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
    const cnt = {};
    for (const m of mine) cnt[m.event] = (cnt[m.event] || 0) + 1;

    const prof = el("div", `profile ${side.toLowerCase()}`);
    const top = el("div", "profile-top");
    top.append(el("div", "avatar", me.name.slice(-2)));
    const nm = el("div");
    nm.append(el("div", "profile-name", me.name));
    const sub = el("div", "profile-sub");
    sub.append(el("b", "", TEAM[side]), document.createTextNode(`${me.captain ? " 팀장" : ""} · ${Object.entries(cnt).map(([k, v]) => `${k} ${v}`).join(" · ")}`));
    nm.append(sub);
    top.append(nm);
    const stats = el("div", "stats");
    for (const [k, v] of [["출전", mine.length], ["승", w], ["무", d], ["패", l], ["득실", signed(diff)]]) {
      const c = el("div"); c.append(el("small", "", k), el("b", "", v)); stats.append(c);
    }
    prof.append(top, stats);
    view.append(prof);

    view.append(el("h2", "sec-title", "라운드별 대진"));
    for (const r of ROUNDS) {
      if (r.n === 4) view.append(el("p", "pause", BREAK));
      const m = mine.find((x) => x.round === r.n);
      const clock = roundClock(r.n);
      const slot = el("div", `slot${m ? "" : " rest"}${clock === "now" ? " now" : ""}`);
      const when = el("div", "when");
      when.append(el("b", "", `${r.n}R`), el("small", "", r.time.replace(" – ", "\n")));
      when.lastChild.style.whiteSpace = "pre-line";
      if (clock === "now") when.append(el("span", "now-tag", "진행 중"));
      slot.append(when);
      if (!m) {
        slot.append(el("div", "rest-text", "휴식"));
      } else {
        const mySide = [m.r1, m.r2].includes(me.name) ? "R" : "S";
        const partner = mySide === "R" ? (m.r1 === me.name ? m.r2 : m.r1) : (m.s1 === me.name ? m.s2 : m.s1);
        const opp = mySide === "R" ? `${m.s1} · ${m.s2}` : `${m.r1} · ${m.r2}`;
        const what = el("div", "what");
        const wt = el("div", "what-top");
        wt.append(el("span", "court", `${m.court}코트`), el("span", "ev", m.event));
        const res = result(m);
        const my = mySide === "R" ? m.r_score : m.s_score;
        const their = mySide === "R" ? m.s_score : m.r_score;
        wt.append(!res ? el("span", "badge", "경기 전")
          : el("span", `badge${res === mySide ? ` ${mySide.toLowerCase()}` : ""}`, `${res === "D" ? "무" : res === mySide ? "승" : "패"} ${my}:${their}`));
        const l1 = el("div", "line"); l1.append(el("small", "", "파트너"), el("span", "", partner));
        const l2 = el("div", "line"); l2.append(el("small", "", "상대"), el("span", "", opp));
        what.append(wt, l1, l2);
        slot.append(what);
      }
      view.append(slot);
    }
  }

  /* ---------- 전체 대진(보기 전용) ---------- */
  function renderAll(view) {
    for (const r of ROUNDS) {
      if (r.n === 4) view.append(el("p", "pause", BREAK));
      const ms = roundMatches(r.n);
      const box = el("div", "around");
      const hd = el("div", "around-head");
      const k = ms.filter(done).length;
      hd.append(el("b", "", `${r.n}R`), el("small", "", r.time), el("span", "pts", k === ms.length ? "완료" : `${k} / ${ms.length}`));
      // 팀 머리줄: 산타 왼쪽 · 루돌프 오른쪽(라운드 승점)
      const teams = el("div", "ateams");
      const { rp, sp } = points(ms);
      teams.append(el("span", "s", k ? `${TEAM.S} ${signed(sp)}P` : TEAM.S), el("span", "r", k ? `${signed(rp)}P ${TEAM.R}` : TEAM.R));
      box.append(hd, teams);
      for (const m of ms) {
        const row = el("div", "arow");
        const c = el("div", "acenter");
        c.append(el("small", "", `${m.court}코트 · ${m.event}`), scoreBox(m, "ascore"));
        row.append(sideBox(m, ORDER[0], "aside"), c, sideBox(m, ORDER[1], "aside"));
        box.append(row);
      }
      view.append(box);
    }
  }

  /* ---------- 팀 확인 ---------- */
  function renderTeams(view) {
    const grid = el("div", "teams");
    for (const t of ORDER) {
      const ps = state.players.filter((p) => p.team === t);
      const card = el("div", `tcard ${t.toLowerCase()}`);
      const head = el("div", "tcard-head");
      head.append(el("b", "", TEAM[t]), el("small", "", `${ps.length}명`));
      card.append(head);
      for (const [g, label] of [["M", "남자"], ["W", "여자"]]) {
        const list = ps.filter((p) => p.gender === g);
        card.append(el("div", "tgroup", `${label} ${list.length}`));
        for (const p of list) {
          const b = el("button", `tperson${state.me && state.me.name === p.name ? " is-me" : ""}`);
          b.type = "button";
          const nm = el("span", "tp-name", p.name);
          if (p.captain) nm.append(el("i", "cap", "팀장"));
          b.append(nm);
          b.onclick = () => { state.who = p.name; store.set("who", p.name); setTab("mine"); };
          card.append(b);
        }
      }
      grid.append(card);
    }
    view.append(grid, el("p", "thint", locked() ? `대진은 ${REVEAL_TEXT}` : "이름을 누르면 그 선수의 대진을 볼 수 있어요"));
  }

  /* ---------- 게임규칙(엑셀 '경기 규칙' 시트) ---------- */
  const RULES = [
    ["경기 방식", [
      ["경기 형식", "복식 · 두 팀 게임 수 합계 8게임 또는 한 팀이 6게임을 먼저 따면 종료(예: 5 : 3, 4 : 4, 6 : 0, 6 : 1)"],
      ["포인트", "승 3P · 무승부(4 : 4) 1P · 패 -1P · 24경기 포인트 합산으로 승리팀 결정"],
      ["팀 구성", "산타(팀장 최용호) 14명 vs 루돌프(팀장 서힘찬) 14명 · 팀별 남 7(6) · 여 7(8)"],
      ["종목 배치", "홀수 R(1 · 3 · 5): 남복 2 · 여복 2\n짝수 R(2 · 4 · 6): 남복 1 · 여복 1 · 혼복 2"],
      ["노애드", "듀스(40 : 40)에서 다음 1포인트로 게임 결정 · 리시브 팀이 받을 사람(듀스 · 애드 코트) 선택"],
      ["시간 제한", "시작 후 30분이 지나면 진행 중인 게임까지만 하고 종료 · 그때 게임 수로 승패 결정, 같으면 무승부"],
      ["코트 체인지", "당일 날씨 상황에 따라 현장에서 결정"],
      ["서브 · 코트 선택", "가위바위보로 결정 · 이긴 팀이 서브 · 리시브 · 코트 중 하나를 고르고, 진 팀이 나머지 선택"],
    ]],
    ["진행", [
      ["시간표", "09:30 개회 → 10:00 랠리 → 1~3R 10:10 – 11:40 → 인터미션 11:40 – 11:50 → 4~6R 11:50 – 13:20"],
      ["경기 전 준비", "웜업 랠리는 10:00 – 10:10에만 · 라운드 시작 전 서브 연습(투마) 1인 2개"],
      ["라인 판정", "자기 쪽 코트에 떨어진 공은 그 팀이 판정 · 애매하면 '인'(상대에게 유리하게)"],
      ["스코어 콜", "서버가 매 포인트 전 포인트 점수, 게임 시작 전 게임 점수를 크게 알림"],
      ["결과 보고", "경기 종료 후 운영진이 양 팀 게임 수 기록"],
    ]],
  ];
  function renderRules(view) {
    const top = el("div", "rcard rtop");
    top.append(el("b", "rtitle", "IGNIS 송년대회 경기 규칙"),
      el("p", "rmeta", "2026. 12. 13 (일) 09:30 – 14:00\n유니온 테니스장 3 · 4 · 5 · 6코트 · 복식"));
    const pts = el("div", "rpts");
    for (const [k, v, cls] of [["승", "+3P", "win"], ["무", "+1P", "draw"], ["패", "-1P", "loss"]]) {
      const t = el("div", `rpt ${cls}`);
      t.append(el("span", "", k), el("strong", "", v));
      pts.append(t);
    }
    top.append(pts, el("p", "rsum", "합산 8게임 또는 6게임 선취 · 노애드 · 30분 제한"));
    view.append(top);
    let no = 0;
    for (const [title, items] of RULES) {
      const card = el("div", "rcard");
      card.append(el("div", "rsec", title));
      for (const [k, v] of items) {
        const row = el("div", "rrow");
        row.append(el("span", "rno", ++no));
        const body = el("div", "rbody");
        body.append(el("b", "", k), el("p", "", v));
        row.append(body);
        card.append(row);
      }
      view.append(card);
    }
  }

  /* ---------- 대회 결과 ---------- */
  const EVENTS = ["남복", "여복", "혼복"];
  function tally(ms, side) {
    const t = { W: 0, D: 0, L: 0, gf: 0, ga: 0, p: 0 };
    for (const m of ms) {
      if (!done(m)) continue;
      const gf = scoreOf(m, side), ga = scoreOf(m, side === "S" ? "R" : "S");
      const o = gf > ga ? "W" : gf < ga ? "L" : "D";
      t[o]++; t.gf += gf; t.ga += ga; t.p += o === "W" ? 3 : o === "D" ? 1 : -1;
    }
    return t;
  }
  const wdl = (t) => `${t.W}승 ${t.D}무 ${t.L}패`;
  function playerStats() {
    const map = new Map();
    for (const m of state.matches.values()) {
      if (!done(m)) continue;
      for (const [side, names] of [["S", [m.s1, m.s2]], ["R", [m.r1, m.r2]]]) {
        const t1 = tally([m], side);
        for (const n of names) {
          const s = map.get(n) || { name: n, team: side, W: 0, D: 0, L: 0, gf: 0, ga: 0, p: 0 };
          for (const k of ["W", "D", "L", "gf", "ga", "p"]) s[k] += t1[k];
          map.set(n, s);
        }
      }
    }
    const g = new Map(state.players.map((p) => [p.name, p.gender]));
    for (const s of map.values()) s.gender = g.get(s.name) || "";
    return [...map.values()].sort((a, b) => b.p - a.p || (b.gf - b.ga) - (a.gf - a.ga) || b.gf - a.gf);
  }
  function compareRow(label, sv, rv) {
    const row = el("div", "cmp");
    row.append(el("b", "s", sv), el("span", "", label), el("b", "r", rv));
    return row;
  }
  /* 에이스: 1위와 승·무·패가 같은 선수는 모두 에이스 */
  function aces(list) {
    if (!list.length) return [];
    const t = list[0];
    return list.filter((p) => p.W === t.W && p.D === t.D && p.L === t.L);
  }
  function aceCard(title, ps, big) {
    const team = ps.length ? ps[0].team.toLowerCase() : "";
    const c = el("div", `ace${big ? " mvp" : ""} ${team}`);
    c.append(el("small", "", title));
    if (!ps.length) { c.append(el("b", "", "-")); return c; }
    for (const p of ps) {
      const one = el("div", "ace-one");
      one.append(el("b", "", p.name), el("span", "ace-team", TEAM[p.team]),
        el("p", "", `${wdl(p)} · 득실 ${signed(p.gf - p.ga)} · ${signed(p.p)}P`));
      c.append(one);
    }
    return c;
  }
  function renderResult(view) {
    const all = [...state.matches.values()];
    const n = all.filter(done).length;
    const S = tally(all, "S"), R = tally(all, "R");
    const top = el("div", "rcard res-top");
    const head = el("div", "res-head");
    const w = S.p === R.p ? "" : S.p > R.p ? "S" : "R";
    head.append(el("span", `res-badge ${w.toLowerCase()}`, n < TOTAL ? `진행 중 · ${n} / ${TOTAL}경기` : w ? `${TEAM[w]} 승리` : "무승부"));
    const sc = el("div", "res-score");
    const side = (t, v) => { const d = el("div", `rs ${t.toLowerCase()}`); const st = el("strong", "", String(v)); st.append(el("small", "", "P")); d.append(el("span", "", TEAM[t]), st); return d; };
    sc.append(side("S", S.p), el("em", "", ":"), side("R", R.p));
    top.append(head, sc,
      compareRow("승 · 무 · 패", `${S.W} · ${S.D} · ${S.L}`, `${R.W} · ${R.D} · ${R.L}`),
      compareRow("득실차", signed(S.gf - S.ga), signed(R.gf - R.ga)),
      compareRow("포인트", `${S.p}P`, `${R.p}P`));
    view.append(top);

    const ev = el("div", "rcard");
    ev.append(el("div", "rsec", "종목별 결과"));
    for (const e of EVENTS) {
      const ms = all.filter((m) => m.event === e);
      const s = tally(ms, "S"), r = tally(ms, "R");
      const box = el("div", "evrow");
      const h = el("div", "evhead");
      const ew = s.p === r.p ? "" : s.p > r.p ? "S" : "R";
      h.append(el("b", "", e), el("small", "", `${ms.length}경기`), el("span", `evwin ${ew.toLowerCase()}`, ew ? `${TEAM[ew]} 우세` : "동률"));
      box.append(h, compareRow("승 · 무 · 패", `${s.W} · ${s.D} · ${s.L}`, `${r.W} · ${r.D} · ${r.L}`),
        compareRow("득실차", signed(s.gf - s.ga), signed(r.gf - r.ga)), compareRow("포인트", `${s.p}P`, `${r.p}P`));
      ev.append(box);
    }
    view.append(ev);

    const ps = playerStats();
    const ace = el("div", "rcard");
    ace.append(el("div", "rsec", "MVP"));
    ace.append(aceCard("전체 MVP", aces(ps), true));
    const grid = el("div", "ace-grid");   // 왼쪽 산타 · 오른쪽 루돌프
    for (const [g, lb] of [["M", "남자"], ["W", "여자"]]) for (const t of ORDER)
      grid.append(aceCard(`${TEAM[t]} ${lb} MVP`, aces(ps.filter((p) => p.team === t && p.gender === g))));
    ace.append(grid, el("p", "ace-note", "승·무·패 기준 · 같으면 공동 MVP"));
    view.append(ace);
  }

  /* ---------- 공개 전 안내 ---------- */
  function renderLocked(view) {
    const box = el("div", "locked");
    const icon = el("div", "locked-icon");
    icon.innerHTML = '<svg viewBox="0 0 24 24" width="26" height="26" aria-hidden="true"><rect x="5" y="10.5" width="14" height="10" rx="3" fill="currentColor"/><path d="M8.5 10.5V8a3.5 3.5 0 0 1 7 0v2.5" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round"/></svg>';
    box.append(icon, el("b", "", REVEAL_TEXT), el("p", "", "대진은 대회 전날 저녁에 공개돼요.\n지금은 게임규칙과 팀 확인만 볼 수 있어요."));
    const b = el("button", "locked-btn", "팀 확인 보기");
    b.type = "button";
    b.onclick = () => setTab("team");
    box.append(b);
    view.append(box);
  }

  function render() {
    if (!state.matches.size) return;
    renderTop();
    renderSeg();
    document.body.classList.toggle("no-score", NO_SCORE_TABS.includes(state.tab));
    const view = $("view");
    view.textContent = "";
    if (!OPEN_TABS.includes(state.tab) && locked()) renderLocked(view);
    else if (state.tab === "rules") renderRules(view);
    else if (state.tab === "result") renderResult(view);
    else if (state.tab === "round") renderRound(view);
    else if (state.tab === "all") renderAll(view);
    else if (state.tab === "team") renderTeams(view);
    else renderMine(view);
  }

  function setTab(t) {
    state.tab = t;
    try { history.replaceState(null, "", `#${t}`); } catch (e) { /* 무시 */ }
    render();
    window.scrollTo({ top: 0 });
  }
  for (const b of $("seg").querySelectorAll("button")) b.onclick = () => setTab(b.dataset.tab);
  function defaultTab() {
    const h = location.hash.slice(1);
    if (h === "rules") return "result";
    if (["result", "team", "mine", "round", "all"].includes(h)) return h;
    return "result";
  }

  /* 공개 시각이 지나면 다시 그리기(화면 켜둔 경우 · 폰 잠금 후 돌아온 경우) */
  if (Date.now() < REVEAL_AT) setTimeout(render, REVEAL_AT - Date.now() + 1000);
  document.addEventListener("visibilitychange", () => { if (!document.hidden) render(); });

  /* 큰 점수판이 가려지면 상단에 작은 점수 */
  if ("IntersectionObserver" in window) {
    new IntersectionObserver(([e]) => { $("mini").classList.toggle("show", !e.isIntersecting); $("nav").classList.toggle("scrolled", !e.isIntersecting); }, { rootMargin: "-110px 0px 0px 0px" })
      .observe($("hero"));
  }

  /* ---------- 로그인: 일반 회원(보기) · 운영진(입력) — 확인은 서버 함수에서 ---------- */
  function loadSession() { try { return JSON.parse(store.get("session") || "null"); } catch (e) { return null; } }
  function showLogin(msg) {
    $("login").hidden = false;
    $("loginMsg").textContent = msg || "";
    $("me").hidden = true;
  }
  function setMe(s) {
    state.me = s;
    store.set("session", JSON.stringify(s));
    $("login").hidden = true;
    const me = $("me");
    me.textContent = "";
    me.append(document.createTextNode(s.name));
    if (s.role === "staff") me.append(el("span", "tag", "운영진"));
    me.hidden = false;
    render();
  }
  function logout(msg) {
    closeSheet(); closeMenu();
    state.me = null; store.set("session", null);
    $("loginName").value = "";
    showLogin(msg);
    render();
  }
  $("loginForm").onsubmit = async (e) => {
    e.preventDefault();
    const name = $("loginName").value.trim();
    const pin = $("loginPin").value.trim();
    $("loginBtn").disabled = true;
    const { data, error } = await sb.rpc("ignis_2026_login", { p_name: name, p_pin: pin });
    $("loginBtn").disabled = false;
    if (error) {
      $("loginMsg").textContent = String(error.message).includes("locked")
        ? "여러 번 틀려서 잠시 막혔어요. 10분 뒤 다시 해 주세요." : "연결에 실패했어요. 인터넷 연결을 확인해 주세요.";
      return;
    }
    if (!data) { $("loginMsg").textContent = "이름 또는 비밀번호가 맞지 않아요."; $("loginPin").value = ""; return; }
    $("loginPin").value = "";
    state.who = ""; store.set("who", null);
    state.round = firstOpenRound();
    setMe({ name, pin, role: data });
    setTab("result");
  };
  async function restoreSession() {
    const s = loadSession();
    if (!s || !s.name || !s.pin) { showLogin(); return; }
    setMe(s);
    const { data, error } = await sb.rpc("ignis_2026_login", { p_name: s.name, p_pin: s.pin });
    if (error) return;                       // 오프라인이면 그대로
    if (!data) logout("비밀번호가 바뀌었어요. 다시 로그인해 주세요.");
    else if (data !== s.role) setMe({ ...s, role: data });
  }

  /* ---------- 내 메뉴 ---------- */
  $("me").onclick = () => {
    $("menuTitle").textContent = state.me.name;
    $("menuRole").textContent = isStaff() ? "운영진 · 점수 입력 가능" : "회원 · 보기 전용";
    $("menu").hidden = false;
    document.body.classList.add("lock");
  };
  function closeMenu() { $("menu").hidden = true; document.body.classList.remove("lock"); }
  $("btnMenuClose").onclick = closeMenu;
  $("btnLogout").onclick = () => logout();
  $("menu").onclick = (e) => { if (e.target === $("menu")) closeMenu(); };

  /* ---------- 점수 입력 시트(운영진) ---------- */
  function openSheet(id) {
    if (!isStaff()) return;
    const m = state.matches.get(id);
    state.open = id; state.dirty = false;
    state.pick = { r: m.r_score, s: m.s_score };
    $("sheetTitle").textContent = `${m.round}R · ${m.court}코트 · ${m.event}`;
    const sn = $("pickSName"); sn.textContent = ""; sn.append(el("b", "", TEAM.S), document.createTextNode(`${m.s1} · ${m.s2}`));
    const rn = $("pickRName"); rn.textContent = ""; rn.append(el("b", "", TEAM.R), document.createTextNode(`${m.r1} · ${m.r2}`));
    drawChips();
    $("sheet").hidden = false;
    document.body.classList.add("lock");
  }
  function closeSheet() { $("sheet").hidden = true; state.open = null; document.body.classList.remove("lock"); }
  function drawChips(remoteNote) {
    for (const side of ["s", "r"]) {
      const box = $(side === "r" ? "pickR" : "pickS");
      box.textContent = "";
      for (let v = 0; v <= MAX_PICK; v++) {
        const b = el("button", state.pick[side] === v ? "on" : "", v);
        b.type = "button";
        b.onclick = () => {
          state.pick[side] = v;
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
    else if (r === null || s === null) hint.textContent = "경기 결과를 입력해주세요";
    else hint.textContent = r === s ? "무승부" : `${r > s ? TEAM.R : TEAM.S} 승`;
    $("btnSave").disabled = r === null || s === null;
  }
  async function save(r, s) {
    const id = state.open;
    $("btnSave").disabled = true;
    const { data, error } = await sb.rpc("ignis_2026_set_score", { p_name: state.me.name, p_pin: state.me.pin, p_id: id, p_r: r, p_s: s });
    if (error || !data || !data.id) {
      const msg = String(error && error.message);
      if (msg.includes("not_staff")) { logout("운영진 비밀번호로 다시 로그인해 주세요."); return; }
      toast(msg.includes("locked") ? "여러 번 틀려서 잠시 막혔어요. 10분 뒤 다시 해 주세요."
        : "저장하지 못했어요. 인터넷 연결을 확인해 주세요.", true);
      $("btnSave").disabled = false;
      return;
    }
    merge(data);
    closeSheet();
    render();
    toast(r === null ? "점수를 지웠어요" : "저장했어요");
  }
  $("btnSave").onclick = () => save(state.pick.r, state.pick.s);
  $("btnClear").onclick = () => save(null, null);
  $("sheet").onclick = (e) => { if (e.target === $("sheet")) closeSheet(); };

  let toastTimer;
  function toast(msg, err) {
    const t = $("toast");
    t.textContent = msg; t.className = err ? "toast err" : "toast"; t.hidden = false;
    clearTimeout(toastTimer);
    toastTimer = setTimeout(() => { t.hidden = true; }, err ? 4000 : 1800);
  }

  /* ---------- 데이터 · 실시간 ---------- */
  function merge(row) {
    const prev = state.matches.get(row.id);
    state.matches.set(row.id, row);
    if (state.open === row.id && prev && (prev.r_score !== row.r_score || prev.s_score !== row.s_score)) {
      if (!state.dirty) state.pick = { r: row.r_score, s: row.s_score };
      drawChips("다른 운영진이 방금 이 경기 점수를 바꿨어요");
    }
  }
  async function loadAll() {
    const [m, p] = await Promise.all([
      sb.from("ignis_2026_matches").select("*").order("id"),
      state.players.length ? Promise.resolve({ data: state.players }) : sb.from("ignis_2026_players").select("*").order("sort"),
    ]);
    if (m.error || p.error) { setLive("off"); return false; }
    for (const row of m.data) merge(row);
    state.players = p.data;
    if (!state.tab) {
      state.tab = defaultTab();
      state.round = Number(store.get("round")) || firstOpenRound();
    }
    render();
    return true;
  }
  function setLive(cls) {
    const l = $("live");
    l.className = `live ${cls}`;
    l.title = cls === "on" ? "실시간 연결됨" : "다시 연결 중";
  }
  function subscribe() {
    sb.channel("ignis-2026")
      .on("postgres_changes", { event: "UPDATE", schema: "public", table: "ignis_2026_matches" }, (payload) => { merge(payload.new); render(); })
      .subscribe((status) => {
        if (status === "SUBSCRIBED") { setLive("on"); loadAll(); }
        else if (status === "CHANNEL_ERROR" || status === "TIMED_OUT" || status === "CLOSED") setLive("off");
      });
  }
  document.addEventListener("visibilitychange", () => { if (document.visibilityState === "visible") loadAll(); });
  window.addEventListener("online", loadAll);
  setInterval(() => { if (document.visibilityState === "visible") loadAll(); }, 30000);

  restoreSession();
  loadAll().then(subscribe);

  /* ---------- 글자 크기(확대 · 축소) ---------- */
  const Z = { min: 80, max: 200, step: 10 };
  let zoom = Number(store.get("zoom")) || 100;
  const q = Number(new URLSearchParams(location.search).get("zoom"));
  if (q) zoom = q;
  function applyZoom() {
    zoom = Math.min(Z.max, Math.max(Z.min, zoom));
    const lay = $("layout");
    lay.style.zoom = zoom / 100;
    const eff = window.innerWidth / (zoom / 100);
    lay.style.maxWidth = `${Math.min(600, eff)}px`;
    document.body.classList.toggle("w-sm", eff < 380);
    $("zoomReset").textContent = `${zoom}%`;
    $("zoomOut").disabled = zoom <= Z.min;
    $("zoomIn").disabled = zoom >= Z.max;
    store.set("zoom", zoom);
  }
  $("zoomIn").onclick = () => { zoom += Z.step; applyZoom(); };
  $("zoomOut").onclick = () => { zoom -= Z.step; applyZoom(); };
  $("zoomReset").onclick = () => { zoom = 100; applyZoom(); };
  window.addEventListener("resize", applyZoom);
  applyZoom();
})();
