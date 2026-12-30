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

  // ---------------- TABS ----------------
  function switchTab(tabName) {
    var btns = document.querySelectorAll(".tabs .tab-btn");
    for (var i = 0; i < btns.length; i++) {
      btns[i].classList.toggle("active", btns[i].getAttribute("data-tab") === tabName);
    }
    var panels = document.querySelectorAll(".tab-panel");
    for (var j = 0; j < panels.length; j++) {
      panels[j].classList.toggle("active", panels[j].id === "tab-" + tabName);
    }
    if (tabName === "recap") renderRecap();
    if (tabName === "parent") renderParentSection();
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
      box.innerHTML =
        '<div style="font-weight:700;font-size:16px">Pasul 1 (coborâm la 10): ' +
        vis.a + " - " + vis.toTen + " = 10 &nbsp;→&nbsp; Pasul 2 (scădem restul): 10 - " + vis.rest + " = ?</div>";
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

    if (isCorrect) {
      if (clickedBtn) clickedBtn.classList.add("correct");
      fb.classList.add("ok");
      fb.innerHTML = "🎉 Bravo! Răspuns corect! " + escapeHtml(ex.explanation) +
        ' <button type="button" class="btn btn-primary btn-sm" style="margin-left:10px" id="quickNextBtn">Următorul →</button>';
      var qn = $("quickNextBtn");
      if (qn) qn.onclick = function () { loadNextExercise(); };
      state.sessionDone += 1;
      speakRo("Bravo! Răspuns corect!");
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
    }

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
