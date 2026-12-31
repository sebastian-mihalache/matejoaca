(function () {
  "use strict";

  var state = {
    user: null,
    authMode: "login",
    allowRegistration: true,
    curriculum: null,
    status: null,
    profiles: [],
    activeProfileId: null,
    activeTopicId: null,
    currentExercise: null,
    hintIndex: 0,
    sessionDone: 0,
    sessionTarget: 6,
    tutorInteractionId: null,
    tutorPhotoBase64: null,
    tutorPhotoMime: "image/jpeg",
    parentPhotoBase64: null,
    parentPhotoMime: "image/jpeg",
    padColor: "#1d4ed8",
    voiceEngine: (function () { try { return localStorage.getItem("mj_voice_engine") || "gemini"; } catch (e) { return "gemini"; } })(),
    geminiVoice: (function () { try { return localStorage.getItem("mj_gemini_voice") || "Kore"; } catch (e) { return "Kore"; } })(),
    audioEl: null,
    audioBlobCache: {},
    localVoices: [],
    parentPinUnlocked: false,
    competitions: [],
    activeComp: null,
    compHintIndex: 0,
    compScanPhotoBase64: null,
    compScanPhotoMime: "image/jpeg",
    pendingPinTab: "parent",
    mockExam: null,
    mockIndex: 0,
    mockAnswers: {},
    mockTimerHandle: null,
    mockSecondsLeft: 0,
  };

  function $(id) {
    return document.getElementById(id);
  }

  function activeProfile() {
    for (var i = 0; i < state.profiles.length; i++) {
      if (state.profiles[i].id === state.activeProfileId) return state.profiles[i];
    }
    return state.profiles[0] || null;
  }

  function getGradeObj(gradeId) {
    if (!state.curriculum) return null;
    for (var i = 0; i < state.curriculum.grades.length; i++) {
      if (state.curriculum.grades[i].id === Number(gradeId)) return state.curriculum.grades[i];
    }
    return state.curriculum.grades[1];
  }

  // ---------------- ROMANIAN SPEECH (GOOGLE GEMINI TTS + LOCAL FALLBACK) ----------------
  function refreshLocalVoices() {
    if (!("speechSynthesis" in window)) return;
    try {
      state.localVoices = window.speechSynthesis.getVoices() || [];
    } catch (e) {
      state.localVoices = [];
    }
  }
  if ("speechSynthesis" in window) {
    refreshLocalVoices();
    if (typeof window.speechSynthesis.onvoiceschanged !== "undefined") {
      window.speechSynthesis.onvoiceschanged = refreshLocalVoices;
    }
  }

  function stopCurrentSpeech() {
    if (state.audioEl) {
      try {
        state.audioEl.pause();
        state.audioEl.currentTime = 0;
      } catch (e) {}
      state.audioEl = null;
    }
    if ("speechSynthesis" in window) {
      try { window.speechSynthesis.cancel(); } catch (e) {}
    }
  }

  function speakLocalRo(text) {
    if (!("speechSynthesis" in window) || !text) return;
    try {
      window.speechSynthesis.cancel();
      refreshLocalVoices();
      var utter = new SpeechSynthesisUtterance(text);
      utter.lang = "ro-RO";
      utter.rate = 0.94;
      var voices = state.localVoices || [];
      var roVoices = [];
      for (var i = 0; i < voices.length; i++) {
        if (voices[i].lang && voices[i].lang.toLowerCase().indexOf("ro") === 0) {
          roVoices.push(voices[i]);
        }
      }
      // Prefer Natural / Neural / Enhanced Romanian voices (Edge Alina, macOS Ioana Enhanced)
      var chosen = null;
      for (var j = 0; j < roVoices.length; j++) {
        var nm = (roVoices[j].name || "").toLowerCase();
        if (nm.indexOf("natural") !== -1 || nm.indexOf("neural") !== -1 || nm.indexOf("enhanced") !== -1 || nm.indexOf("premium") !== -1) {
          chosen = roVoices[j];
          break;
        }
      }
      if (!chosen && roVoices.length > 0) chosen = roVoices[0];
      if (chosen) utter.voice = chosen;
      window.speechSynthesis.speak(utter);
    } catch (e) {
      // Ignore if speech unavailable on very old browsers
    }
  }

  function playAudioUrl(url) {
    stopCurrentSpeech();
    var audio = new Audio(url);
    state.audioEl = audio;
    var p = audio.play();
    if (p && typeof p.catch === "function") {
      p.catch(function () {});
    }
  }

  function speakRo(text, triggerBtn) {
    if (!text) return;
    stopCurrentSpeech();

    var useGemini = state.voiceEngine === "gemini" && state.status && state.status.geminiConfigured;
    if (!useGemini) {
      speakLocalRo(text);
      return;
    }

    var cacheKey = state.geminiVoice + "|" + text;
    if (state.audioBlobCache[cacheKey]) {
      playAudioUrl(state.audioBlobCache[cacheKey]);
      return;
    }

    var origLabel = triggerBtn ? triggerBtn.textContent : null;
    if (triggerBtn) {
      triggerBtn.disabled = true;
      triggerBtn.textContent = "⏳ Voce...";
    }

    fetch("/api/tts", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        text: text,
        voice: state.geminiVoice,
      }),
    })
      .then(function (r) {
        if (!r.ok) throw new Error("TTS HTTP " + r.status);
        return r.blob();
      })
      .then(function (blob) {
        var url = URL.createObjectURL(blob);
        state.audioBlobCache[cacheKey] = url;
        playAudioUrl(url);
      })
      .catch(function () {
        // Automatic fallback to local device voice
        speakLocalRo(text);
      })
      .then(function () {
        if (triggerBtn && origLabel !== null) {
          triggerBtn.disabled = false;
          triggerBtn.textContent = origLabel;
        }
      });
  }

  // ---------------- IMAGE COMPRESSION (FAST ON OLD IPAD / 4GB SURFACE) ----------------
  function compressImageFile(file, callback) {
    var reader = new FileReader();
    reader.onload = function (ev) {
      var img = new Image();
      img.onload = function () {
        var maxSide = 1024;
        var w = img.width;
        var h = img.height;
        if (w > maxSide || h > maxSide) {
          if (w > h) {
            h = Math.round((h * maxSide) / w);
            w = maxSide;
          } else {
            w = Math.round((w * maxSide) / h);
            h = maxSide;
          }
        }
        var c = document.createElement("canvas");
        c.width = w;
        c.height = h;
        var ctx = c.getContext("2d");
        ctx.drawImage(img, 0, 0, w, h);
        var dataUrl = c.toDataURL("image/jpeg", 0.82);
        callback(dataUrl, "image/jpeg");
      };
      img.src = ev.target.result;
    };
    reader.readAsDataURL(file);
  }

  // ---------------- TABS & PARENT PIN GATE ----------------
  function switchTab(tabName) {
    if ((tabName === "parent" || tabName === "admin") && state.user && state.user.hasPin && !state.parentPinUnlocked) {
      state.pendingPinTab = tabName;
      $("pinVerifyInput").value = "";
      $("pinVerifyError").classList.add("hidden");
      $("pinModal").classList.remove("hidden");
      setTimeout(function () { $("pinVerifyInput").focus(); }, 60);
      return;
    }

    var btns = document.querySelectorAll(".tabs .tab-btn");
    for (var i = 0; i < btns.length; i++) {
      btns[i].classList.toggle("active", btns[i].getAttribute("data-tab") === tabName);
    }
    var panels = document.querySelectorAll(".tab-panel");
    for (var j = 0; j < panels.length; j++) {
      panels[j].classList.toggle("active", panels[j].id === "tab-" + tabName);
    }
    if (tabName === "concurs") loadCompetitions();
    if (tabName === "recap") renderRecap();
    if (tabName === "parent") renderParentSection();
    if (tabName === "admin") loadAdminMaterials();
  }

  // ---------------- CONFETTI & TROPHIES ----------------
  function launchConfetti() {
    var canvas = $("confettiCanvas");
    if (!canvas) return;
    canvas.classList.remove("hidden");
    canvas.width = window.innerWidth;
    canvas.height = window.innerHeight;
    var ctx = canvas.getContext("2d");
    var colors = ["#2563eb", "#22c55e", "#f59e0b", "#ec4899", "#8b5cf6", "#06b6d4"];
    var pieces = [];
    for (var i = 0; i < 85; i++) {
      pieces.push({
        x: Math.random() * canvas.width,
        y: -20 - Math.random() * 140,
        vx: (Math.random() - 0.5) * 4,
        vy: 3 + Math.random() * 4,
        size: 6 + Math.random() * 7,
        rot: Math.random() * 360,
        vr: (Math.random() - 0.5) * 10,
        color: colors[i % colors.length],
      });
    }
    var frames = 0;
    function tick() {
      ctx.clearRect(0, 0, canvas.width, canvas.height);
      for (var j = 0; j < pieces.length; j++) {
        var p = pieces[j];
        p.x += p.vx;
        p.y += p.vy;
        p.rot += p.vr;
        ctx.save();
        ctx.translate(p.x, p.y);
        ctx.rotate((p.rot * Math.PI) / 180);
        ctx.fillStyle = p.color;
        ctx.fillRect(-p.size / 2, -p.size / 2, p.size, p.size * 0.6);
        ctx.restore();
      }
      frames += 1;
      if (frames < 110) {
        requestAnimationFrame(tick);
      } else {
        ctx.clearRect(0, 0, canvas.width, canvas.height);
        canvas.classList.add("hidden");
      }
    }
    requestAnimationFrame(tick);
  }

  function computeBadges(prof) {
    if (!prof) return [];
    var badges = [];
    var stars = prof.stars || 0;
    var streak = prof.streak || 0;
    var sessions = prof.sessionsCompleted || 0;
    var comps = prof.competitionsSolved || 0;
    if (stars >= 1) badges.push("🌟 Primii pași");
    if (streak >= 5) badges.push("🔥 Serie 5+");
    if (sessions >= 1) badges.push("🏆 Campion Sesiune (" + sessions + ")");
    if (comps >= 1) badges.push("🧠 Explorator Concurs (" + comps + ")");
    if (stars >= 25) badges.push("👑 25 Steluțe");
    if (stars >= 50) badges.push("🚀 Maestru 50+");
    return badges;
  }

  function renderBadges() {
    var shelf = $("badgesShelf");
    if (!shelf) return;
    var badges = computeBadges(activeProfile());
    shelf.innerHTML = badges
      .map(function (b) { return '<span class="trophy-pill">' + escapeHtml(b) + "</span>"; })
      .join("");
  }

  // ---------------- PROFILES & HEADER ----------------
  function renderProfileSelect() {
    var sel = $("profileSelect");
    sel.innerHTML = "";
    for (var i = 0; i < state.profiles.length; i++) {
      var p = state.profiles[i];
      var g = getGradeObj(p.grade);
      var opt = document.createElement("option");
      opt.value = p.id;
      opt.textContent = p.avatar + " " + p.name + " (" + (g ? g.code : p.grade) + ")";
      if (p.id === state.activeProfileId) opt.selected = true;
      sel.appendChild(opt);
    }
    updateStatsUI();
  }

  function updateStatsUI() {
    var p = activeProfile();
    if (!p) return;
    $("starCount").textContent = String(p.stars || 0);
    $("streakCount").textContent = String(p.streak || 0);
    $("sessionCount").textContent = state.sessionDone + " / " + state.sessionTarget;
    var pct = Math.min(100, Math.round((state.sessionDone / state.sessionTarget) * 100));
    $("sessionBar").style.width = pct + "%";
    renderBadges();
  }

  // ---------------- TOPICS & EXERCISES ----------------
  function renderTopics() {
    var p = activeProfile();
    if (!p) return;
    var gradeObj = getGradeObj(p.grade);
    if (!gradeObj) return;

    $("gradeHeading").textContent = p.avatar + " " + p.name + " — " + gradeObj.name;
    $("gradeSubtitle").textContent = gradeObj.subject + " • Alege o lecție din programă și hai să ne jucăm cu numerele!";

    var grid = $("topicGrid");
    grid.innerHTML = "";

    var validTopic = false;
    for (var i = 0; i < gradeObj.topics.length; i++) {
      if (gradeObj.topics[i].id === state.activeTopicId) validTopic = true;
    }
    if (!validTopic && gradeObj.topics.length > 0) {
      state.activeTopicId = gradeObj.topics[0].id;
    }

    for (var j = 0; j < gradeObj.topics.length; j++) {
      (function (t) {
        var m = (p.mastery && p.mastery[t.id]) || { correct: 0, total: 0 };
        var btn = document.createElement("button");
        btn.type = "button";
        btn.className = "topic-chip" + (t.id === state.activeTopicId ? " active" : "");
        btn.innerHTML =
          '<div class="topic-domain">' + escapeHtml(t.domain) + "</div>" +
          '<div class="topic-title">' + escapeHtml(t.title) + "</div>" +
          '<div class="topic-stats">⭐ ' + m.correct + " / " + m.total + " corecte</div>";
        btn.onclick = function () {
          state.activeTopicId = t.id;
          renderTopics();
          loadNextExercise();
        };
        grid.appendChild(btn);
      })(gradeObj.topics[j]);
    }
  }

  function escapeHtml(str) {
    return String(str || "")
      .replace(/&/g, "&amp;")
      .replace(/</g, "&lt;")
      .replace(/>/g, "&gt;")
      .replace(/"/g, "&quot;");
  }

  function renderVisual(vis) {
    var box = $("visualBox");
    box.innerHTML = "";
    if (!vis) return;

    if (vis.type === "counting") {
      var html = '<div style="font-size:22px;line-height:1.6">';
      for (var i = 0; i < vis.a; i++) html += vis.emoji + " ";
      html += ' <strong style="margin:0 8px">' + escapeHtml(vis.op) + "</strong> ";
      for (var j = 0; j < vis.b; j++) html += vis.emoji + " ";
      html += "</div>";
      box.innerHTML = html;
      return;
    }

    if (vis.type === "compare_dots") {
      box.innerHTML =
        "<div><strong>" + vis.a + ":</strong> " + repeatStr(vis.emoji + " ", vis.a) + "</div>" +
        '<div style="margin-top:6px"><strong>' + vis.b + ":</strong> " + repeatStr(vis.emoji + " ", vis.b) + "</div>";
      return;
    }

    if (vis.type === "sequence") {
      box.innerHTML =
        '<div style="font-size:20px;font-weight:800">' +
        vis.items.map(function (x) {
          return '<span class="badge" style="margin-right:6px;font-size:18px">' + escapeHtml(x) + "</span>";
        }).join(" → ") +
        "</div>";
      return;
    }

    if (vis.type === "tens_units") {
      var rods = "";
      for (var r = 0; r < vis.tens; r++) rods += '<span class="ten-rod">10</span>';
      var cubes = "";
      for (var c = 0; c < vis.units; c++) cubes += '<span class="unit-cube">1</span>';
      box.innerHTML =
        '<div class="zu-wrap">' +
        '<div><div class="small muted">Zeci (' + vis.tens + ')</div><div class="zu-group">' + rods + "</div></div>" +
        '<div><div class="small muted">Unități (' + vis.units + ')</div><div class="zu-group">' + cubes + "</div></div>" +
        "</div>";
      return;
    }

    if (vis.type === "tens_units_op") {
      var z1 = Math.floor(vis.a / 10), u1 = vis.a % 10;
      var z2 = Math.floor(vis.b / 10), u2 = vis.b % 10;
      box.innerHTML =
        '<div style="font-size:16px;font-weight:700">' +
        '<span style="color:#2563eb">Zeci: ' + z1 + " " + vis.op + " " + z2 + "</span>" +
        ' &nbsp;|&nbsp; ' +
        '<span style="color:#d97706">Unități: ' + u1 + " " + vis.op + " " + u2 + "</span>" +
        "</div>";
      return;
    }

    if (vis.type === "ten_frame_add") {
      var frame1 = '<div class="ten-grid">';
      for (var k = 0; k < 10; k++) {
        var cls = k < vis.a ? "filled-a" : "filled-b";
        frame1 += '<div class="ten-cell ' + cls + '">' + (k < vis.a ? vis.emoji : "🟡") + "</div>";
      }
      frame1 += "</div>";
      var frame2 = '<div class="ten-grid">';
      for (var m = 0; m < 10; m++) {
        frame2 += '<div class="ten-cell ' + (m < vis.rest ? "filled-b" : "") + '">' + (m < vis.rest ? "🟡" : "") + "</div>";
      }
      frame2 += "</div>";
      box.innerHTML =
        '<div class="small muted" style="margin-bottom:8px">Completăm mai întâi cutia de 10 (' + vis.a + " + " + vis.toTen + " = 10), apoi adăugăm ce rămâne (+" + vis.rest + "):</div>" +
        "<div>" + frame1 + frame2 + "</div>";
      return;
    }

    if (vis.type === "ten_frame_sub") {
      var tenTarget = vis.targetTen || 10;
      box.innerHTML =
        '<div style="font-weight:700;font-size:16px">Pasul 1 (coborâm la ' + tenTarget + "): " +
        vis.a + " - " + vis.toTen + " = " + tenTarget + " &nbsp;→&nbsp; Pasul 2 (scădem restul): " + tenTarget + " - " + vis.rest + " = ?</div>";
      return;
    }

    if (vis.type === "balance") {
      box.innerHTML =
        '<div style="font-size:20px;font-weight:800;text-align:center">⚖️ &nbsp; ' +
        escapeHtml(vis.left) + " &nbsp; = &nbsp; " + escapeHtml(vis.right) + "</div>";
      return;
    }

    if (vis.type === "number_line") {
      var nums = "";
      for (var n = vis.min; n <= vis.max; n++) {
        var isTarget = n === vis.target;
        nums +=
          '<span style="display:inline-block;padding:4px 7px;margin:2px;border-radius:8px;font-weight:800;' +
          (isTarget ? "background:#2563eb;color:#fff" : "background:#fff;border:1px solid #cbd5e1") +
          '">' + n + "</span>";
      }
      box.innerHTML = '<div class="small muted">Axa numerelor:</div><div>' + nums + "</div>";
      return;
    }

    if (vis.type === "mul_grid") {
      var rowsHtml = '<div class="mul-grid">';
      for (var rr = 0; rr < vis.rows; rr++) {
        rowsHtml += '<div class="mul-row">' + repeatStr("<span>" + vis.emoji + "</span>", vis.cols) + "</div>";
      }
      rowsHtml += "</div>";
      box.innerHTML =
        '<div class="small muted" style="margin-bottom:6px">' + vis.rows + " rânduri × " + vis.cols + " coloane:</div>" + rowsHtml;
      return;
    }

    if (vis.type === "column_calc") {
      box.innerHTML =
        '<div class="col-calc">' +
        "<div>" + vis.a + "</div>" +
        "<div>" + vis.op + " " + vis.b + "</div>" +
        '<div class="col-calc-line">?</div>' +
        "</div>";
      return;
    }

    if (vis.type === "figurativa") {
      var fHtml = '<div class="small muted" style="margin-bottom:6px">📐 Reprezentare prin Metoda Figurativă (segmente egale):</div>';
      for (var fr = 0; fr < vis.rows.length; fr++) {
        var row = vis.rows[fr];
        fHtml += '<div class="fig-row"><span class="fig-label">' + escapeHtml(row.label) + '</span><div class="fig-segs">';
        for (var s = 0; s < row.segments; s++) fHtml += '<div class="fig-seg"></div>';
        fHtml += "</div></div>";
      }
      fHtml += '<div class="fig-total">' + escapeHtml(vis.totalLabel) + "</div>";
      box.innerHTML = fHtml;
      return;
    }

    if (vis.type === "fraction_compare") {
      function bar(numer, denom) {
        var h = '<div class="frac-row"><strong style="min-width:46px">' + numer + "/" + denom + '</strong><div class="frac-bar">';
        for (var i = 0; i < denom; i++) {
          h += '<div class="frac-slice ' + (i < numer ? "filled" : "") + '"></div>';
        }
        return h + "</div></div>";
      }
      box.innerHTML = bar(vis.a, vis.denom) + bar(vis.b, vis.denom);
      return;
    }

    if (vis.type === "rect_perimeter") {
      box.innerHTML =
        '<div class="rect-vis">' +
        "L = " + vis.L + " cm &nbsp;|&nbsp; l = " + vis.l + " cm" +
        (vis.showArea ? "<br/>(Arie = L × l)" : "<br/>(Perimetru = toate 4 laturile)") +
        "</div>";
      return;
    }

    if (vis.type === "steps_card") {
      box.innerHTML =
        '<ul class="steps-list">' +
        vis.steps.map(function (st) { return "<li>" + escapeHtml(st) + "</li>"; }).join("") +
        "</ul>";
      return;
    }

    if (vis.type === "badge") {
      box.innerHTML = '<div style="font-size:17px;font-weight:800;text-align:center">' + escapeHtml(vis.text) + "</div>";
    }
  }

  function repeatStr(str, times) {
    var out = "";
    for (var i = 0; i < times; i++) out += str;
    return out;
  }

  function loadNextExercise(customTopicId) {
    var p = activeProfile();
    if (!p) return;
    var topicId = customTopicId || state.activeTopicId || "";
    var url = "/api/exercise?grade=" + encodeURIComponent(p.grade) + "&topic=" + encodeURIComponent(topicId) + "&theme=" + encodeURIComponent(p.theme || "general");
    fetch(url)
      .then(function (r) { return r.json(); })
      .then(function (ex) {
        state.currentExercise = ex;
        state.hintIndex = 0;
        renderExercise(ex);
      });
  }

  function renderExercise(ex) {
    var gradeObj = getGradeObj(ex.grade);
    var topicTitle = ex.topicId;
    if (gradeObj) {
      for (var i = 0; i < gradeObj.topics.length; i++) {
        if (gradeObj.topics[i].id === ex.topicId) topicTitle = gradeObj.topics[i].title;
      }
    }
    $("exerciseTopicBadge").textContent = topicTitle;
    $("exercisePrompt").textContent = ex.prompt;
    $("feedbackBox").className = "feedback-box hidden";
    $("hintBox").className = "hint-box hidden";
    $("inlineParentTip").className = "parent-tip-box hidden";
    $("answerInput").value = "";

    renderVisual(ex.visual);

    var choicesBox = $("choicesBox");
    choicesBox.innerHTML = "";
    if (ex.choices && ex.choices.length) {
      for (var j = 0; j < ex.choices.length; j++) {
        (function (choice) {
          var btn = document.createElement("button");
          btn.type = "button";
          btn.className = "choice-btn";
          btn.textContent = choice;
          btn.onclick = function () {
            checkAnswer(choice, btn);
          };
          choicesBox.appendChild(btn);
        })(ex.choices[j]);
      }
    }
  }

  function normalizeAns(s) {
    return String(s || "").trim().toLowerCase().replace(/\s+/g, " ");
  }

  function checkAnswer(given, clickedBtn) {
    var ex = state.currentExercise;
    var p = activeProfile();
    if (!ex || !p) return;

    var isCorrect = normalizeAns(given) === normalizeAns(ex.answer);
    var fb = $("feedbackBox");
    fb.classList.remove("hidden", "ok", "err");

    var sessionJustFinished = false;
    if (isCorrect) {
      if (clickedBtn) clickedBtn.classList.add("correct");
      fb.classList.add("ok");
      state.sessionDone += 1;
      if (state.sessionDone >= state.sessionTarget) {
        sessionJustFinished = true;
        state.sessionDone = 0;
        launchConfetti();
        fb.innerHTML = "🏆 FELICITĂRI! Ai terminat toată sesiunea de 6 exerciții! " + escapeHtml(ex.explanation) +
          ' <button type="button" class="btn btn-primary btn-sm" style="margin-left:10px" id="quickNextBtn">Sesiune nouă →</button>';
        speakRo("Felicitări! Ai terminat toată sesiunea! Ești un campion!");
      } else {
        if ((p.streak || 0) + 1 === 5) launchConfetti();
        fb.innerHTML = "🎉 Bravo! Răspuns corect! " + escapeHtml(ex.explanation) +
          ' <button type="button" class="btn btn-primary btn-sm" style="margin-left:10px" id="quickNextBtn">Următorul →</button>';
        speakRo("Bravo! Răspuns corect!");
      }
      var qn = $("quickNextBtn");
      if (qn) qn.onclick = function () { loadNextExercise(); };
    } else {
      if (clickedBtn) clickedBtn.classList.add("wrong");
      fb.classList.add("err");
      fb.textContent = "💛 Aproape! Nu-i nimic — apasă pe «Dă-mi un indiciu» și mai încearcă o dată!";
      speakRo("Aproape! Încearcă cu un indiciu!");
    }

    fetch("/api/attempt", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        profileId: p.id,
        topicId: ex.topicId,
        correct: isCorrect,
        sessionCompleted: sessionJustFinished,
        prompt: ex.prompt,
        expected: ex.answer,
        given: given,
      }),
    })
      .then(function (r) { return r.json(); })
      .then(function (res) {
        if (res && res.profile) {
          for (var i = 0; i < state.profiles.length; i++) {
            if (state.profiles[i].id === res.profile.id) state.profiles[i] = res.profile;
          }
          updateStatsUI();
          renderTopics();
        }
      });
  }

  // ---------------- SCRATCHPAD CANVAS (TOUCH / STYLUS / MOUSE) ----------------
  function initScratchpad() {
    var canvas = $("scratchCanvas");
    var ctx = canvas.getContext("2d");
    var drawing = false;

    function getPos(e) {
      var rect = canvas.getBoundingClientRect();
      var clientX = e.touches ? e.touches[0].clientX : e.clientX;
      var clientY = e.touches ? e.touches[0].clientY : e.clientY;
      return {
        x: ((clientX - rect.left) * canvas.width) / rect.width,
        y: ((clientY - rect.top) * canvas.height) / rect.height,
      };
    }

    function start(e) {
      e.preventDefault();
      drawing = true;
      var pos = getPos(e);
      ctx.beginPath();
      ctx.moveTo(pos.x, pos.y);
      ctx.strokeStyle = state.padColor;
      ctx.lineWidth = 3.5;
      ctx.lineCap = "round";
      ctx.lineJoin = "round";
    }

    function move(e) {
      if (!drawing) return;
      e.preventDefault();
      var pos = getPos(e);
      ctx.lineTo(pos.x, pos.y);
      ctx.stroke();
    }

    function end() {
      drawing = false;
    }

    canvas.addEventListener("mousedown", start);
    canvas.addEventListener("mousemove", move);
    window.addEventListener("mouseup", end);
    canvas.addEventListener("touchstart", start, { passive: false });
    canvas.addEventListener("touchmove", move, { passive: false });
    canvas.addEventListener("touchend", end);

    var dots = document.querySelectorAll(".color-dot");
    for (var i = 0; i < dots.length; i++) {
      dots[i].onclick = function () {
        for (var j = 0; j < dots.length; j++) dots[j].classList.remove("active");
        this.classList.add("active");
        state.padColor = this.getAttribute("data-color");
      };
    }

    $("clearPadBtn").onclick = function () {
      ctx.clearRect(0, 0, canvas.width, canvas.height);
    };

    $("sendPadToAiBtn").onclick = function () {
      // Composite white background + canvas strokes so Gemini sees dark ink clearly
      var tmp = document.createElement("canvas");
      tmp.width = canvas.width;
      tmp.height = canvas.height;
      var tctx = tmp.getContext("2d");
      tctx.fillStyle = "#ffffff";
      tctx.fillRect(0, 0, tmp.width, tmp.height);
      tctx.drawImage(canvas, 0, 0);
      var dataUrl = tmp.toDataURL("image/jpeg", 0.85);

      state.tutorPhotoBase64 = dataUrl;
      state.tutorPhotoMime = "image/jpeg";
      $("tutorPhotoPreview").src = dataUrl;
      $("tutorPhotoPreviewWrap").classList.remove("hidden");

      var exText = state.currentExercise ? "Acesta este exercițiul meu: «" + state.currentExercise.prompt + "». Te rog verifică ciorna mea din poză și ajută-mă la pasul următor!" : "Verifică ciorna mea, te rog!";
      switchTab("tutor");
      sendTutorMessage(exText);
    };
  }

  // ---------------- TUTOR AI CHAT ----------------
  function addChatBubble(who, text) {
    var log = $("tutorChatLog");
    var div = document.createElement("div");
    div.className = "msg " + who;
    div.textContent = text;
    if (who === "bot") {
      var sp = document.createElement("button");
      sp.type = "button";
      sp.className = "msg-speak";
      sp.textContent = "🔊 Ascultă";
      sp.onclick = function () { speakRo(text, sp); };
      div.appendChild(document.createElement("br"));
      div.appendChild(sp);
    }
    log.appendChild(div);
    log.scrollTop = log.scrollHeight;
    return div;
  }

  function sendTutorMessage(text) {
    var p = activeProfile();
    if (!p) return;
    var msg = (text || "").trim();
    if (!msg && !state.tutorPhotoBase64) return;

    addChatBubble("user", (msg || "📷 [Poză cu tema]") + (state.tutorPhotoBase64 && msg ? "\n📷 [Poză atașată]" : ""));
    var waiting = addChatBubble("bot", "⏳ Mă gândesc...");

    var payload = {
      profileId: p.id,
      grade: p.grade,
      mode: "kid_tutor",
      message: msg,
      imageBase64: state.tutorPhotoBase64,
      imageMimeType: state.tutorPhotoMime,
      previousInteractionId: state.tutorInteractionId,
    };

    // Clear attached photo after sending
    state.tutorPhotoBase64 = null;
    $("tutorPhotoPreviewWrap").classList.add("hidden");
    $("tutorPhotoInput").value = "";

    fetch("/api/tutor", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(payload),
    })
      .then(function (r) { return r.json(); })
      .then(function (data) {
        waiting.remove();
        if (data.authRequired) {
          showAuthScreen("login");
          return;
        }
        if (data.error) {
          addChatBubble("bot", "⚠️ Eroare: " + data.error);
          return;
        }
        if (data.interactionId) state.tutorInteractionId = data.interactionId;
        addChatBubble("bot", data.reply);
      })
      .catch(function (err) {
        waiting.remove();
        addChatBubble("bot", "⚠️ Nu am putut contacta serverul: " + err.message);
      });
  }

  // ---------------- MOD CONCURS (GMJ / LUMINAMATH / SCANNER) ----------------
  function loadCompetitions() {
    var p = activeProfile();
    var filterVal = $("compFilterGrade").value;
    var gradeQuery = "";
    if (filterVal === "mine" && p) {
      gradeQuery = "?grade=" + encodeURIComponent(p.grade);
    } else if (filterVal !== "all" && filterVal !== "mine") {
      gradeQuery = "?grade=" + encodeURIComponent(filterVal);
    }
    if (p) $("compScanGrade").value = String(p.grade);

    fetch("/api/competitions" + gradeQuery)
      .then(function (r) { return r.json(); })
      .then(function (data) {
        state.competitions = (data && data.items) || [];
        renderCompetitionsList();
        if (state.competitions.length > 0) {
          var stillExists = false;
          if (state.activeComp) {
            for (var i = 0; i < state.competitions.length; i++) {
              if (state.competitions[i].id === state.activeComp.id) stillExists = true;
            }
          }
          if (!stillExists) selectCompetition(state.competitions[0]);
        } else {
          state.activeComp = null;
          $("compPlayerCard").classList.add("hidden");
        }
      });
  }

  function renderCompetitionsList() {
    var grid = $("compListGrid");
    grid.innerHTML = "";
    $("compCountLabel").textContent = state.competitions.length + " probleme disponibile";

    if (!state.competitions.length) {
      grid.innerHTML = '<div class="muted small">Nu există încă probleme pentru această clasă — apasă «📷 Scanează poză din concurs» sau alege «Toate clasele»!</div>';
      return;
    }

    for (var i = 0; i < state.competitions.length; i++) {
      (function (it) {
        var btn = document.createElement("button");
        btn.type = "button";
        btn.className = "topic-chip" + (state.activeComp && state.activeComp.id === it.id ? " active" : "");
        var visIcon = it.visibility === "shared" ? "🌐" : "🔒";
        btn.innerHTML =
          '<div class="topic-domain">' + visIcon + " " + escapeHtml(it.source) + " • Clasa " + it.grade + "</div>" +
          '<div class="topic-title">' + escapeHtml(it.title) + "</div>" +
          '<div class="topic-stats">de ' + escapeHtml(it.ownerName || "MateJoacă") + "</div>";
        btn.onclick = function () { selectCompetition(it); };
        grid.appendChild(btn);
      })(state.competitions[i]);
    }
  }

  function selectCompetition(item) {
    state.activeComp = item;
    state.compHintIndex = 0;
    renderCompetitionsList();

    $("compPlayerCard").classList.remove("hidden");
    $("compSourceBadge").textContent = item.source + " • Clasa " + item.grade;
    $("compVisBadge").textContent = item.visibility === "shared" ? "🌐 Comunitate (original)" : "🔒 Privat (familia ta)";
    $("compDeleteBtn").classList.toggle("hidden", !item.canDelete);
    $("compTitle").textContent = item.title;
    $("compPrompt").textContent = item.prompt;
    $("compTrapBox").classList.add("hidden");
    $("compTrapBox").textContent = "🔍 Capcana de atenție: " + (item.trapWarning || "");
    $("compFeedbackBox").className = "feedback-box hidden";
    $("compHintBox").classList.add("hidden");
    $("compParentTipBox").classList.add("hidden");

    var box = $("compChoicesBox");
    box.innerHTML = "";
    var choices = item.choices || [];
    for (var i = 0; i < choices.length; i++) {
      (function (ch) {
        var btn = document.createElement("button");
        btn.type = "button";
        btn.className = "choice-btn";
        btn.textContent = ch;
        btn.onclick = function () { checkCompetitionAnswer(ch, btn); };
        box.appendChild(btn);
      })(choices[i]);
    }
  }

  function checkCompetitionAnswer(given, btn) {
    var item = state.activeComp;
    var p = activeProfile();
    if (!item || !p) return;

    var ok = normalizeAns(given) === normalizeAns(item.answer);
    var fb = $("compFeedbackBox");
    fb.classList.remove("hidden", "ok", "err");

    if (ok) {
      if (btn) btn.classList.add("correct");
      fb.classList.add("ok");
      fb.textContent = "🏆 Excelent! Ai trecut testul de concurs! " + item.explanation;
      launchConfetti();
      speakRo("Excelent! Ai rezolvat problema de concurs!");
    } else {
      if (btn) btn.classList.add("wrong");
      fb.classList.add("err");
      fb.textContent = "💛 Atenție la capcană! Apasă pe «🔍 Capcana de atenție» sau «💡 Indiciu» și mai încearcă!";
      speakRo("Atenție la capcană! Încearcă un indiciu!");
    }

    fetch("/api/attempt", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        profileId: p.id,
        topicId: "concurs-g" + item.grade,
        correct: ok,
        isCompetition: true,
        prompt: "[Concurs] " + item.title + ": " + item.prompt,
        expected: item.answer,
        given: given,
      }),
    })
      .then(function (r) { return r.json(); })
      .then(function (res) {
        if (res && res.profile) {
          for (var i = 0; i < state.profiles.length; i++) {
            if (state.profiles[i].id === res.profile.id) state.profiles[i] = res.profile;
          }
          updateStatsUI();
        }
      });
  }

  // ---------------- SIMULARE TEST / CONCURS ----------------
  function setConcursSubMode(mode) {
    var isExam = mode === "exam";
    $("compModeTrainBtn").className = "btn btn-sm " + (isExam ? "btn-soft" : "btn-primary");
    $("compModeExamBtn").className = "btn btn-sm " + (isExam ? "btn-primary" : "btn-soft");
    $("mockExamPanel").classList.toggle("hidden", !isExam);
    $("compTrainControls").classList.toggle("hidden", isExam);
    if (isExam) {
      $("compPlayerCard").classList.add("hidden");
    } else if (state.activeComp) {
      $("compPlayerCard").classList.remove("hidden");
    }
  }

  function stopMockTimer() {
    if (state.mockTimerHandle) {
      clearInterval(state.mockTimerHandle);
      state.mockTimerHandle = null;
    }
  }

  function formatMmSs(sec) {
    var m = Math.floor(sec / 60);
    var s = sec % 60;
    return (m < 10 ? "0" : "") + m + ":" + (s < 10 ? "0" : "") + s;
  }

  function startMockExam(opts) {
    var p = activeProfile();
    var grade = opts && opts.grade !== undefined ? opts.grade : (p ? p.grade : 3);
    var count = opts && opts.count ? opts.count : Number($("mockCountSelect").value || 5);
    var source = opts && opts.source ? opts.source : $("mockSourceSelect").value;
    var materialId = opts && opts.materialId ? opts.materialId : "";
    var minutes = opts && opts.minutes !== undefined ? opts.minutes : Number($("mockTimerSelect").value || 0);

    fetch("/api/competitions/mock-test", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        grade: grade,
        count: count,
        source: source,
        materialId: materialId,
        theme: p ? p.theme : "general",
      }),
    })
      .then(function (r) { return r.json(); })
      .then(function (exam) {
        if (!exam || !exam.questions || !exam.questions.length) {
          alert("Nu s-au putut genera întrebări pentru simulare.");
          return;
        }
        state.mockExam = exam;
        state.mockIndex = 0;
        state.mockAnswers = {};
        $("mockExamSetup").classList.add("hidden");
        $("mockExamResult").classList.add("hidden");
        $("mockExamRunner").classList.remove("hidden");

        stopMockTimer();
        if (minutes > 0) {
          state.mockSecondsLeft = minutes * 60;
          $("mockTimerBadge").classList.remove("hidden");
          $("mockTimerBadge").textContent = "⏱️ " + formatMmSs(state.mockSecondsLeft);
          state.mockTimerHandle = setInterval(function () {
            state.mockSecondsLeft -= 1;
            $("mockTimerBadge").textContent = "⏱️ " + formatMmSs(Math.max(0, state.mockSecondsLeft));
            if (state.mockSecondsLeft <= 0) {
              finishMockExam();
            }
          }, 1000);
        } else {
          $("mockTimerBadge").classList.add("hidden");
        }

        renderMockQuestion();
      });
  }

  function renderMockQuestion() {
    var exam = state.mockExam;
    if (!exam) return;
    var q = exam.questions[state.mockIndex];
    $("mockProgressBadge").textContent = "Întrebarea " + (state.mockIndex + 1) + " / " + exam.questions.length;
    $("mockSourceTag").textContent = q.source || "Concurs";
    $("mockQTitle").textContent = q.title || "";
    $("mockQPrompt").textContent = q.prompt;

    var dots = $("mockNavDots");
    dots.innerHTML = "";
    for (var i = 0; i < exam.questions.length; i++) {
      (function (idx) {
        var b = document.createElement("button");
        b.type = "button";
        var cls = "mock-dot";
        if (idx === state.mockIndex) cls += " current";
        else if (state.mockAnswers[idx] !== undefined) cls += " answered";
        b.className = cls;
        b.textContent = String(idx + 1);
        b.onclick = function () {
          state.mockIndex = idx;
          renderMockQuestion();
        };
        dots.appendChild(b);
      })(i);
    }

    var box = $("mockChoicesBox");
    box.innerHTML = "";
    var chosen = state.mockAnswers[state.mockIndex];
    var choices = q.choices || [];
    for (var j = 0; j < choices.length; j++) {
      (function (ch) {
        var btn = document.createElement("button");
        btn.type = "button";
        btn.className = "choice-btn" + (chosen === ch ? " correct" : "");
        btn.textContent = ch;
        btn.onclick = function () {
          state.mockAnswers[state.mockIndex] = ch;
          renderMockQuestion();
        };
        box.appendChild(btn);
      })(choices[j]);
    }

    $("mockPrevBtn").disabled = state.mockIndex === 0;
    $("mockNextBtn").disabled = state.mockIndex >= exam.questions.length - 1;
  }

  function finishMockExam() {
    stopMockTimer();
    var exam = state.mockExam;
    if (!exam) return;
    $("mockExamRunner").classList.add("hidden");

    var correctCount = 0;
    var rowsHtml = "";
    for (var i = 0; i < exam.questions.length; i++) {
      var q = exam.questions[i];
      var given = state.mockAnswers[i] || "(fără răspuns)";
      var ok = normalizeAns(given) === normalizeAns(q.answer);
      if (ok) correctCount += 1;
      rowsHtml +=
        '<div class="mistake-item" style="background:' + (ok ? "#f0fdf4" : "#fef2f2") + '">' +
        "<div><strong>" + (i + 1) + ". " + escapeHtml(q.prompt) + "</strong>" +
        '<div class="small">Răspunsul tău: <strong>' + escapeHtml(given) + "</strong> • Corect: <strong>" + escapeHtml(q.answer) + "</strong></div>" +
        '<div class="small muted">' + escapeHtml(q.explanation) + "</div></div></div>";
    }

    var score = Math.round((correctCount / exam.questions.length) * 100);
    if (score >= 70) {
      launchConfetti();
      speakRo("Felicitări! Ai obținut " + score + " de puncte din 100!");
    } else {
      speakRo("Ai terminat simularea cu " + score + " de puncte! Hai să vedem ce putem învăța din greșeli!");
    }

    var resBox = $("mockExamResult");
    resBox.classList.remove("hidden");
    resBox.innerHTML =
      '<div class="card" style="background:#f8fafc">' +
      '<div class="card-header-row"><div><h3 style="margin:0">📊 Rezultat Simulare: ' + score + " / 100 puncte (" + correctCount + "/" + exam.questions.length + " corecte)</h3>" +
      '<p class="muted small">' + escapeHtml(exam.gradeName) + "</p></div>" +
      '<div class="exercise-actions">' +
      '<button id="printMockExamBtn" type="button" class="btn btn-soft btn-sm">🖨️ Printează testul</button>' +
      '<button id="newMockExamBtn" type="button" class="btn btn-primary btn-sm">🔄 Simulare nouă</button>' +
      "</div></div>" +
      '<div class="mistakes-list">' + rowsHtml + "</div></div>";

    $("newMockExamBtn").onclick = function () {
      resBox.classList.add("hidden");
      $("mockExamSetup").classList.remove("hidden");
    };
    $("printMockExamBtn").onclick = function () {
      var p = activeProfile();
      openPrintableWorksheet(
        {
          gradeName: "Simulare Concurs — " + exam.gradeName,
          items: exam.questions.map(function (q, idx) {
            return {
              number: idx + 1,
              topicTitle: q.source,
              prompt: q.prompt + (q.choices && q.choices.length ? "  [Variante: " + q.choices.join(" | ") + "]" : ""),
              answer: q.answer,
              explanation: q.explanation,
            };
          }),
        },
        p ? p.name : ""
      );
    };
  }

  // ---------------- ZONA ADMINISTRATOR (MATERIALE + CITIRE AI) ----------------
  function loadAdminMaterials() {
    if (!state.user || !state.user.isAdmin) return;
    fetch("/api/admin/materials")
      .then(function (r) { return r.json(); })
      .then(function (data) {
        if (data.error) return;
        var st = data.stats || {};
        var bg = st.byGrade || {};
        $("adminStatsGrid").innerHTML =
          '<div class="report-stat"><strong>' + (st.totalMaterials || 0) + '</strong><span>Materiale citite</span></div>' +
          '<div class="report-stat"><strong>' + (st.totalCompetitions || 0) + '</strong><span>Probleme Concurs</span></div>' +
          '<div class="report-stat"><strong>' + (st.totalUsers || 0) + '</strong><span>Conturi Părinte</span></div>' +
          '<div class="report-stat"><strong>' +
          "0:" + (bg[0] || 0) + " I:" + (bg[1] || 0) + " II:" + (bg[2] || 0) + " III:" + (bg[3] || 0) + " IV:" + (bg[4] || 0) +
          '</strong><span>Probleme pe clase</span></div>';

        var list = $("adminMaterialsList");
        list.innerHTML = "";
        var mats = data.materials || [];
        if (!mats.length) {
          list.innerHTML = '<div class="muted small">Nu ai încărcat încă niciun material. Alege PDF-uri, poze sau fișiere text mai sus și lasă AI-ul să le citească!</div>';
          return;
        }

        for (var i = 0; i < mats.length; i++) {
          (function (mat) {
            var card = document.createElement("div");
            card.className = "material-card";
            var conceptsHtml = (mat.keyConcepts || [])
              .map(function (c) { return '<span class="concept-pill">' + escapeHtml(c) + "</span>"; })
              .join("");

            card.innerHTML =
              '<div class="card-header-row"><div><strong>📄 ' + escapeHtml(mat.title) + '</strong>' +
              ' <span class="badge">Clasa ' + mat.detectedGrade + '</span>' +
              ' <span class="badge" style="margin-left:4px">' + escapeHtml(mat.source) + "</span>" +
              '<div class="small muted">Fișier: ' + escapeHtml(mat.fileName) + " • " + (mat.problemsGenerated || 0) + " probleme generate • " + (mat.visibility === "shared" ? "🌐 Public" : "🔒 Privat") + "</div></div>" +
              '<div class="exercise-actions" id="mat-act-' + mat.id + '"></div></div>' +
              '<p class="small" style="margin:8px 0 4px">' + escapeHtml(mat.summary) + "</p>" +
              "<div>" + conceptsHtml + "</div>";

            list.appendChild(card);

            var act = $("mat-act-" + mat.id);
            var genBtn = document.createElement("button");
            genBtn.type = "button";
            genBtn.className = "btn btn-soft btn-sm";
            genBtn.textContent = "✨ +3 probleme noi";
            genBtn.onclick = function () {
              genBtn.disabled = true;
              genBtn.textContent = "⏳ Generez...";
              fetch("/api/admin/materials/" + encodeURIComponent(mat.id) + "/generate", {
                method: "POST",
                headers: { "Content-Type": "application/json" },
                body: JSON.stringify({ count: 3 }),
              })
                .then(function (r) { return r.json(); })
                .then(function (res) {
                  genBtn.disabled = false;
                  genBtn.textContent = "✨ +3 probleme noi";
                  if (res.error) alert(res.error);
                  else loadAdminMaterials();
                });
            };
            act.appendChild(genBtn);

            var examBtn = document.createElement("button");
            examBtn.type = "button";
            examBtn.className = "btn btn-outline btn-sm";
            examBtn.textContent = "⏱️ Test din material";
            examBtn.onclick = function () {
              switchTab("concurs");
              setConcursSubMode("exam");
              startMockExam({ grade: mat.detectedGrade, count: 5, materialId: mat.id, minutes: 15 });
            };
            act.appendChild(examBtn);

            var delBtn = document.createElement("button");
            delBtn.type = "button";
            delBtn.className = "btn btn-ghost btn-sm";
            delBtn.textContent = "🗑️";
            delBtn.onclick = function () {
              if (!confirm("Ștergi materialul «" + mat.title + "»?")) return;
              var alsoProbs = confirm("Vrei să ștergi și problemele generate din acest material? (OK = Da, Cancel = Păstrează problemele)");
              fetch("/api/admin/materials/" + encodeURIComponent(mat.id) + "?deleteProblems=" + (alsoProbs ? "true" : "false"), {
                method: "DELETE",
              }).then(function () { loadAdminMaterials(); });
            };
            act.appendChild(delBtn);
          })(mats[i]);
        }
      });
  }

  function readFileForAdminUpload(file, cb) {
    var name = file.name || "material";
    var mime = file.type || "";
    if (!mime) {
      if (/\.pdf$/i.test(name)) mime = "application/pdf";
      else if (/\.docx$/i.test(name)) mime = "application/vnd.openxmlformats-officedocument.wordprocessingml.document";
      else if (/\.(txt|md)$/i.test(name)) mime = "text/plain";
    }
    if (mime.indexOf("image/") === 0) {
      compressImageFile(file, function (dataUrl, outMime) {
        cb({ fileName: name, mimeType: outMime, fileBase64: dataUrl, textContent: "" });
      });
      return;
    }
    if (mime === "text/plain" || /\.(txt|md)$/i.test(name)) {
      var tr = new FileReader();
      tr.onload = function (ev) {
        cb({ fileName: name, mimeType: "text/plain", fileBase64: null, textContent: String(ev.target.result || "") });
      };
      tr.readAsText(file);
      return;
    }
    var dr = new FileReader();
    dr.onload = function (ev) {
      cb({ fileName: name, mimeType: mime || "application/pdf", fileBase64: ev.target.result, textContent: "" });
    };
    dr.readAsDataURL(file);
  }

  // ---------------- PRINTABLE WORKSHEET ----------------
  function openPrintableWorksheet(ws, kidName) {
    var win = window.open("", "_blank");
    if (!win) {
      alert("Te rog permite ferestrele pop-up pentru a printa fișa!");
      return;
    }
    var today = new Date().toLocaleDateString("ro-RO");
    var html =
      '<!DOCTYPE html><html lang="ro"><head><meta charset="UTF-8"><title>Fișă de lucru — ' +
      escapeHtml(ws.gradeName) +
      '</title><style>' +
      'body{font-family:Arial,Helvetica,sans-serif;color:#111;margin:24px;line-height:1.5}' +
      '.hdr{display:flex;justify-content:space-between;border-bottom:2px solid #2563eb;padding-bottom:10px;margin-bottom:18px}' +
      '.ex{margin-bottom:20px;page-break-inside:avoid}' +
      '.ex-title{font-weight:bold;font-size:15px}' +
      '.ex-topic{font-size:11px;color:#555;margin-left:6px}' +
      '.grid-box{height:68px;margin-top:8px;border:1px solid #cbd5e1;background-image:linear-gradient(to right,#e2e8f0 1px,transparent 1px),linear-gradient(to bottom,#e2e8f0 1px,transparent 1px);background-size:18px 18px}' +
      '.barem{page-break-before:always;border-top:2px dashed #64748b;padding-top:16px}' +
      '@media print{.no-print{display:none}}' +
      '</style></head><body>' +
      '<div class="no-print" style="margin-bottom:14px"><button onclick="window.print()" style="padding:10px 18px;font-size:15px;font-weight:bold;background:#2563eb;color:#fff;border:none;border-radius:8px;cursor:pointer">🖨️ Printează / Salvează ca PDF</button></div>' +
      '<div class="hdr"><div><h2 style="margin:0">Fișă de lucru — Matematică</h2><div>' + escapeHtml(ws.gradeName) + ' • MateJoacă</div></div>' +
      '<div style="text-align:right"><div>Elev: <strong>' + escapeHtml(kidName || "________________") + '</strong></div><div>Data: ' + today + '</div></div></div>';

    for (var i = 0; i < ws.items.length; i++) {
      var it = ws.items[i];
      html +=
        '<div class="ex"><div class="ex-title">' + it.number + ". " + escapeHtml(it.prompt) +
        '<span class="ex-topic">(' + escapeHtml(it.topicTitle) + ")</span></div>" +
        '<div class="grid-box"></div></div>';
    }

    html += '<div class="barem"><h3>👨‍👩‍👧‍👦 Barem &amp; Rezolvări pentru Părinte</h3><ol>';
    for (var j = 0; j < ws.items.length; j++) {
      var ans = ws.items[j];
      html += "<li><strong>Răspuns: " + escapeHtml(ans.answer) + "</strong> — " + escapeHtml(ans.explanation) + "</li>";
    }
    html += "</ol></div></body></html>";

    win.document.open();
    win.document.write(html);
    win.document.close();
  }

  // ---------------- RECAP ----------------
  function renderRecap() {
    var p = activeProfile();
    if (!p) return;
    var gradeObj = getGradeObj(p.grade);
    var mList = $("masteryList");
    mList.innerHTML = "";

    if (gradeObj) {
      for (var i = 0; i < gradeObj.topics.length; i++) {
        (function (t) {
          var m = (p.mastery && p.mastery[t.id]) || { correct: 0, total: 0 };
          var pct = m.total > 0 ? Math.round((m.correct / m.total) * 100) : 0;
          var item = document.createElement("div");
          item.className = "mastery-item";
          item.innerHTML =
            "<div><strong>" + escapeHtml(t.title) + '</strong><div class="small muted">' +
            m.correct + " corecte din " + m.total + " (" + pct + "%)</div></div>";
          var btn = document.createElement("button");
          btn.type = "button";
          btn.className = "btn btn-soft btn-sm";
          btn.textContent = "Exersează →";
          btn.onclick = function () {
            state.activeTopicId = t.id;
            renderTopics();
            switchTab("practice");
            loadNextExercise(t.id);
          };
          item.appendChild(btn);
          mList.appendChild(item);
        })(gradeObj.topics[i]);
      }
    }

    var errList = $("mistakesList");
    errList.innerHTML = "";
    var mistakes = p.mistakes || [];
    if (!mistakes.length) {
      errList.innerHTML = '<div class="muted">🎉 Nicio greșeală rămasă de revăzut! Continuă tot așa!</div>';
      return;
    }

    for (var j = 0; j < mistakes.length; j++) {
      (function (mk) {
        var row = document.createElement("div");
        row.className = "mistake-item";
        row.innerHTML =
          '<div><strong>' + escapeHtml(mk.prompt) + '</strong><div class="small muted">Ai răspuns: ' +
          escapeHtml(mk.given) + " • Corect era: " + escapeHtml(mk.expected) + "</div></div>";
        var btn = document.createElement("button");
        btn.type = "button";
        btn.className = "btn btn-warn btn-sm";
        btn.textContent = "Reîncearcă lecția";
        btn.onclick = function () {
          state.activeTopicId = mk.topicId;
          renderTopics();
          switchTab("practice");
          loadNextExercise(mk.topicId);
        };
        row.appendChild(btn);
        errList.appendChild(row);
      })(mistakes[j]);
    }
  }

  // ---------------- PARENT MODE ----------------
  function renderParentSection() {
    var sel = $("parentGradeSelect");
    var p = activeProfile();
    if (sel.options.length === 0 && state.curriculum) {
      for (var i = 0; i < state.curriculum.grades.length; i++) {
        var g = state.curriculum.grades[i];
        var opt = document.createElement("option");
        opt.value = g.id;
        opt.textContent = g.name + " (" + g.age + ")";
        sel.appendChild(opt);
      }
    }
    if (p) sel.value = String(p.grade);
    renderGuardrails(sel.value);
    renderProfilesEditor();

    if (state.user) {
      $("loggedInUserLabel").textContent = (state.user.displayName || state.user.username) + " (@" + state.user.username + ")";
      var hasPin = Boolean(state.user.hasPin);
      $("pinClearBtn").classList.toggle("hidden", !hasPin);
      $("pinLockNowBtn").classList.toggle("hidden", !hasPin);
      $("pinStatusText").textContent = hasPin
        ? "🔒 PIN părinte activ (copiii nu pot intra în Mod Părinte fără codul de 4 cifre)."
        : "🔓 Fără PIN setat — poți pune un cod de 4 cifre ca să blochezi Mod Părinte.";
    }

    renderParentReportAndWorksheetTopics();

    if (state.status) {
      var urls = state.status.lanUrls || [];
      $("lanUrlsBox").innerHTML = urls.length
        ? urls.map(function (u) { return "<div>" + escapeHtml(u) + "</div>"; }).join("")
        : "http://localhost:" + state.status.port;
      $("aiStatusText").textContent = state.status.geminiConfigured
        ? "✅ Gemini AI activ (" + state.status.model + " + TTS: " + (state.status.ttsModel || "gemini-3.8-flash-lite-tts") + ")"
        : "⚠️ Neconfigurat — adaugă GEMINI_API_KEY în .env pentru Tutor AI, Voce Gemini & Foto";
    }

    $("voiceEngineSelect").value = state.voiceEngine;
    $("geminiVoiceSelect").value = state.geminiVoice;
    $("voiceNoteText").textContent = state.status && state.status.geminiConfigured
      ? "✅ Gemini TTS este activ! Frazele repetate se salvează automat în cache local."
      : "ℹ️ Pentru vocea naturală Google Gemini, adaugă GEMINI_API_KEY în .env (între timp se folosește vocea locală).";
  }

  function renderParentReportAndWorksheetTopics() {
    var p = activeProfile();
    var box = $("parentReportSummary");
    if (!p || !box) return;

    var totalDone = 0;
    var totalCorrect = 0;
    var m = p.mastery || {};
    var keys = Object.keys(m);
    for (var i = 0; i < keys.length; i++) {
      totalDone += m[keys[i]].total || 0;
      totalCorrect += m[keys[i]].correct || 0;
    }
    var acc = totalDone > 0 ? Math.round((totalCorrect / totalDone) * 100) : 0;
    var badgesCount = computeBadges(p).length;

    box.innerHTML =
      '<div class="report-stat"><strong>' + totalDone + '</strong><span>Exerciții lucrate</span></div>' +
      '<div class="report-stat"><strong>' + acc + '%</strong><span>Acuratețe</span></div>' +
      '<div class="report-stat"><strong>' + (p.stars || 0) + ' ⭐</strong><span>Steluțe</span></div>' +
      '<div class="report-stat"><strong>' + badgesCount + ' 🏆</strong><span>Trofee</span></div>';

    var wsSel = $("wsTopicSelect");
    var gradeObj = getGradeObj(p.grade);
    wsSel.innerHTML =
      '<option value="weak">🎯 Capitolele cu greșeli / mai slabe</option>' +
      '<option value="all">📚 Mix din toată programa (' + (gradeObj ? gradeObj.name : "") + ")</option>";
    if (gradeObj) {
      for (var t = 0; t < gradeObj.topics.length; t++) {
        var opt = document.createElement("option");
        opt.value = gradeObj.topics[t].id;
        opt.textContent = "• " + gradeObj.topics[t].title;
        wsSel.appendChild(opt);
      }
    }
  }

  function renderGuardrails(gradeId) {
    var g = getGradeObj(gradeId);
    if (!g) return;
    $("curriculumGuardrails").innerHTML =
      '<div class="guard-box">' +
      '<div class="guard-ok">✅ Metode PERMISE la ' + escapeHtml(g.name) + ":</div>" +
      "<ul>" + g.allowedMethods.map(function (m) { return "<li>" + escapeHtml(m) + "</li>"; }).join("") + "</ul>" +
      '<div class="guard-no">⛔ Ce să NU predai încă:</div>' +
      "<ul>" + g.forbiddenMethods.map(function (m) { return "<li>" + escapeHtml(m) + "</li>"; }).join("") + "</ul>" +
      "</div>";
  }

  function renderProfilesEditor() {
    var box = $("profilesEditorList");
    box.innerHTML = "";
    for (var i = 0; i < state.profiles.length; i++) {
      (function (prof) {
        var g = getGradeObj(prof.grade);
        var div = document.createElement("div");
        div.className = "profile-item";
        div.innerHTML =
          "<div><strong>" + prof.avatar + " " + escapeHtml(prof.name) + '</strong> <span class="small muted">• ' +
          (g ? g.name : "Clasa " + prof.grade) + " • ⭐ " + (prof.stars || 0) + "</span></div>";
        var actions = document.createElement("div");
        actions.style.display = "flex";
        actions.style.gap = "6px";

        var editBtn = document.createElement("button");
        editBtn.type = "button";
        editBtn.className = "btn btn-soft btn-sm";
        editBtn.textContent = "Editează";
        editBtn.onclick = function () {
          $("editProfileId").value = prof.id;
          $("newKidName").value = prof.name;
          $("newKidGrade").value = String(prof.grade);
          $("newKidTheme").value = prof.theme || "general";
          $("newKidAvatar").value = prof.avatar || "🦊";
        };
        actions.appendChild(editBtn);

        var delBtn = document.createElement("button");
        delBtn.type = "button";
        delBtn.className = "btn btn-ghost btn-sm";
        delBtn.title = "Șterge profil";
        delBtn.textContent = "🗑️";
        delBtn.onclick = function () {
          if (!confirm("Sigur vrei să ștergi profilul «" + prof.name + "»?")) return;
          fetch("/api/profiles/" + encodeURIComponent(prof.id), { method: "DELETE" })
            .then(function (r) { return r.json(); })
            .then(function (res) {
              if (!res.profiles) return;
              state.profiles = res.profiles;
              if (state.profiles.length === 0) {
                state.activeProfileId = null;
                showOnboardingScreen();
                return;
              }
              if (state.activeProfileId === prof.id) {
                state.activeProfileId = state.profiles[0].id;
              }
              renderProfileSelect();
              renderTopics();
              renderProfilesEditor();
              loadNextExercise();
            });
        };
        actions.appendChild(delBtn);

        div.appendChild(actions);
        box.appendChild(div);
      })(state.profiles[i]);
    }
  }

  // ---------------- WIRE EVENTS ----------------
  function bindEvents() {
    var tabBtns = document.querySelectorAll(".tabs .tab-btn");
    for (var i = 0; i < tabBtns.length; i++) {
      tabBtns[i].onclick = function () {
        switchTab(this.getAttribute("data-tab"));
      };
    }

    $("profileSelect").onchange = function () {
      state.activeProfileId = this.value;
      state.activeTopicId = null;
      state.tutorInteractionId = null;
      state.sessionDone = 0;
      updateStatsUI();
      renderTopics();
      loadNextExercise();
      renderParentReportAndWorksheetTopics();
      if ($("tab-concurs").classList.contains("active")) loadCompetitions();
      $("tutorChatLog").innerHTML = "";
      var p = activeProfile();
      addChatBubble("bot", "Salut, " + (p ? p.name : "") + "! 🦊 Sunt MateJoacă. Cu ce exercițiu de matematică vrei să te ajut azi?");
    };

    $("speakBtn").onclick = function () {
      if (state.currentExercise) speakRo(state.currentExercise.speechText || state.currentExercise.prompt, $("speakBtn"));
    };

    $("voiceEngineSelect").onchange = function () {
      state.voiceEngine = this.value;
      try { localStorage.setItem("mj_voice_engine", this.value); } catch (e) {}
    };

    $("geminiVoiceSelect").onchange = function () {
      state.geminiVoice = this.value;
      try { localStorage.setItem("mj_gemini_voice", this.value); } catch (e) {}
    };

    $("testVoiceBtn").onclick = function () {
      speakRo("Salut! Sunt MateJoacă și hai să rezolvăm împreună exerciții distractive la matematică!", $("testVoiceBtn"));
    };

    // Auth UI bindings
    $("showLoginTabBtn").onclick = function () { setAuthMode("login"); };
    $("showRegisterTabBtn").onclick = function () { setAuthMode("register"); };
    $("authForm").onsubmit = handleAuthSubmit;

    $("logoutBtn").onclick = doLogout;
    $("onboardLogoutBtn").onclick = doLogout;

    // Onboarding grade picker buttons
    var gradeBtns = document.querySelectorAll(".grade-pick-btn");
    for (var gb = 0; gb < gradeBtns.length; gb++) {
      gradeBtns[gb].onclick = function () {
        for (var k = 0; k < gradeBtns.length; k++) gradeBtns[k].classList.remove("active");
        this.classList.add("active");
        $("onboardKidGrade").value = this.getAttribute("data-grade");
      };
    }

    $("onboardingForm").onsubmit = function (e) {
      e.preventDefault();
      var name = $("onboardKidName").value.trim();
      if (!name) return;
      var payload = {
        name: name,
        grade: Number($("onboardKidGrade").value),
        theme: $("onboardKidTheme").value,
        avatar: $("onboardKidAvatar").value,
      };
      fetch("/api/profiles", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(payload),
      })
        .then(function (r) { return r.json(); })
        .then(function (res) {
          if (res.profiles && res.profiles.length > 0) {
            state.profiles = res.profiles;
            state.activeProfileId = res.profile ? res.profile.id : res.profiles[0].id;
            $("onboardKidName").value = "";
            enterMainApp();
          }
        });
    };

    $("onboardImportInput").onchange = function () {
      importBackupFile(this.files && this.files[0], $("onboardStatusText"), true);
      this.value = "";
    };

    $("exportDataBtn").onclick = function () {
      window.location.href = "/api/export";
      $("exportStatusText").textContent = "✅ Backup-ul JSON a fost descărcat. Îl poți importa pe noul server sau în AWS.";
    };

    $("importDataInput").onchange = function () {
      importBackupFile(this.files && this.files[0], $("exportStatusText"), false);
      this.value = "";
    };

    // Parent PIN modal & settings
    $("pinCancelBtn").onclick = function () {
      $("pinModal").classList.add("hidden");
    };

    $("pinVerifyForm").onsubmit = function (e) {
      e.preventDefault();
      var pin = $("pinVerifyInput").value.trim();
      fetch("/api/auth/verify-pin", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ pin: pin }),
      })
        .then(function (r) { return r.json().then(function (d) { return { ok: r.ok, data: d }; }); })
        .then(function (res) {
          if (!res.ok) {
            $("pinVerifyError").textContent = "⚠️ " + (res.data.error || "PIN incorect");
            $("pinVerifyError").classList.remove("hidden");
            return;
          }
          state.parentPinUnlocked = true;
          $("pinModal").classList.add("hidden");
          switchTab(state.pendingPinTab || "parent");
        });
    };

    $("pinSetForm").onsubmit = function (e) {
      e.preventDefault();
      var pin = $("pinSetInput").value.trim();
      fetch("/api/auth/pin", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ pin: pin }),
      })
        .then(function (r) { return r.json().then(function (d) { return { ok: r.ok, data: d }; }); })
        .then(function (res) {
          if (!res.ok) {
            $("pinStatusText").textContent = "⚠️ " + (res.data.error || "Eroare PIN");
            return;
          }
          state.user.hasPin = Boolean(res.data.hasPin);
          state.parentPinUnlocked = true;
          $("pinSetInput").value = "";
          renderParentSection();
        });
    };

    $("pinClearBtn").onclick = function () {
      fetch("/api/auth/pin", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ pin: "" }),
      })
        .then(function (r) { return r.json(); })
        .then(function () {
          state.user.hasPin = false;
          state.parentPinUnlocked = false;
          renderParentSection();
        });
    };

    $("pinLockNowBtn").onclick = function () {
      state.parentPinUnlocked = false;
      switchTab("practice");
    };

    // Printable worksheet generator
    $("generateWorksheetBtn").onclick = function () {
      var p = activeProfile();
      if (!p) return;
      var topic = $("wsTopicSelect").value;
      var count = $("wsCountSelect").value;
      var url =
        "/api/worksheet?grade=" + encodeURIComponent(p.grade) +
        "&topic=" + encodeURIComponent(topic) +
        "&count=" + encodeURIComponent(count) +
        "&theme=" + encodeURIComponent(p.theme || "general") +
        "&profileId=" + encodeURIComponent(p.id);
      fetch(url)
        .then(function (r) { return r.json(); })
        .then(function (ws) {
          if (ws && ws.items) openPrintableWorksheet(ws, p.name);
        });
    };

    // Competitions tab & Simulare Test bindings
    $("compModeTrainBtn").onclick = function () { setConcursSubMode("train"); };
    $("compModeExamBtn").onclick = function () { setConcursSubMode("exam"); };
    $("startMockExamBtn").onclick = function () { startMockExam(); };
    $("mockPrevBtn").onclick = function () {
      if (state.mockIndex > 0) { state.mockIndex -= 1; renderMockQuestion(); }
    };
    $("mockNextBtn").onclick = function () {
      if (state.mockExam && state.mockIndex < state.mockExam.questions.length - 1) {
        state.mockIndex += 1;
        renderMockQuestion();
      }
    };
    $("mockSpeakBtn").onclick = function () {
      if (state.mockExam) {
        var q = state.mockExam.questions[state.mockIndex];
        if (q) speakRo(q.prompt, $("mockSpeakBtn"));
      }
    };
    $("mockAbortBtn").onclick = function () {
      stopMockTimer();
      $("mockExamRunner").classList.add("hidden");
      $("mockExamSetup").classList.remove("hidden");
    };
    $("mockSubmitBtn").onclick = function () {
      finishMockExam();
    };

    // Admin tab bindings
    $("refreshAdminBtn").onclick = loadAdminMaterials;
    $("adminFilesInput").onchange = function () {
      var files = this.files || [];
      if (!files.length) {
        $("adminSelectedFiles").textContent = "";
        return;
      }
      var names = [];
      for (var i = 0; i < files.length; i++) names.push(files[i].name);
      $("adminSelectedFiles").textContent = "📎 Selectate (" + files.length + "): " + names.join(", ");
    };

    $("adminUploadBtn").onclick = function () {
      var files = $("adminFilesInput").files || [];
      var pasted = $("adminTextNotes").value.trim();
      if (!files.length && !pasted) {
        alert("Alege cel puțin un fișier (PDF, poză, DOCX, TXT) sau lipește text!");
        return;
      }
      var logEl = $("adminUploadLog");
      logEl.classList.remove("hidden");
      logEl.textContent = "⏳ Pornesc procesarea materialelor cu Gemini AI...\n";

      var btn = $("adminUploadBtn");
      btn.disabled = true;
      btn.textContent = "⏳ Procesez...";

      var queue = [];
      if (files.length > 0) {
        for (var i = 0; i < files.length; i++) queue.push({ file: files[i] });
      } else {
        queue.push({ textOnly: pasted });
      }

      var idx = 0;
      function processNext() {
        if (idx >= queue.length) {
          btn.disabled = false;
          btn.textContent = "✨ Încarcă, Citește cu AI & Generează Probleme";
          $("adminFilesInput").value = "";
          $("adminSelectedFiles").textContent = "";
          $("adminTextNotes").value = "";
          logEl.textContent += "\n🎉 Gata! Toate materialele au fost procesate și salvate în Pregătire Concursuri.";
          loadAdminMaterials();
          return;
        }
        var current = queue[idx];
        var stepNum = (idx + 1) + "/" + queue.length;
        idx += 1;

        function sendPayload(fileData) {
          logEl.textContent += "\n[" + stepNum + "] Citesc «" + fileData.fileName + "»...";
          logEl.scrollTop = logEl.scrollHeight;
          fetch("/api/admin/materials/upload", {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({
              fileName: fileData.fileName,
              mimeType: fileData.mimeType,
              fileBase64: fileData.fileBase64,
              textContent: fileData.textContent || pasted,
              gradeMode: $("adminGradeMode").value,
              source: $("adminSourceSelect").value,
              visibility: $("adminVisSelect").value,
              problemCount: Number($("adminCountSelect").value || 5),
            }),
          })
            .then(function (r) { return r.json().then(function (d) { return { ok: r.ok, data: d }; }); })
            .then(function (res) {
              if (!res.ok || res.data.error) {
                logEl.textContent += " ❌ Eroare: " + (res.data.error || "Eșec");
              } else {
                var m = res.data.material;
                logEl.textContent += " ✅ Clasa " + m.detectedGrade + " • «" + m.title + "» • +" + res.data.addedCount + " probleme!";
              }
              logEl.scrollTop = logEl.scrollHeight;
              processNext();
            })
            .catch(function (err) {
              logEl.textContent += " ❌ Eroare rețea: " + err.message;
              processNext();
            });
        }

        if (current.file) {
          readFileForAdminUpload(current.file, sendPayload);
        } else {
          sendPayload({ fileName: "notite-admin.txt", mimeType: "text/plain", fileBase64: null, textContent: current.textOnly });
        }
      }

      processNext();
    };

    $("toggleScanBoxBtn").onclick = function () {
      $("compScanWrap").classList.toggle("hidden");
    };

    $("compFilterGrade").onchange = loadCompetitions;

    $("compScanPhotoInput").onchange = function () {
      if (!this.files || !this.files[0]) return;
      compressImageFile(this.files[0], function (dataUrl, mime) {
        state.compScanPhotoBase64 = dataUrl;
        state.compScanPhotoMime = mime;
        $("compScanPreview").src = dataUrl;
        $("compScanPreviewWrap").classList.remove("hidden");
      });
    };

    $("clearCompScanPhotoBtn").onclick = function () {
      state.compScanPhotoBase64 = null;
      $("compScanPreviewWrap").classList.add("hidden");
      $("compScanPhotoInput").value = "";
    };

    $("submitCompScanBtn").onclick = function () {
      var text = $("compScanText").value.trim();
      if (!text && !state.compScanPhotoBase64) {
        $("compScanStatus").textContent = "⚠️ Încarcă o poză/scan sau scrie enunțul problemei!";
        return;
      }
      var btn = $("submitCompScanBtn");
      btn.disabled = true;
      btn.textContent = "⏳ Scanez cu AI...";
      $("compScanStatus").textContent = "⏳ Gemini analizează problema și verifică rezolvarea pentru programa românească...";

      fetch("/api/competitions/scan", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          grade: Number($("compScanGrade").value),
          source: $("compScanSource").value,
          visibility: $("compScanVisibility").value,
          text: text,
          imageBase64: state.compScanPhotoBase64,
          imageMimeType: state.compScanPhotoMime,
        }),
      })
        .then(function (r) { return r.json().then(function (d) { return { ok: r.ok, data: d }; }); })
        .then(function (res) {
          btn.disabled = false;
          btn.textContent = "✨ Scanează cu AI & Salvează";
          if (!res.ok || res.data.error) {
            $("compScanStatus").textContent = "⚠️ " + (res.data.error || "Eroare la scanare");
            return;
          }
          $("compScanText").value = "";
          state.compScanPhotoBase64 = null;
          $("compScanPreviewWrap").classList.add("hidden");
          $("compScanPhotoInput").value = "";
          $("compScanStatus").textContent = "✅ Salvat în baza de date (" + res.data.created.length + " problemă/variante create)!";
          $("compFilterGrade").value = String($("compScanGrade").value);
          loadCompetitions();
          if (res.data.created && res.data.created[0]) {
            selectCompetition(res.data.created[0]);
          }
        })
        .catch(function (err) {
          btn.disabled = false;
          btn.textContent = "✨ Scanează cu AI & Salvează";
          $("compScanStatus").textContent = "⚠️ Eroare rețea: " + err.message;
        });
    };

    $("compSpeakBtn").onclick = function () {
      if (state.activeComp) speakRo(state.activeComp.title + ". " + state.activeComp.prompt, $("compSpeakBtn"));
    };

    $("compTrapBtn").onclick = function () {
      $("compTrapBox").classList.toggle("hidden");
    };

    $("compHintBtn").onclick = function () {
      var item = state.activeComp;
      if (!item || !item.hints) return;
      var box = $("compHintBox");
      box.classList.remove("hidden");
      var idx = Math.min(state.compHintIndex, item.hints.length - 1);
      var txt = state.compHintIndex >= item.hints.length
        ? "✅ Rezolvare completă: " + item.explanation
        : "💡 Indiciul " + (idx + 1) + ": " + item.hints[idx];
      box.textContent = txt;
      speakRo(txt);
      state.compHintIndex += 1;
    };

    $("compParentTipBtn").onclick = function () {
      var item = state.activeComp;
      if (!item) return;
      var box = $("compParentTipBox");
      box.classList.toggle("hidden");
      box.innerHTML = "<strong>👨‍👩‍👧 Sfat pentru părinte:</strong> " + escapeHtml(item.parentTip || "");
    };

    $("compAskTutorBtn").onclick = function () {
      if (!state.activeComp) return;
      switchTab("tutor");
      sendTutorMessage("Ajută-mă pas cu pas la această problemă de concurs (fără să îmi dai direct răspunsul final!): " + state.activeComp.prompt);
    };

    $("compRemixBtn").onclick = function () {
      var item = state.activeComp;
      if (!item) return;
      var btn = $("compRemixBtn");
      btn.disabled = true;
      btn.textContent = "⏳ Generez...";
      fetch("/api/competitions/" + encodeURIComponent(item.id) + "/remix", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ save: true, saveShared: true }),
      })
        .then(function (r) { return r.json(); })
        .then(function (res) {
          btn.disabled = false;
          btn.textContent = "🎲 Variantă similară (AI)";
          if (res.error || !res.item) {
            alert(res.error || "Nu am putut genera varianta.");
            return;
          }
          state.competitions.unshift(res.item);
          selectCompetition(res.item);
        })
        .catch(function () {
          btn.disabled = false;
          btn.textContent = "🎲 Variantă similară (AI)";
        });
    };

    $("compDeleteBtn").onclick = function () {
      var item = state.activeComp;
      if (!item || !item.canDelete) return;
      if (!confirm("Sigur vrei să ștergi problema «" + item.title + "»?")) return;
      fetch("/api/competitions/" + encodeURIComponent(item.id), { method: "DELETE" })
        .then(function () {
          state.activeComp = null;
          loadCompetitions();
        });
    };

    $("togglePadBtn").onclick = function () {
      $("scratchpadWrap").classList.toggle("hidden");
    };

    $("nextExerciseBtn").onclick = function () {
      loadNextExercise();
    };

    $("answerForm").onsubmit = function (e) {
      e.preventDefault();
      var val = $("answerInput").value.trim();
      if (val) checkAnswer(val, null);
    };

    $("hintBtn").onclick = function () {
      var ex = state.currentExercise;
      if (!ex || !ex.hints) return;
      var box = $("hintBox");
      box.classList.remove("hidden");
      var idx = Math.min(state.hintIndex, ex.hints.length - 1);
      var text = "💡 Indiciul " + (idx + 1) + ": " + ex.hints[idx];
      if (state.hintIndex >= ex.hints.length) {
        text = "✅ Rezolvare pas cu pas: " + ex.explanation;
      }
      box.textContent = text;
      speakRo(text);
      state.hintIndex += 1;
    };

    $("showParentTipBtn").onclick = function () {
      var ex = state.currentExercise;
      if (!ex) return;
      var box = $("inlineParentTip");
      box.classList.toggle("hidden");
      box.innerHTML = "<strong>👨‍👩‍👧 Sfat pentru părinte:</strong> " + escapeHtml(ex.parentTip || "");
    };

    $("explainElseBtn").onclick = function () {
      var ex = state.currentExercise;
      if (!ex) return;
      switchTab("tutor");
      sendTutorMessage("Nu înțeleg acest exercițiu și vreau să mi-l explici altfel, foarte simplu și pas cu pas (fără să îmi dai direct răspunsul final): " + ex.prompt);
    };

    // Tutor tab
    $("resetTutorBtn").onclick = function () {
      state.tutorInteractionId = null;
      $("tutorChatLog").innerHTML = "";
      addChatBubble("bot", "Conversație nouă! 🦊 Scrie un exercițiu sau fă o poză la temă.");
    };

    var chips = document.querySelectorAll(".chip");
    for (var c = 0; c < chips.length; c++) {
      chips[c].onclick = function () {
        sendTutorMessage(this.getAttribute("data-msg"));
      };
    }

    $("tutorPhotoInput").onchange = function () {
      if (!this.files || !this.files[0]) return;
      compressImageFile(this.files[0], function (dataUrl, mime) {
        state.tutorPhotoBase64 = dataUrl;
        state.tutorPhotoMime = mime;
        $("tutorPhotoPreview").src = dataUrl;
        $("tutorPhotoPreviewWrap").classList.remove("hidden");
      });
    };

    $("clearTutorPhotoBtn").onclick = function () {
      state.tutorPhotoBase64 = null;
      $("tutorPhotoPreviewWrap").classList.add("hidden");
      $("tutorPhotoInput").value = "";
    };

    $("tutorForm").onsubmit = function (e) {
      e.preventDefault();
      var txt = $("tutorInput").value;
      $("tutorInput").value = "";
      sendTutorMessage(txt);
    };

    // Recap tab
    $("startMixRecapBtn").onclick = function () {
      var p = activeProfile();
      var g = p ? getGradeObj(p.grade) : null;
      if (!g || !g.topics.length) return;
      var randTopic = g.topics[Math.floor(Math.random() * g.topics.length)];
      state.activeTopicId = randTopic.id;
      renderTopics();
      switchTab("practice");
      loadNextExercise(randTopic.id);
    };

    // Parent tab
    $("parentGradeSelect").onchange = function () {
      renderGuardrails(this.value);
    };

    $("parentPhotoInput").onchange = function () {
      if (!this.files || !this.files[0]) return;
      compressImageFile(this.files[0], function (dataUrl, mime) {
        state.parentPhotoBase64 = dataUrl;
        state.parentPhotoMime = mime;
        $("parentPhotoPreview").src = dataUrl;
        $("parentPhotoPreviewWrap").classList.remove("hidden");
      });
    };

    $("clearParentPhotoBtn").onclick = function () {
      state.parentPhotoBase64 = null;
      $("parentPhotoPreviewWrap").classList.add("hidden");
      $("parentPhotoInput").value = "";
    };

    $("askParentCopilotBtn").onclick = function () {
      var txt = $("parentProblemInput").value.trim();
      var grade = Number($("parentGradeSelect").value);
      var out = $("parentCopilotReply");
      if (!txt && !state.parentPhotoBase64) {
        out.classList.remove("hidden");
        out.textContent = "ℹ️ Scrie mai întâi un exercițiu în căsuța de mai sus sau încarcă o poză din manual/caiet.";
        return;
      }

      out.classList.remove("hidden");
      out.textContent = "⏳ Pregătesc ghidul pentru părinte conform programei românești...";

      var p = activeProfile();
      fetch("/api/tutor", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          profileId: p ? p.id : null,
          grade: grade,
          mode: "parent_copilot",
          message: txt,
          imageBase64: state.parentPhotoBase64,
          imageMimeType: state.parentPhotoMime,
        }),
      })
        .then(function (r) { return r.json(); })
        .then(function (data) {
          out.textContent = data.error ? "⚠️ Eroare: " + data.error : data.reply;
        })
        .catch(function (err) {
          out.textContent = "⚠️ Eroare rețea: " + err.message;
        });
    };

    $("addProfileForm").onsubmit = function (e) {
      e.preventDefault();
      var payload = {
        id: $("editProfileId").value || undefined,
        name: $("newKidName").value.trim(),
        grade: Number($("newKidGrade").value),
        theme: $("newKidTheme").value,
        avatar: $("newKidAvatar").value,
      };
      fetch("/api/profiles", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(payload),
      })
        .then(function (r) { return r.json(); })
        .then(function (res) {
          if (res.profiles) {
            state.profiles = res.profiles;
            if (res.profile) state.activeProfileId = res.profile.id;
            $("editProfileId").value = "";
            $("newKidName").value = "";
            renderProfileSelect();
            renderTopics();
            renderProfilesEditor();
            loadNextExercise();
          }
        });
    };
  }

  // ---------------- AUTH & BOOTSTRAP ----------------
  function setAuthMode(mode) {
    state.authMode = mode;
    var isReg = mode === "register";
    $("showLoginTabBtn").classList.toggle("active", !isReg);
    $("showRegisterTabBtn").classList.toggle("active", isReg);
    $("authDisplayNameWrap").classList.toggle("hidden", !isReg);
    $("authSubmitBtn").textContent = isReg ? "Creează contul de părinte" : "Intră în cont";
    $("authPassword").setAttribute("autocomplete", isReg ? "new-password" : "current-password");
    $("authErrorBox").classList.add("hidden");
  }

  function doLogout() {
    fetch("/api/auth/logout", { method: "POST" }).then(function () {
      state.user = null;
      state.profiles = [];
      state.tutorInteractionId = null;
      showAuthScreen("login");
    });
  }

  function importBackupFile(file, statusEl, enterAppAfter) {
    if (!file) return;
    var reader = new FileReader();
    reader.onload = function (ev) {
      try {
        var parsed = JSON.parse(ev.target.result);
        fetch("/api/import", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify(parsed),
        })
          .then(function (r) { return r.json(); })
          .then(function (res) {
            if (res.error) {
              if (statusEl) statusEl.textContent = "⚠️ " + res.error;
              return;
            }
            state.profiles = res.profiles || [];
            if (state.profiles.length > 0) {
              state.activeProfileId = state.profiles[0].id;
              if (enterAppAfter) {
                enterMainApp();
              } else {
                renderProfileSelect();
                renderTopics();
                renderProfilesEditor();
                loadNextExercise();
              }
            }
            if (statusEl) statusEl.textContent = "✅ Backup importat cu succes! Profilurile și progresul au fost restaurate.";
          });
      } catch (err) {
        if (statusEl) statusEl.textContent = "⚠️ Fișier JSON invalid.";
      }
    };
    reader.readAsText(file);
  }

  function showAuthScreen(defaultMode) {
    $("appShell").classList.add("hidden");
    $("onboardingScreen").classList.add("hidden");
    $("authScreen").classList.remove("hidden");
    $("showRegisterTabBtn").classList.toggle("hidden", !state.allowRegistration);
    setAuthMode(defaultMode || "login");
  }

  function showOnboardingScreen() {
    $("authScreen").classList.add("hidden");
    $("appShell").classList.add("hidden");
    $("onboardingScreen").classList.remove("hidden");
    $("onboardStatusText").textContent = "";
  }

  function enterMainApp() {
    $("authScreen").classList.add("hidden");
    $("onboardingScreen").classList.add("hidden");
    $("appShell").classList.remove("hidden");
    if ($("adminTabBtn")) {
      $("adminTabBtn").classList.toggle("hidden", !(state.user && state.user.isAdmin));
    }

    renderProfileSelect();
    renderTopics();
    loadNextExercise();

    if (state.status && !state.status.geminiConfigured) {
      var b = $("aiStatusBanner");
      b.classList.remove("hidden");
      b.textContent = "ℹ️ Modul AI așteaptă cheia gratuită GEMINI_API_KEY în .env (între timp toate exercițiile din «Exersează» merg 100% offline!).";
    }

    $("tutorChatLog").innerHTML = "";
    var p = activeProfile();
    addChatBubble("bot", "Salut, " + (p ? p.name : "") + "! 🦊 Sunt MateJoacă. Cu ce exercițiu de matematică vrei să te ajut azi? Poți să scrii sau să faci o poză la caiet!");
  }

  function handleAuthSubmit(e) {
    e.preventDefault();
    var username = $("authUsername").value.trim();
    var password = $("authPassword").value;
    var displayName = $("authDisplayName").value.trim();
    var errBox = $("authErrorBox");
    errBox.classList.add("hidden");

    var endpoint = state.authMode === "register" ? "/api/auth/register" : "/api/auth/login";
    fetch(endpoint, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ username: username, password: password, displayName: displayName }),
    })
      .then(function (r) { return r.json().then(function (d) { return { ok: r.ok, data: d }; }); })
      .then(function (res) {
        if (!res.ok || res.data.error) {
          errBox.textContent = "⚠️ " + (res.data.error || "Eroare autentificare");
          errBox.classList.remove("hidden");
          return;
        }
        state.user = res.data.user;
        $("authPassword").value = "";
        loadAuthenticatedApp();
      })
      .catch(function (err) {
        errBox.textContent = "⚠️ Eroare conexiune: " + err.message;
        errBox.classList.remove("hidden");
      });
  }

  function loadAuthenticatedApp() {
    fetch("/api/profiles")
      .then(function (r) {
        if (r.status === 401) {
          showAuthScreen("login");
          return null;
        }
        return r.json();
      })
      .then(function (res) {
        if (!res) return;
        state.profiles = res.profiles || [];
        if (state.profiles.length === 0) {
          state.activeProfileId = null;
          showOnboardingScreen();
          return;
        }
        state.activeProfileId = state.profiles[0].id;
        enterMainApp();
      });
  }

  function init() {
    initScratchpad();
    bindEvents();

    Promise.all([
      fetch("/api/status").then(function (r) { return r.json(); }),
      fetch("/api/curriculum").then(function (r) { return r.json(); }),
      fetch("/api/auth/me").then(function (r) { return r.json(); }),
    ]).then(function (results) {
      state.status = results[0];
      state.curriculum = results[1];
      var auth = results[2] || {};
      state.allowRegistration = auth.allowRegistration !== false;

      if (state.status && state.status.version) {
        var metaText = "MateJoacă v" + state.status.version + " • Creat de: " + (state.status.author || "Sebastian M");
        var metaNodes = document.querySelectorAll(".js-app-meta");
        for (var m = 0; m < metaNodes.length; m++) {
          metaNodes[m].textContent = metaText;
        }
      }

      if (auth.authenticated && auth.user) {
        state.user = auth.user;
        loadAuthenticatedApp();
      } else {
        showAuthScreen(auth.hasUsers ? "login" : "register");
      }
    });
  }

  init();
})();
