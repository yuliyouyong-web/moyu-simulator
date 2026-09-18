/* 实习摸鱼模拟器 v2 - 5 关 + 无尽模式：按住摸鱼，松手装忙 */
(function () {
  "use strict";

  var VERSION = "2.1.0";
  var DESIGN_W = 420;
  var DESIGN_H = 720;

  /* ---------- safe storage ---------- */
  var memoryStore = {};
  var storage = {
    get: function (k) {
      try { return localStorage.getItem(k); } catch (e) { return memoryStore[k] != null ? memoryStore[k] : null; }
    },
    set: function (k, v) {
      try { localStorage.setItem(k, v); } catch (e) { memoryStore[k] = v; }
    }
  };

  /* ---------- phone apps ---------- */
  var APPS = [
    { id: "xhs",  name: "小红书",   color: "#e84c3d", mult: 1 },
    { id: "lc",   name: "LeetCode", color: "#2da44e", mult: 2 },
    { id: "boss", name: "Boss直聘", color: "#3a7bd5", mult: 1 },
    { id: "qd",   name: "起点小说", color: "#e8912d", mult: 1 },
    { id: "qun",  name: "摸鱼群",   color: "#8a6fa8", mult: 1 },
    { id: "mt",   name: "美团外卖", color: "#f6a100", mult: 1 },
    { id: "dy",   name: "短视频",   color: "#26232e", mult: 1.5 }
  ];

  /* ---------- levels ---------- */
  var LEVELS = [
    { name: "新人报到",   sub: "教学关 · 老板走路有声",   target: 150, idle: [3.6, 5.4], warn: 2.2, ramp: 200, mech: {} },
    { name: "工位靠过道", sub: "老板来得更勤了",          target: 320, idle: [2.8, 4.4], warn: 1.9, ramp: 160, mech: {} },
    { name: "钉邮试探",   sub: "新机制 · 钉邮限时装忙",   target: 500, idle: [2.6, 4.0], warn: 1.7, ramp: 140, mech: { mail: true } },
    { name: "背后灵",     sub: "新机制 · 无脚步声偷袭",   target: 700, idle: [2.4, 3.8], warn: 1.6, ramp: 120, mech: { mail: true, stealth: 0.35 } },
    { name: "年终冲刺",   sub: "新机制 · HR 加入巡场",    target: 950, idle: [2.2, 3.5], warn: 1.5, ramp: 100, mech: { mail: true, stealth: 0.35, hr: true } },
    { name: "无尽摸鱼",   sub: "全机制 · 摸到被抬走为止", target: 0,   idle: [3.2, 4.6], warn: 1.8, ramp: 120, endless: true, mech: { mail: true, stealth: 0.3, hr: true } }
  ];

  /* ---------- dom ---------- */
  function el(id) { return document.getElementById(id); }
  var canvas = el("game");
  var ctx = canvas.getContext("2d");

  /* ---------- world / letterbox ---------- */
  var scale = 1;
  var offsetX = 0;
  var WORLD_H = DESIGN_H;

  function resize() {
    var w = window.innerWidth;
    var h = window.innerHeight;
    var dpr = Math.min(window.devicePixelRatio || 1, 2);
    canvas.width = Math.round(w * dpr);
    canvas.height = Math.round(h * dpr);
    scale = Math.min(w / DESIGN_W, h / DESIGN_H);
    WORLD_H = h / scale;
    offsetX = (w / scale - DESIGN_W) / 2;
    ctx.setTransform(dpr * scale, 0, 0, dpr * scale, dpr * scale * offsetX, 0);
  }
  window.addEventListener("resize", resize);
  resize();

  /* ---------- Web Audio BGM ---------- */
  var bgmCtx = null;
  var bgmGain = null;
  var bgmSource = null;
  var bgmBufferPromise = null;
  var bgmMuted = storage.get("moyu_bgm_muted") === "1";
  var bgmMix = -1;

  function ensureBgmCtx() {
    if (bgmCtx || !window.BGM_DATA || !window.BGM_DATA.track) return bgmCtx;
    try {
      var AC = window.AudioContext || window.webkitAudioContext;
      if (!AC) return null;
      bgmCtx = new AC();
      bgmGain = bgmCtx.createGain();
      bgmGain.gain.value = bgmMuted ? 0 : 0.2;
      bgmGain.connect(bgmCtx.destination);
    } catch (e) { bgmCtx = null; }
    return bgmCtx;
  }

  function decodeB64Audio(data) {
    var raw = atob(data);
    var bytes = new Uint8Array(raw.length);
    for (var i = 0; i < raw.length; i++) bytes[i] = raw.charCodeAt(i);
    return bytes.buffer;
  }

  function startBgm() {
    var ac = ensureBgmCtx();
    if (!ac) return;
    if (ac.state === "suspended") ac.resume();
    if (bgmSource) return;
    if (!bgmBufferPromise) {
      try {
        bgmBufferPromise = ac.decodeAudioData(decodeB64Audio(window.BGM_DATA.track));
      } catch (e) { return; }
    }
    bgmBufferPromise.then(function (buffer) {
      if (bgmSource || !bgmCtx) return;
      var src = bgmCtx.createBufferSource();
      src.buffer = buffer;
      src.loop = true;
      src.connect(bgmGain);
      src.start(0);
      bgmSource = src;
    }).catch(function () { bgmBufferPromise = null; });
  }

  function updateSoundButton() {
    var btn = el("sound-btn");
    btn.textContent = bgmMuted ? "静音" : "音乐";
    btn.classList.toggle("muted", bgmMuted);
    btn.setAttribute("aria-label", bgmMuted ? "开启背景音乐" : "关闭背景音乐");
  }

  function toggleBgm() {
    bgmMuted = !bgmMuted;
    storage.set("moyu_bgm_muted", bgmMuted ? "1" : "0");
    bgmMix = -1;
    updateBgmMix();
    if (!bgmMuted) startBgm();
    updateSoundButton();
  }

  function updateBgmMix() {
    if (!bgmGain || !bgmCtx) return;
    var tense = typeof boss !== "undefined" &&
      (boss.state === "warn" || boss.state === "swarn" || boss.state === "peek" ||
       (typeof hrOn !== "undefined" && hrOn && (hr.state === "warn" || hr.state === "peek")) ||
       (typeof mail !== "undefined" && mail.active));
    var target = bgmMuted ? 0 : (tense ? 0.11 : 0.2);
    if (target === bgmMix) return;
    bgmMix = target;
    bgmGain.gain.setTargetAtTime(target, bgmCtx.currentTime, 0.08);
  }

  /* ---------- state ---------- */
  var state = "start"; /* start | select | play | clear | over */
  var lvIdx = 0;
  var lv = LEVELS[0];
  var unlocked = parseInt(storage.get("moyu_unlocked") || "1", 10) || 1;
  if (unlocked < 1) unlocked = 1;
  if (unlocked > 5) unlocked = 5;
  var best = parseInt(storage.get("moyu_best") || "0", 10) || 0;

  var score = 0;
  var slackMs = 0;
  var combo = 0;
  var maxCombo = 0;
  var strikes = 0;
  var elapsed = 0;
  var slacking = false;
  var prevSlacking = false;
  var slackedDuringWarn = false;
  var app = APPS[0];
  var appT = 0;
  var lastTime = 0;

  /* patrol actors: boss (right) + hr (left) */
  function newActor(side) {
    return { side: side, state: "idle", t: 0, dur: 3, silent: false };
  }
  var boss = newActor(1);
  var hr = newActor(-1);
  var hrOn = false;

  /* ding mail */
  var mail = { active: false, t: 0, dur: 3.2, nextIn: 8 };

  /* slack events */
  var ev = null; /* { type:'redpack'|'hotchapter', t, dur, releasedOnce } */
  var evNextIn = 6;

  function difficulty() {
    return Math.min(1, elapsed / lv.ramp);
  }

  function rollIdleDur() {
    var d = difficulty();
    var lo = lv.idle[0] - d * 1.2;
    var hi = lv.idle[1] - d * 1.6;
    return Math.max(0.9, lo + Math.random() * Math.max(0.3, hi - lo));
  }

  function rollWarnDur() {
    return Math.max(0.7, lv.warn - difficulty() * 0.7);
  }

  function resetGame(idx) {
    lvIdx = idx;
    lv = LEVELS[idx];
    score = 0;
    slackMs = 0;
    combo = 0;
    maxCombo = 0;
    strikes = 0;
    elapsed = 0;
    slacking = false;
    prevSlacking = false;
    slackedDuringWarn = false;
    app = APPS[Math.floor(Math.random() * APPS.length)];
    appT = 0;
    boss = newActor(1);
    boss.dur = rollIdleDur() + 1.2; /* 开局缓冲 */
    hr = newActor(-1);
    hr.dur = 6 + Math.random() * 4;
    hrOn = !!lv.mech.hr;
    mail.active = false;
    mail.nextIn = 7 + Math.random() * 5;
    ev = null;
    evNextIn = 5 + Math.random() * 4;
    updateHud();
  }

  /* ---------- hud ---------- */
  function fmtTime(ms) {
    var s = Math.floor(ms / 1000);
    return Math.floor(s / 60) + ":" + ("0" + (s % 60)).slice(-2);
  }

  function updateHud() {
    el("score").textContent = Math.floor(score);
    el("time").textContent = fmtTime(slackMs);
    var s = "";
    for (var i = 0; i < 3; i++) s += (i < strikes ? "●" : "○") + (i < 2 ? " " : "");
    el("strikes").textContent = s;
    if (lv.endless) {
      el("goal-text").textContent = "第 6 关 · 无尽摸鱼 · 最佳 " + best;
      el("goal-fill").style.width = "100%";
      el("goal-fill").style.background = "#8a6fa8";
    } else {
      el("goal-text").textContent = "第 " + (lvIdx + 1) + " 关 · " + lv.name + " · 目标 " + lv.target;
      var pct = Math.min(100, (score / lv.target) * 100);
      el("goal-fill").style.width = pct + "%";
      el("goal-fill").style.background = "";
    }
  }

  /* ---------- patrol state machine (boss & hr) ---------- */
  function actorUpdate(a, dt, opts) {
    a.t += dt;
    if (a.t < a.dur) return;
    a.t = 0;
    if (a.state === "idle") {
      var stealthy = opts.stealth && Math.random() < opts.stealth;
      a.state = stealthy ? "swarn" : "warn";
      a.dur = stealthy ? 0.9 : rollWarnDur();
      a.silent = stealthy;
      if (a.side === 1) slackedDuringWarn = false;
    } else if (a.state === "warn" || a.state === "swarn") {
      if (slacking) {
        a.state = "busted";
        a.dur = 1.4;
        caught(a.side === 1 ? "老板" : "HR");
      } else {
        if (a.side === 1 && slackedDuringWarn) {
          combo++;
          if (combo > maxCombo) maxCombo = combo;
          score += 15 * combo;
          showCombo();
        }
        a.state = "peek";
        a.dur = 0.9;
      }
    } else if (a.state === "peek") {
      if (slacking) {
        a.state = "busted";
        a.dur = 1.4;
        caught(a.side === 1 ? "老板" : "HR");
      } else {
        a.state = "leave";
        a.dur = 0.9;
      }
    } else if (a.state === "busted") {
      a.state = "leave";
      a.dur = 0.9;
    } else { /* leave */
      a.state = "idle";
      a.dur = a.side === 1 ? rollIdleDur() : rollIdleDur() * 1.5 + 1;
      a.silent = false;
    }
  }

  function caught(who) {
    strikes++;
    combo = 0;
    slacking = false;
    toast(strikes >= 3 ? who + "站在你身后，很久了" : "被" + who + "看到了！警告 " + strikes + "/3");
    updateHud();
    if (strikes >= 3) {
      setTimeout(gameOver, 900);
    }
  }

  /* ---------- ding mail ---------- */
  function mailUpdate(dt) {
    if (!lv.mech.mail) return;
    if (!mail.active) {
      mail.nextIn -= dt;
      if (mail.nextIn <= 0) {
        mail.active = true;
        mail.t = 0;
        mail.dur = Math.max(2.0, 3.4 - difficulty() * 1.2);
        toast("老板钉你：在？");
      }
      return;
    }
    mail.t += dt;
    if (mail.t >= mail.dur) {
      mail.active = false;
      mail.nextIn = 7 + Math.random() * 8;
      if (slacking) {
        caught("老板");
        toast("钉邮没回，老板杀过来了");
      } else {
        score += 15;
        toast("秒回装忙 +15");
      }
    }
  }

  /* ---------- slack events ---------- */
  function evUpdate(dt) {
    if (!ev) {
      if (slacking) {
        evNextIn -= dt;
        if (evNextIn <= 0) {
          var r = Math.random();
          if (r < 0.4) {
            ev = { type: "redpack", t: 0, dur: 3.0, releasedOnce: false };
            toast("群里发红包！松手再按住 = 抢");
          } else if (r < 0.7) {
            score += 50;
            toast("刷到老板的小红书，笑死 +50");
            evNextIn = 7 + Math.random() * 6;
          } else {
            ev = { type: "hotchapter", t: 0, dur: 5 };
            toast("看到关键章节，收益 ×2");
          }
        }
      }
      return;
    }
    ev.t += dt;
    if (ev.type === "redpack") {
      if (!slacking) ev.releasedOnce = true;
      if (slacking && ev.releasedOnce) {
        score += 40;
        toast("抢到红包 +40");
        ev = null;
        evNextIn = 7 + Math.random() * 6;
        return;
      }
    }
    if (ev.t >= ev.dur) {
      if (ev.type === "redpack") toast("红包被抢完了");
      ev = null;
      evNextIn = 7 + Math.random() * 6;
    }
  }

  function eventMult() {
    return ev && ev.type === "hotchapter" ? 2 : 1;
  }

  /* ---------- scoring ---------- */
  function step(dt) {
    elapsed += dt;
    prevSlacking = slacking;
    if (slacking) {
      appT += dt;
      if (appT > 2.4) {
        appT = 0;
        var next = APPS[Math.floor(Math.random() * APPS.length)];
        if (next.id === app.id) next = APPS[(APPS.indexOf(app) + 1) % APPS.length];
        app = next;
      }
      var mult = (1 + Math.min(combo, 20) * 0.1) * app.mult * eventMult();
      score += dt * 10 * mult;
      slackMs += dt * 1000;
    }
    if ((boss.state === "warn" || boss.state === "swarn") && slacking) slackedDuringWarn = true;
    actorUpdate(boss, dt, { stealth: lv.mech.stealth || 0 });
    if (hrOn) actorUpdate(hr, dt, { stealth: 0 });
    mailUpdate(dt);
    updateBgmMix();
    evUpdate(dt);
    if (!lv.endless && score >= lv.target) {
      levelClear();
      return;
    }
    updateHud();
  }

  /* ---------- input ---------- */
  canvas.addEventListener("pointerdown", function (e) {
    if (state !== "play") return;
    e.preventDefault();
    if (boss.state === "busted" || (hrOn && hr.state === "busted")) return;
    slacking = true;
  });
  function release() { slacking = false; }
  canvas.addEventListener("pointerup", release);
  canvas.addEventListener("pointercancel", release);
  canvas.addEventListener("pointerleave", release);
  window.addEventListener("blur", release);

  /* ---------- drawing ---------- */
  function render() {
    ctx.clearRect(-offsetX, 0, DESIGN_W + offsetX * 2, WORLD_H);

    /* office bg (painted in canvas: compositors may drop body bg) */
    var g = ctx.createLinearGradient(0, 0, 0, WORLD_H);
    g.addColorStop(0, "#d9e6ef");
    g.addColorStop(0.55, "#c2d5e2");
    g.addColorStop(1, "#aec6d6");
    ctx.fillStyle = g;
    ctx.fillRect(-offsetX, 0, DESIGN_W + offsetX * 2, WORLD_H);

    /* window with sunlight (also the stealth-peep mirror) */
    ctx.fillStyle = "rgba(255,250,225,.85)";
    roundRect(40, 90, 130, 170, 8);
    ctx.fill();
    ctx.strokeStyle = "rgba(90,120,140,.4)";
    ctx.lineWidth = 3;
    ctx.beginPath();
    ctx.moveTo(105, 90); ctx.lineTo(105, 260);
    ctx.moveTo(40, 175); ctx.lineTo(170, 175);
    ctx.stroke();

    /* stealth shadow in window */
    if (boss.state === "swarn") {
      var sp = boss.t / boss.dur;
      ctx.fillStyle = "rgba(40,50,62," + (0.25 + 0.45 * sp) + ")";
      ctx.beginPath();
      ctx.arc(105, 150, 24, 0, Math.PI * 2);
      ctx.fill();
      roundRect(79, 172, 52, 88, 10);
      ctx.fill();
    }

    /* door (boss entry, right) */
    ctx.fillStyle = "#8fa8ba";
    roundRect(DESIGN_W - 96, 110, 74, 260, 6);
    ctx.fill();
    ctx.fillStyle = "#7b95a8";
    roundRect(DESIGN_W - 88, 120, 58, 250, 4);
    ctx.fill();

    drawActor(boss, {
      suit: "#3d4a5c", hair: "#4a3a2e", tie: true, angry: true
    });
    if (hrOn) {
      drawActor(hr, {
        suit: "#6a4a6c", hair: "#2e2620", tie: false, angry: true
      });
    }

    /* desk */
    var deskY = WORLD_H - 250;
    ctx.fillStyle = "#a9805a";
    ctx.fillRect(-offsetX, deskY, DESIGN_W + offsetX * 2, 26);
    ctx.fillStyle = "#8a6a48";
    ctx.fillRect(-offsetX, deskY + 26, DESIGN_W + offsetX * 2, WORLD_H - deskY - 26);

    drawMonitor(deskY);
    if (slacking) drawPhone(deskY);

    /* mail banner (visible even while phone is up) */
    if (mail.active) {
      var mp = mail.t / mail.dur;
      var bw = 240;
      var bx = DESIGN_W / 2 - bw / 2;
      var by = 132;
      ctx.fillStyle = "rgba(28,39,51,.92)";
      roundRect(bx, by, bw, 54, 12);
      ctx.fill();
      ctx.fillStyle = "#fff";
      ctx.font = "700 15px -apple-system, 'PingFang SC', sans-serif";
      ctx.textAlign = "center";
      ctx.fillText("钉 · 老板：在？回个 1", DESIGN_W / 2, by + 23);
      ctx.fillStyle = "rgba(255,255,255,.25)";
      roundRect(bx + 14, by + 36, bw - 28, 8, 4);
      ctx.fill();
      ctx.fillStyle = mp > 0.66 ? "#d4382c" : "#f6a100";
      roundRect(bx + 14, by + 36, (bw - 28) * (1 - mp), 8, 4);
      ctx.fill();
    }

    /* warning vignette + footsteps (boss audible approach only) */
    if (boss.state === "warn") {
      var p = boss.t / boss.dur;
      var vg = ctx.createRadialGradient(
        DESIGN_W / 2, WORLD_H / 2, WORLD_H * 0.25,
        DESIGN_W / 2, WORLD_H / 2, WORLD_H * 0.72
      );
      vg.addColorStop(0, "rgba(212,56,44,0)");
      vg.addColorStop(1, "rgba(212,56,44," + (0.18 + 0.22 * p) + ")");
      ctx.fillStyle = vg;
      ctx.fillRect(-offsetX, 0, DESIGN_W + offsetX * 2, WORLD_H);

      ctx.fillStyle = "rgba(47,58,68," + (0.4 + 0.5 * Math.abs(Math.sin(boss.t * 9))) + ")";
      ctx.font = "700 26px -apple-system, 'PingFang SC', sans-serif";
      ctx.textAlign = "right";
      ctx.fillText("哒".repeat(1 + Math.floor(p * 3)), DESIGN_W - 110, 160 + p * 60);
    }

    /* hr heels */
    if (hrOn && hr.state === "warn") {
      var hp = hr.t / hr.dur;
      ctx.fillStyle = "rgba(106,74,108," + (0.4 + 0.5 * Math.abs(Math.sin(hr.t * 11))) + ")";
      ctx.font = "700 22px -apple-system, 'PingFang SC', sans-serif";
      ctx.textAlign = "left";
      ctx.fillText("嗒".repeat(1 + Math.floor(hp * 3)), 70, 300 + hp * 40);
    }

    /* hint when idle */
    if (state === "play" && !slacking && boss.state === "idle" && (!hrOn || hr.state === "idle") && !mail.active) {
      ctx.fillStyle = "rgba(47,58,68,.4)";
      ctx.font = "400 15px -apple-system, 'PingFang SC', sans-serif";
      ctx.textAlign = "center";
      ctx.fillText("按住屏幕摸鱼", DESIGN_W / 2, WORLD_H - 300);
    }
  }

  function roundRect(x, y, w, h, r) {
    ctx.beginPath();
    ctx.moveTo(x + r, y);
    ctx.arcTo(x + w, y, x + w, y + h, r);
    ctx.arcTo(x + w, y + h, x, y + h, r);
    ctx.arcTo(x, y + h, x, y, r);
    ctx.arcTo(x, y, x + w, y, r);
    ctx.closePath();
  }

  function drawActor(a, style) {
    if (a.state !== "peek" && a.state !== "busted" && a.state !== "leave") return;
    var prog;
    var bx;
    var edge = a.side === 1 ? DESIGN_W - 60 : 60;
    var inX = a.side === 1 ? DESIGN_W - 130 : 130;
    if (a.state === "peek") {
      prog = Math.min(1, a.t / 0.25);
      bx = edge - a.side * prog * 70;
    } else if (a.state === "busted") {
      bx = inX;
    } else { /* leave */
      prog = Math.min(1, a.t / a.dur);
      bx = inX + a.side * prog * 90;
    }
    var by = 200;
    var big = a.state === "busted" ? 1.35 : 1;
    ctx.save();
    ctx.translate(bx, by);
    ctx.scale(big, big);
    /* body */
    ctx.fillStyle = style.suit;
    roundRect(-28, 30, 56, 90, 12);
    ctx.fill();
    /* shirt + tie / badge */
    ctx.fillStyle = "#e8ecf0";
    ctx.beginPath();
    ctx.moveTo(-10, 32); ctx.lineTo(0, 48); ctx.lineTo(10, 32);
    ctx.closePath(); ctx.fill();
    if (style.tie) {
      ctx.fillStyle = "#8a2c2c";
      ctx.fillRect(-3.5, 44, 7, 34);
    } else {
      ctx.fillStyle = "#f6a100";
      roundRect(-8, 52, 16, 10, 2);
      ctx.fill();
    }
    /* head */
    ctx.fillStyle = "#ffd9b8";
    ctx.beginPath();
    ctx.arc(0, 0, 26, 0, Math.PI * 2);
    ctx.fill();
    /* hair */
    ctx.fillStyle = style.hair;
    ctx.beginPath();
    ctx.arc(0, -8, 26, Math.PI, Math.PI * 2);
    ctx.fill();
    if (!style.tie) {
      /* hr: longer hair sides */
      ctx.fillRect(-26, -8, 7, 30);
      ctx.fillRect(19, -8, 7, 30);
    }
    /* glasses + eyes */
    ctx.fillStyle = "#2f3a44";
    ctx.fillRect(-16, -4, 12, 4);
    ctx.fillRect(4, -4, 12, 4);
    ctx.fillRect(-2, -3, 4, 2);
    /* frown */
    ctx.strokeStyle = "#8a5a3a";
    ctx.lineWidth = 2.5;
    ctx.beginPath();
    ctx.arc(0, 20, 8, Math.PI * 1.15, Math.PI * 1.85);
    ctx.stroke();
    /* busted: angry mark */
    if (a.state === "busted") {
      ctx.strokeStyle = "#d4382c";
      ctx.lineWidth = 4;
      ctx.beginPath();
      ctx.moveTo(24, -34); ctx.lineTo(34, -44);
      ctx.moveTo(34, -34); ctx.lineTo(24, -44);
      ctx.stroke();
      ctx.fillStyle = "rgba(212,56,44,.95)";
      ctx.font = "900 22px -apple-system, 'PingFang SC', sans-serif";
      ctx.textAlign = "center";
      ctx.fillText("！", 0, -44);
    }
    ctx.restore();
  }

  function drawMonitor(deskY) {
    var mx = DESIGN_W / 2 - 90;
    var my = deskY - 150;
    /* stand */
    ctx.fillStyle = "#5a6a78";
    ctx.fillRect(DESIGN_W / 2 - 8, deskY - 24, 16, 24);
    ctx.fillRect(DESIGN_W / 2 - 40, deskY - 6, 80, 6);
    /* frame */
    ctx.fillStyle = "#3d4a5c";
    roundRect(mx, my, 180, 130, 8);
    ctx.fill();
    /* screen */
    ctx.fillStyle = slacking ? "#22303c" : "#16324a";
    roundRect(mx + 8, my + 8, 164, 114, 4);
    ctx.fill();
    if (!slacking) {
      /* code lines */
      var colors = ["#7ee787", "#79c0ff", "#d2a8ff", "#7ee787", "#ffa657"];
      for (var i = 0; i < 7; i++) {
        ctx.fillStyle = colors[i % colors.length];
        var lw = 30 + ((i * 53 + Math.floor(elapsed * 2) * 17) % 90);
        ctx.globalAlpha = 0.85;
        roundRect(mx + 18 + (i % 3) * 10, my + 18 + i * 14, lw, 6, 3);
        ctx.fill();
      }
      ctx.globalAlpha = 1;
      /* cursor */
      if (Math.floor(elapsed * 2.5) % 2 === 0) {
        ctx.fillStyle = "#7ee787";
        ctx.fillRect(mx + 150, my + 102, 8, 12);
      }
      /* mail window on screen */
      if (mail.active) {
        ctx.fillStyle = "#f4f7fa";
        roundRect(mx + 34, my + 24, 112, 60, 6);
        ctx.fill();
        ctx.fillStyle = "#3a7bd5";
        roundRect(mx + 34, my + 24, 112, 16, 6);
        ctx.fill();
        ctx.fillStyle = "#fff";
        ctx.font = "700 10px -apple-system, 'PingFang SC', sans-serif";
        ctx.textAlign = "center";
        ctx.fillText("钉邮 · 老板", mx + 90, my + 36);
        ctx.fillStyle = "#2f3a44";
        ctx.font = "400 11px -apple-system, 'PingFang SC', sans-serif";
        ctx.fillText("在？回个 1", mx + 90, my + 58);
        ctx.fillStyle = "#2da44e";
        roundRect(mx + 62, my + 64, 56, 14, 7);
        ctx.fill();
        ctx.fillStyle = "#fff";
        ctx.font = "700 9px -apple-system, 'PingFang SC', sans-serif";
        ctx.fillText("好的收到", mx + 90, my + 74);
      }
    } else {
      ctx.fillStyle = "rgba(255,255,255,.25)";
      ctx.font = "400 13px -apple-system, 'PingFang SC', sans-serif";
      ctx.textAlign = "center";
      ctx.fillText("屏幕已锁", DESIGN_W / 2, my + 70);
    }
  }

  /* ---------- phone ---------- */
  function drawPhone(deskY) {
    var pw = 150, ph = 250;
    var px = DESIGN_W / 2 - pw / 2;
    var py = WORLD_H - ph - 30;
    /* hotchapter glow */
    if (ev && ev.type === "hotchapter") {
      ctx.save();
      ctx.shadowColor = "#f6a100";
      ctx.shadowBlur = 18;
      ctx.fillStyle = "#1c2733";
      roundRect(px - 2, py - 2, pw + 4, ph + 4, 22);
      ctx.fill();
      ctx.restore();
    }
    /* body */
    ctx.fillStyle = "#1c2733";
    roundRect(px, py, pw, ph, 20);
    ctx.fill();
    /* screen */
    ctx.fillStyle = "#f7f9fb";
    roundRect(px + 7, py + 10, pw - 14, ph - 20, 12);
    ctx.fill();

    /* clip to screen for app content */
    ctx.save();
    roundRect(px + 7, py + 10, pw - 14, ph - 20, 12);
    ctx.clip();

    var sx = px + 7, sy = py + 10, sw = pw - 14, sh = ph - 20;
    /* app header */
    ctx.fillStyle = app.color;
    ctx.fillRect(sx, sy, sw, 44);
    ctx.fillStyle = "#fff";
    ctx.font = "800 16px -apple-system, 'PingFang SC', sans-serif";
    ctx.textAlign = "center";
    ctx.fillText(app.name + (app.mult > 1 ? " ×" + app.mult : ""), sx + sw / 2, sy + 28);

    var cy = sy + 44; /* content top */
    drawAppContent(app.id, sx, cy, sw, sh - 44);

    /* redpack overlay */
    if (ev && ev.type === "redpack") {
      var rp = 1 - ev.t / ev.dur;
      ctx.fillStyle = "rgba(20,20,26,.45)";
      ctx.fillRect(sx, cy, sw, sh - 44);
      ctx.fillStyle = "#d4382c";
      roundRect(sx + sw / 2 - 34, cy + 52, 68, 88, 10);
      ctx.fill();
      ctx.fillStyle = "#f6c445";
      ctx.beginPath();
      ctx.arc(sx + sw / 2, cy + 96, 15, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = "#d4382c";
      ctx.font = "900 16px -apple-system, 'PingFang SC', sans-serif";
      ctx.fillText("开", sx + sw / 2, cy + 102);
      ctx.fillStyle = "#f6c445";
      ctx.font = "700 11px -apple-system, 'PingFang SC', sans-serif";
      ctx.fillText("松手再按住 " + Math.ceil(ev.dur - ev.t) + "s", sx + sw / 2, cy + 160);
      ctx.fillStyle = "rgba(246,196,69," + (0.5 + 0.5 * rp) + ")";
      ctx.fillRect(sx, cy + sh - 50, sw * rp, 4);
    }
    ctx.restore();
  }

  function drawAppContent(id, sx, cy, sw, ch) {
    var cx = sx + sw / 2;
    ctx.textAlign = "center";
    if (id === "xhs") {
      /* image grid + hearts */
      var t = Math.floor(elapsed * 1.5) % 4;
      for (var i = 0; i < 4; i++) {
        var gx = sx + 8 + (i % 2) * (sw / 2 - 6);
        var gy = cy + 10 + Math.floor(i / 2) * 62;
        ctx.fillStyle = ["#f8c8c4", "#c4dcf8", "#f8e8c4", "#d8c4f8"][i];
        roundRect(gx, gy, sw / 2 - 16, 54, 6);
        ctx.fill();
        if (i === t) {
          ctx.fillStyle = "#e84c3d";
          ctx.font = "700 13px -apple-system, sans-serif";
          ctx.fillText("♥", gx + 14, gy + 20);
        }
      }
      ctx.fillStyle = "rgba(47,58,68,.7)";
      ctx.font = "400 11px -apple-system, 'PingFang SC', sans-serif";
      ctx.fillText("集美们，这个工位也太好拍了", cx, cy + 148);
    } else if (id === "lc") {
      ctx.fillStyle = "#1d2b38";
      ctx.fillRect(sx, cy, sw, ch);
      var colors = ["#7ee787", "#79c0ff", "#d2a8ff", "#ffa657"];
      for (var j = 0; j < 7; j++) {
        ctx.fillStyle = colors[j % 4];
        var lw = 24 + ((j * 37 + Math.floor(elapsed * 3) * 11) % 70);
        roundRect(sx + 10 + (j % 2) * 12, cy + 12 + j * 16, lw, 6, 3);
        ctx.fill();
      }
      if (Math.floor(elapsed) % 4 < 2) {
        ctx.fillStyle = "#2da44e";
        roundRect(sx + 10, cy + ch - 34, sw - 20, 24, 6);
        ctx.fill();
        ctx.fillStyle = "#fff";
        ctx.font = "800 12px -apple-system, 'PingFang SC', sans-serif";
        ctx.fillText("Accepted ·  beats 98%", cx, cy + ch - 18);
      }
    } else if (id === "boss") {
      var msgs = [
        ["hr", "你好，考虑机会吗？"],
        ["me", "在在职看机会"],
        ["hr", "方便发份简历吗"],
        ["hr", "薪资期望多少？"]
      ];
      var n = 2 + (Math.floor(elapsed / 2) % 3);
      for (var m = 0; m < n && m < 4; m++) {
        var mine = msgs[m][0] === "me";
        ctx.fillStyle = mine ? "#3a7bd5" : "#eceff3";
        var bw = 92;
        var bx2 = mine ? sx + sw - 10 - bw : sx + 10;
        roundRect(bx2, cy + 12 + m * 34, bw, 26, 8);
        ctx.fill();
        ctx.fillStyle = mine ? "#fff" : "#2f3a44";
        ctx.font = "400 11px -apple-system, 'PingFang SC', sans-serif";
        ctx.fillText(msgs[m][1], bx2 + bw / 2, cy + 29 + m * 34);
      }
      ctx.fillStyle = "rgba(47,58,68,.55)";
      ctx.font = "400 10px -apple-system, 'PingFang SC', sans-serif";
      ctx.fillText("刚刚又投了 3 份简历", cx, cy + ch - 14);
    } else if (id === "qd") {
      ctx.fillStyle = "#f3e9d2";
      ctx.fillRect(sx, cy, sw, ch);
      ctx.fillStyle = "rgba(90,70,40,.85)";
      ctx.font = "700 12px -apple-system, 'PingFang SC', sans-serif";
      ctx.fillText("第 1024 章 · 摸鱼仙尊", cx, cy + 20);
      ctx.fillStyle = "rgba(90,70,40,.35)";
      for (var q = 0; q < 8; q++) {
        var qw = sw - 26 - ((q * 41) % 34);
        roundRect(sx + 12, cy + 36 + q * 18, qw, 7, 3);
        ctx.fill();
      }
      ctx.fillStyle = "rgba(90,70,40,.5)";
      ctx.font = "400 10px -apple-system, sans-serif";
      ctx.fillText((37 + Math.floor(elapsed / 3)) % 100 + "%", cx, cy + ch - 10);
    } else if (id === "qun") {
      var qmsgs = ["速报：老板在巡楼", "谁有下午茶拼单", "周五团建请假攻略", "别聊了，老板来了"];
      for (var b = 0; b < 4; b++) {
        ctx.fillStyle = "#ece9f3";
        roundRect(sx + 10, cy + 10 + b * 36, sw - 34, 28, 8);
        ctx.fill();
        ctx.fillStyle = "#8a6fa8";
        ctx.beginPath();
        ctx.arc(sx + 22, cy + 24 + b * 36, 7, 0, Math.PI * 2);
        ctx.fill();
        ctx.fillStyle = "#4a4458";
        ctx.font = "400 10px -apple-system, 'PingFang SC', sans-serif";
        ctx.textAlign = "left";
        ctx.fillText(qmsgs[b], sx + 36, cy + 28 + b * 36);
        ctx.textAlign = "center";
      }
      ctx.fillStyle = "#d4382c";
      ctx.font = "700 11px -apple-system, 'PingFang SC', sans-serif";
      ctx.fillText("@所有人 的次数：99+", cx, cy + ch - 12);
    } else if (id === "mt") {
      ctx.fillStyle = "#e8f2e4";
      ctx.fillRect(sx, cy, sw, ch);
      /* route */
      ctx.strokeStyle = "#9abf92";
      ctx.lineWidth = 4;
      ctx.beginPath();
      ctx.moveTo(sx + 16, cy + ch - 30);
      ctx.quadraticCurveTo(cx, cy + 40, sx + sw - 22, cy + 26);
      ctx.stroke();
      /* rider dot */
      var rp2 = (elapsed * 0.15) % 1;
      var rx = sx + 16 + (sw - 38) * rp2;
      var ry = cy + ch - 30 - (ch - 56) * rp2 * (0.7 + 0.3 * Math.sin(rp2 * 3));
      ctx.fillStyle = "#f6a100";
      ctx.beginPath();
      ctx.arc(rx, ry, 8, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = "#2f3a44";
      ctx.font = "400 11px -apple-system, 'PingFang SC', sans-serif";
      ctx.fillText("骑手距你 800m · 预计 12:30 送达", cx, cy + ch - 10);
    } else { /* dy 短视频 */
      ctx.fillStyle = "#161823";
      ctx.fillRect(sx, cy, sw, ch);
      /* danmaku */
      ctx.font = "400 11px -apple-system, 'PingFang SC', sans-serif";
      var dm = ["哈哈哈哈哈", "真实", "学会了", "bgm 好评", "前排"];
      for (var d = 0; d < 3; d++) {
        var dx = sx + sw - ((elapsed * 60 + d * 90) % (sw + 90));
        ctx.fillStyle = "rgba(255,255,255,.85)";
        ctx.textAlign = "left";
        ctx.fillText(dm[(d + Math.floor(elapsed)) % dm.length], dx, cy + 24 + d * 30);
        ctx.textAlign = "center";
      }
      /* hearts */
      var hy = cy + ch - 30 - ((elapsed * 40) % 60);
      ctx.fillStyle = "#e84c3d";
      ctx.font = "700 14px -apple-system, sans-serif";
      ctx.fillText("♥", sx + sw - 18, hy);
      ctx.fillStyle = "rgba(255,255,255,.7)";
      ctx.font = "400 11px -apple-system, 'PingFang SC', sans-serif";
      ctx.fillText("《实习生的自我修养》", cx, cy + ch - 14);
    }
  }

  /* ---------- combo popup ---------- */
  var comboTimer = null;
  function showCombo() {
    el("combo-n").textContent = combo;
    el("combo").classList.remove("hidden");
    if (comboTimer) clearTimeout(comboTimer);
    comboTimer = setTimeout(function () {
      el("combo").classList.add("hidden");
    }, 1200);
  }

  /* ---------- loop ---------- */
  function loop(t) {
    var dt = Math.min((t - lastTime) / 1000 || 0, 1 / 30);
    lastTime = t;
    if (state === "play") step(dt);
    render();
    requestAnimationFrame(loop);
  }

  /* ---------- flow ---------- */
  function showOnly(id) {
    ["start-overlay", "select-overlay", "clear-overlay", "over-overlay", "img-overlay"].forEach(function (o) {
      el(o).classList.toggle("hidden", o !== id);
    });
  }

  function gotoSelect() {
    state = "select";
    buildLevelList();
    showOnly("select-overlay");
  }

  function buildLevelList() {
    var list = el("lv-list");
    list.innerHTML = "";
    LEVELS.forEach(function (L, i) {
      var locked = !L.endless && i + 1 > unlocked;
      var card = document.createElement("button");
      card.className = "lv-card" + (locked ? " locked" : "") + (L.endless ? " endless" : "");
      var goal = L.endless ? "无尽 · 最佳 " + best : "目标 " + L.target + " 摸鱼值";
      card.innerHTML =
        '<span class="lv-no">' + (L.endless ? "∞" : "第 " + (i + 1) + " 关") + "</span>" +
        '<span class="lv-name">' + L.name + "</span>" +
        '<span class="lv-sub">' + (locked ? "通关上一关解锁" : L.sub) + "</span>" +
        '<span class="lv-goal">' + goal + "</span>";
      if (!locked) {
        card.addEventListener("click", function () { startGame(i); });
      }
      list.appendChild(card);
    });
  }

  function startGame(idx) {
    startBgm();
    resetGame(idx);
    state = "play";
    showOnly(null);
  }

  function endingFor(sc, ms) {
    if (ms >= 360000) return { t: "摸鱼之神", c: "产出 0 行代码，工资照拿，时薪 +∞" };
    if (ms >= 180000) return { t: "摸鱼老手", c: "带薪刷题，秋招有路子" };
    if (ms >= 60000) return { t: "被 mentor 约谈", c: "转正答辩自求多福" };
    return { t: "实习第一周就被优化", c: "摸鱼要讲基本法，先练反应再上岗" };
  }

  function levelClear() {
    state = "clear";
    slacking = false;
    if (lvIdx + 1 >= unlocked && unlocked < 5) {
      unlocked = Math.min(5, lvIdx + 2);
      storage.set("moyu_unlocked", String(unlocked));
    }
    var fs = Math.floor(score);
    el("clear-title").textContent = "第 " + (lvIdx + 1) + " 关 · 过关";
    el("clear-score").textContent = fs;
    el("clear-cat").textContent = "摸鱼 " + fmtTime(slackMs) + " · 最高连击 x" + maxCombo;
    el("clear-comment").textContent = lvIdx + 1 < 5
      ? "下一关：" + LEVELS[lvIdx + 1].name + " · " + LEVELS[lvIdx + 1].sub
      : "五关全通！去无尽模式冲击摸鱼之神";
    el("next-btn").textContent = lvIdx + 1 < 5 ? "下一关" : "挑战无尽模式";
    showOnly("clear-overlay");
  }

  function gameOver() {
    if (state !== "play") return;
    state = "over";
    slacking = false;
    var fs = Math.floor(score);
    var isRecord = false;
    if (lv.endless) {
      isRecord = fs > best;
      if (isRecord) {
        best = fs;
        storage.set("moyu_best", String(best));
      }
    }
    var ending = endingFor(fs, slackMs);
    el("ending-title").textContent = lv.endless ? ending.t : "第 " + (lvIdx + 1) + " 关 · 被抬走了";
    el("final-score").textContent = fs;
    el("final-time").textContent = fmtTime(slackMs);
    el("final-combo").textContent = maxCombo;
    el("new-record").classList.toggle("show", isRecord);
    el("over-comment").textContent = lv.endless ? ending.c : "目标 " + lv.target + "，还差 " + Math.max(0, lv.target - fs) + "，再摸一局";
    showOnly("over-overlay");
  }

  /* ---------- result image ---------- */
  function buildResultImage() {
    var w = 640, h = 800;
    var c = document.createElement("canvas");
    c.width = w;
    c.height = h;
    var g2 = c.getContext("2d");

    var grad = g2.createLinearGradient(0, 0, 0, h);
    grad.addColorStop(0, "#d9e6ef");
    grad.addColorStop(1, "#aec6d6");
    g2.fillStyle = grad;
    g2.fillRect(0, 0, w, h);

    /* boss watermark */
    g2.globalAlpha = 0.12;
    g2.fillStyle = "#3d4a5c";
    g2.beginPath();
    g2.arc(w - 110, 140, 90, 0, Math.PI * 2);
    g2.fill();
    g2.globalAlpha = 1;

    var cleared = state === "clear";
    var ending = endingFor(Math.floor(score), slackMs);
    g2.textAlign = "center";
    g2.fillStyle = "#2f3a44";
    g2.font = "900 56px -apple-system, 'PingFang SC', sans-serif";
    g2.fillText("实习摸鱼模拟器", w / 2, 110);

    g2.font = "700 26px -apple-system, 'PingFang SC', sans-serif";
    g2.fillStyle = "rgba(47,58,68,.6)";
    g2.fillText(lv.endless ? "无尽模式" : "第 " + (lvIdx + 1) + " 关 · " + lv.name, w / 2, 162);

    g2.font = "900 44px -apple-system, 'PingFang SC', sans-serif";
    g2.fillStyle = cleared ? "#2da44e" : "#d4382c";
    g2.fillText(cleared ? "过关！" : (lv.endless ? ending.t : "被抬走了"), w / 2, 230);

    g2.font = "400 26px -apple-system, 'PingFang SC', sans-serif";
    g2.fillStyle = "rgba(47,58,68,.6)";
    g2.fillText("本局摸鱼值", w / 2, 300);

    g2.font = "900 120px -apple-system, 'PingFang SC', sans-serif";
    g2.fillStyle = "#2b5ea8";
    g2.fillText(String(Math.floor(score)), w / 2, 420);

    g2.font = "700 30px -apple-system, 'PingFang SC', sans-serif";
    g2.fillStyle = "#2f3a44";
    g2.fillText("摸鱼 " + fmtTime(slackMs) + " · 最高连击 x" + maxCombo, w / 2, 500);

    /* phone motif */
    g2.fillStyle = "#1c2733";
    roundRectOn(g2, w / 2 - 70, 545, 140, 200, 18);
    g2.fill();
    g2.fillStyle = "#f7f9fb";
    roundRectOn(g2, w / 2 - 63, 552, 126, 186, 10);
    g2.fill();
    g2.fillStyle = "#2da44e";
    roundRectOn(g2, w / 2 - 63, 552, 126, 40, 10);
    g2.fill();
    g2.fillStyle = "#fff";
    g2.font = "800 18px -apple-system, 'PingFang SC', sans-serif";
    g2.fillText("LeetCode ×2", w / 2, 580);
    g2.fillStyle = "rgba(47,58,68,.7)";
    g2.font = "400 14px -apple-system, 'PingFang SC', sans-serif";
    g2.fillText("带薪刷题", w / 2, 625);
    g2.fillText("秋招有路子", w / 2, 648);

    g2.font = "400 22px -apple-system, 'PingFang SC', sans-serif";
    g2.fillStyle = "rgba(47,58,68,.55)";
    g2.fillText(cleared ? "按住摸鱼，松手装忙，你也可以" : ending.c, w / 2, 775);

    return c.toDataURL("image/png");
  }

  function roundRectOn(g2, x, y, w, h, r) {
    g2.beginPath();
    g2.moveTo(x + r, y);
    g2.arcTo(x + w, y, x + w, y + h, r);
    g2.arcTo(x + w, y + h, x, y + h, r);
    g2.arcTo(x, y + h, x, y, r);
    g2.arcTo(x, y, x + w, y, r);
    g2.closePath();
  }

  function saveResult() {
    var url;
    try {
      url = buildResultImage();
    } catch (e) {
      toast("生成战绩图失败");
      return;
    }
    var bridge = window.xhs && window.xhs.miniTool;
    if (bridge && typeof bridge.saveImageToPhotosAlbum === "function") {
      try {
        bridge.saveImageToPhotosAlbum({ filePath: url });
        toast("已保存到相册");
        return;
      } catch (e) { /* fall through to manual save */ }
    }
    el("result-img").src = url;
    el("img-overlay").classList.remove("hidden");
  }

  /* ---------- toast ---------- */
  var toastTimer = null;
  function toast(msg) {
    var t = el("toast");
    t.textContent = msg;
    t.classList.remove("hidden");
    if (toastTimer) clearTimeout(toastTimer);
    toastTimer = setTimeout(function () { t.classList.add("hidden"); }, 1600);
  }

  /* ---------- bindings ---------- */
  el("start-btn").addEventListener("click", function () {
    startBgm();
    gotoSelect();
  });
  el("sound-btn").addEventListener("click", toggleBgm);
  updateSoundButton();
  el("select-back").addEventListener("click", function () {
    state = "start";
    showOnly("start-overlay");
  });
  el("retry-btn").addEventListener("click", function () { startGame(lvIdx); });
  el("over-select-btn").addEventListener("click", gotoSelect);
  el("next-btn").addEventListener("click", function () {
    startGame(lvIdx + 1 < 5 ? lvIdx + 1 : 5);
  });
  el("clear-retry-btn").addEventListener("click", function () { startGame(lvIdx); });
  el("clear-select-btn").addEventListener("click", gotoSelect);
  el("save-btn").addEventListener("click", saveResult);
  el("clear-save-btn").addEventListener("click", saveResult);
  el("img-close").addEventListener("click", function () {
    el("img-overlay").classList.add("hidden");
  });
  el("version").textContent = "v" + VERSION;

  document.addEventListener("gesturestart", function (e) { e.preventDefault(); });
  document.addEventListener("dblclick", function (e) { e.preventDefault(); });

  /* ---------- debug hooks (for automated testing) ---------- */
  window.__moyu = {
    get state() { return state; },
    get score() { return score; },
    get strikes() { return strikes; },
    get slacking() { return slacking; },
    get bossState() { return boss.state; },
    get hrState() { return hr.state; },
    get mailActive() { return mail.active; },
    get evType() { return ev ? ev.type : null; },
    get unlocked() { return unlocked; },
    get audio() { return { context: bgmCtx ? bgmCtx.state : "none", decoded: !!bgmBufferPromise, playing: !!bgmSource, muted: bgmMuted, gain: bgmGain ? bgmGain.gain.value : null }; },
    start: function (i) { startGame(i); },
    setScore: function (v) { score = v; updateHud(); },
    forceWarn: function () { boss.state = "warn"; boss.t = 0; boss.dur = 1.2; },
    forceStealth: function () { boss.state = "swarn"; boss.t = 0; boss.dur = 0.9; },
    forceMail: function () { mail.active = true; mail.t = 0; mail.dur = 1.2; },
    forceHrWarn: function () { if (hrOn) { hr.state = "warn"; hr.t = 0; hr.dur = 1.0; } },
    forceEvent: function (type) {
      if (type === "redpack") ev = { type: "redpack", t: 0, dur: 3.0, releasedOnce: false };
      else if (type === "hotchapter") ev = { type: "hotchapter", t: 0, dur: 5 };
    }
  };

  resetGame(0);
  requestAnimationFrame(loop);
})();
