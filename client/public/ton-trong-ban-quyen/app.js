/* ============================================================
   Tôn trọng bản quyền — logic
   ============================================================ */
(function () {
  "use strict";

  var D = window.BQ_DATA || {};
  var $ = function (s, r) { return (r || document).querySelector(s); };
  var $$ = function (s, r) { return Array.prototype.slice.call((r || document).querySelectorAll(s)); };

  var points = 0;
  function addPoints(n) {
    points += n;
    var el = $("#pts");
    if (el) el.textContent = String(points);
  }

  function esc(s) {
    return String(s).replace(/[&<>"']/g, function (c) {
      return { "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c];
    });
  }

  /* ---------- Tabs ---------- */
  function showTab(name) {
    $$(".tab").forEach(function (t) {
      var on = t.getAttribute("data-tab") === name;
      t.classList.toggle("is-active", on);
      t.setAttribute("aria-selected", on ? "true" : "false");
    });
    $$(".panel").forEach(function (p) {
      p.hidden = p.id !== "panel-" + name;
    });
  }
  $$(".tab").forEach(function (t) {
    t.addEventListener("click", function () { showTab(t.getAttribute("data-tab")); });
  });

  /* ============================================================
     THẺ 1 — câu hỏi nhanh
     ============================================================ */
  function renderQuickQuiz() {
    var box = $("#quick-quiz");
    if (!box) return;
    (D.quickQuiz || []).forEach(function (item, i) {
      var wrap = document.createElement("div");
      wrap.className = "qq-item";
      var html = '<div class="qq-q">' + (i + 1) + ". " + esc(item.q) + "</div>";
      html += '<div class="qq-opts">';
      item.opts.forEach(function (o, j) {
        html += '<button class="qq-opt" type="button" data-i="' + i + '" data-j="' + j + '">' + esc(o) + "</button>";
      });
      html += "</div>";
      wrap.innerHTML = html;
      box.appendChild(wrap);
    });

    box.addEventListener("click", function (e) {
      var btn = e.target.closest(".qq-opt");
      if (!btn) return;
      var item = D.quickQuiz[Number(btn.getAttribute("data-i"))];
      var j = Number(btn.getAttribute("data-j"));
      var wrap = btn.closest(".qq-item");
      if (wrap.getAttribute("data-done") === "1") return;
      wrap.setAttribute("data-done", "1");
      $$(".qq-opt", wrap).forEach(function (b) {
        b.disabled = true;
        var bj = Number(b.getAttribute("data-j"));
        if (bj === item.answer) b.classList.add("right");
        else if (b === btn) b.classList.add("wrong");
      });
      if (j === item.answer) addPoints(1);
      var exp = document.createElement("div");
      exp.className = "qq-exp";
      exp.textContent = (j === item.answer ? "✅ Đúng! " : "❌ Chưa đúng. ") + item.exp;
      wrap.appendChild(exp);
    });
  }

  /* ============================================================
     THẺ 2 — tình huống
     ============================================================ */
  var sitState = []; // {ask: null|bool, cite: null|bool, done: bool, correct: bool}

  function renderSituations() {
    var box = $("#situations");
    if (!box) return;
    sitState = (D.situations || []).map(function () { return { ask: null, cite: null, done: false, correct: false }; });

    (D.situations || []).forEach(function (s, i) {
      var el = document.createElement("div");
      el.className = "sit";
      el.setAttribute("data-i", String(i));
      el.innerHTML =
        '<div class="sit-head"><span class="sit-num">' + (i + 1) + '</span><p class="sit-text">' + esc(s.text) + "</p></div>" +
        '<div class="sit-q" data-q="ask"><div class="sit-q-label">1. Có cần xin phép tác giả không?</div>' +
        '<div class="sit-opts"><button class="sit-opt" type="button" data-q="ask" data-v="1">Có</button><button class="sit-opt" type="button" data-q="ask" data-v="0">Không</button></div></div>' +
        '<div class="sit-q" data-q="cite"><div class="sit-q-label">2. Có cần trích nguồn không?</div>' +
        '<div class="sit-opts"><button class="sit-opt" type="button" data-q="cite" data-v="1">Có</button><button class="sit-opt" type="button" data-q="cite" data-v="0">Không</button></div></div>';
      box.appendChild(el);
    });

    box.addEventListener("click", function (e) {
      var btn = e.target.closest(".sit-opt");
      if (!btn) return;
      var el = btn.closest(".sit");
      var i = Number(el.getAttribute("data-i"));
      var st = sitState[i];
      if (st.done) return;
      var q = btn.getAttribute("data-q");
      var v = btn.getAttribute("data-v") === "1";
      st[q] = v;
      $$('.sit-opt[data-q="' + q + '"]', el).forEach(function (b) {
        b.classList.toggle("sel", b === btn);
      });
      if (st.ask !== null && st.cite !== null) finishSituation(el, i);
    });
  }

  function finishSituation(el, i) {
    var s = D.situations[i];
    var st = sitState[i];
    st.done = true;
    var okAsk = st.ask === s.ask;
    var okCite = st.cite === s.cite;
    st.correct = okAsk && okCite;
    if (st.correct) addPoints(2);

    $$(".sit-opt", el).forEach(function (b) {
      b.disabled = true;
      b.classList.remove("sel");
      var q = b.getAttribute("data-q");
      var v = b.getAttribute("data-v") === "1";
      var right = q === "ask" ? s.ask : s.cite;
      if (v === right) b.classList.add("right");
      else if (v === (q === "ask" ? st.ask : st.cite)) b.classList.add("wrong");
    });

    var lv = s.level === "safe" ? ["safe", "✅ An toàn"] : s.level === "careful" ? ["careful", "⚠️ Cần cẩn thận"] : ["violate", "❌ Vi phạm"];
    var exp = document.createElement("div");
    exp.className = "sit-exp";
    exp.innerHTML =
      '<span class="badge ' + lv[0] + '">' + lv[1] + "</span>" +
      "<p>" + (st.correct ? "✅ Em trả lời đúng cả hai câu. " : "❌ Em trả lời chưa đúng. ") + esc(s.exp) + "</p>" +
      "<p><b>Đáp án:</b> " + (s.ask ? "Có" : "Không") + " cần xin phép · " + (s.cite ? "Có" : "Không") + " cần trích nguồn.</p>";
    el.appendChild(exp);

    updateSituationResult();
  }

  function updateSituationResult() {
    var box = $("#situation-result");
    if (!box) return;
    var done = sitState.filter(function (s) { return s.done; }).length;
    var total = sitState.length;
    if (done === 0) { box.hidden = true; return; }
    var correct = sitState.filter(function (s) { return s.correct; }).length;
    var wrong = [];
    sitState.forEach(function (s, i) { if (s.done && !s.correct) wrong.push(i + 1); });

    var html = "<h3>Kết quả</h3>";
    html += '<p class="result-score">' + correct + " / " + total + " tình huống đúng</p>";
    html += "<p>Em đã làm " + done + " / " + total + " tình huống.</p>";
    if (wrong.length) {
      html += "<p><b>Các câu cần xem lại:</b></p><ul class=\"wrong-list\">";
      wrong.forEach(function (n) {
        html += "<li>Câu " + n + ": " + esc(D.situations[n - 1].text) + "</li>";
      });
      html += "</ul>";
    } else if (done === total) {
      html += "<p>🎉 Em làm đúng hết cả " + total + " tình huống!</p>";
    }
    box.innerHTML = html;
    box.hidden = false;
  }

  /* ============================================================
     THẺ 3 — tìm kiếm Wikipedia tiếng Việt
     ============================================================ */
  var searchForm = $("#search-form");
  var searchInput = $("#search-input");
  var searchStatus = $("#search-status");
  var searchResults = $("#search-results");
  var searchBar = $("#search-bar");
  var searchClose = $("#search-close");

  function setStatus(msg, isErr) {
    if (!searchStatus) return;
    if (!msg) { searchStatus.hidden = true; searchStatus.textContent = ""; return; }
    if (searchBar) searchBar.hidden = false;
    searchStatus.hidden = false;
    searchStatus.textContent = msg;
    searchStatus.classList.toggle("err", !!isErr);
  }

  function closeResults() {
    if (searchResults) searchResults.innerHTML = "";
    setStatus("", false);
    if (searchBar) searchBar.hidden = true;
  }

  if (searchClose) searchClose.addEventListener("click", closeResults);

  var searchSeq = 0;

  function srCard(item, badge) {
    var a = document.createElement("a");
    a.className = "sr-item";
    a.href = item.url;
    a.target = "_blank";
    a.rel = "noopener noreferrer";
    a.innerHTML =
      '<div class="sr-badge">' + esc(badge) + "</div>" +
      '<div class="sr-title">' + esc(item.title) + "</div>" +
      (item.snippet ? '<div class="sr-snip">' + esc(item.snippet) + "</div>" : "") +
      '<div class="sr-url">' + esc(item.url) + "</div>";
    return a;
  }

  // 1 bài Wikipedia đầu tiên khớp từ khóa (bài gốc của nội dung).
  function wikiSearch(q) {
    var url = "https://vi.wikipedia.org/w/api.php?action=query&generator=search" +
      "&gsrsearch=" + encodeURIComponent(q) +
      "&gsrlimit=1&prop=extracts|info&exintro=1&explaintext=1&exsentences=2&inprop=url&format=json&origin=*";
    return fetch(url)
      .then(function (r) { if (!r.ok) throw new Error("HTTP " + r.status); return r.json(); })
      .then(function (data) {
        var pages = data && data.query && data.query.pages ? data.query.pages : {};
        var list = Object.keys(pages).map(function (k) { return pages[k]; });
        list.sort(function (a, b) { return (a.index || 0) - (b.index || 0); });
        if (!list.length) return null;
        var p = list[0];
        return {
          title: p.title,
          url: p.fullurl || ("https://vi.wikipedia.org/wiki/" + encodeURIComponent(p.title)),
          snippet: p.extract || ""
        };
      })
      .catch(function () { return null; });
  }

  // 3 kết quả web đầu tiên, qua endpoint nhỏ ở server của app.
  function webSearch(q) {
    var input = encodeURIComponent(JSON.stringify({ json: { q: q } }));
    return fetch("/trpc/search.web?input=" + input)
      .then(function (r) { if (!r.ok) throw new Error("HTTP " + r.status); return r.json(); })
      .then(function (payload) {
        var data = payload && payload.result && payload.result.data;
        var results = data && data.json && data.json.results;
        return Array.isArray(results) ? results.slice(0, 3) : [];
      })
      .catch(function () { return []; });
  }

  function doSearch(q) {
    q = (q || "").trim();
    if (!q) { setStatus("Em hãy nhập từ khóa cần tìm.", true); return; }
    var seq = ++searchSeq;
    setStatus("Đang tìm…", false);
    if (searchBar) searchBar.hidden = false;
    if (searchResults) searchResults.innerHTML = "";

    Promise.all([wikiSearch(q), webSearch(q)]).then(function (both) {
      if (seq !== searchSeq) return;
      var wiki = both[0];
      var web = both[1] || [];
      var items = [];
      if (wiki) items.push({ item: wiki, badge: "Wikipedia" });
      web.forEach(function (w) { items.push({ item: w, badge: "Web" }); });

      if (!items.length) {
        setStatus("Không tìm thấy kết quả nào cho \"" + q + "\".", true);
        return;
      }
      var parts = [];
      if (wiki) parts.push("1 bài Wikipedia");
      if (web.length) parts.push(web.length + " kết quả web");
      setStatus("Tìm thấy " + items.length + " kết quả (" + parts.join(" + ") + ").", false);

      items.forEach(function (x) {
        searchResults.appendChild(srCard(x.item, x.badge));
      });
    });
  }

  if (searchForm) {
    searchForm.addEventListener("submit", function (e) {
      e.preventDefault();
      doSearch(searchInput ? searchInput.value : "");
    });
  }

  /* ============================================================
     THẺ 3 — bài điền chỗ trống
     ============================================================ */
  function norm(s) {
    s = String(s || "").toLowerCase().trim();
    s = s.normalize("NFD").replace(/[\u0300-\u036f]/g, "");
    s = s.replace(/đ/g, "d");
    s = s.replace(/[^a-z0-9\s]/g, " ");
    s = s.replace(/\s+/g, " ").trim();
    return s;
  }

  function renderFill() {
    var box = $("#fill-exercises");
    if (!box) return;
    (D.fillExercises || []).forEach(function (ex, i) {
      var el = document.createElement("div");
      el.className = "fill-item";
      el.setAttribute("data-i", String(i));
      var html = '<p class="fill-quote">' + esc(ex.quote) + "</p>";
      html += '<p class="muted small">' + esc(ex.missing) + "</p>";
      html += '<div class="fill-fields">';
      ["author", "work", "source"].forEach(function (f) {
        html += '<div class="fill-field"><label for="f-' + i + "-" + f + '">' + esc(ex.fields[f].label) + "</label>" +
          '<input id="f-' + i + "-" + f + '" data-i="' + i + '" data-f="' + f + '" type="text" autocomplete="off" placeholder="Điền vào đây…"></div>';
      });
      html += "</div>";
      html += '<div class="fill-answer" hidden></div>';
      el.innerHTML = html;
      box.appendChild(el);
    });
  }

  function checkFill() {
    var total = 0, right = 0;
    (D.fillExercises || []).forEach(function (ex, i) {
      var el = $('.fill-item[data-i="' + i + '"]');
      if (!el) return;
      var ansBox = $(".fill-answer", el);
      var lines = [];
      ["author", "work", "source"].forEach(function (f) {
        var inp = $('input[data-f="' + f + '"]', el);
        var val = norm(inp.value);
        var accepted = (ex.fields[f].answers || []).map(norm);
        var ok = val !== "" && accepted.some(function (a) { return val === a || val.indexOf(a) !== -1 || a.indexOf(val) !== -1; });
        total++;
        if (ok) right++;
        inp.classList.toggle("ok", ok);
        inp.classList.toggle("bad", !ok);
        lines.push((ok ? "✅ " : "❌ ") + ex.fields[f].label + ": " + esc(ex.fields[f].answers[0]));
      });
      ansBox.innerHTML = lines.join("<br>");
      ansBox.hidden = false;
    });
    var res = $("#fill-result");
    if (res) {
      res.hidden = false;
      res.textContent = "Em điền đúng " + right + " / " + total + " ô. " + (right === total ? "🎉 Tuyệt vời!" : "Xem đáp án gợi ý bên dưới mỗi bài nhé.");
    }
  }

  function resetFill() {
    $$("#fill-exercises input").forEach(function (inp) {
      inp.value = "";
      inp.classList.remove("ok", "bad");
    });
    $$("#fill-exercises .fill-answer").forEach(function (a) { a.hidden = true; a.innerHTML = ""; });
    var res = $("#fill-result");
    if (res) res.hidden = true;
  }

  var checkBtn = $("#fill-check");
  var resetBtn = $("#fill-reset");
  if (checkBtn) checkBtn.addEventListener("click", checkFill);
  if (resetBtn) resetBtn.addEventListener("click", resetFill);

  /* ---------- Khởi động ---------- */
  renderQuickQuiz();
  renderSituations();
  renderFill();
})();
