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
     THỰC HÀNH — tìm kiếm có xếp hạng độ liên quan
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

  function searchNorm(s) {
    return String(s || "").toLocaleLowerCase("vi").normalize("NFD")
      .replace(/[\u0300-\u036f]/g, "").replace(/đ/g, "d")
      .replace(/[^a-z0-9]+/g, " ").trim();
  }
  function relevance(query, item) {
    var q = searchNorm(query), title = searchNorm(item.title), body = searchNorm(item.snippet);
    var ignored = ["la", "cua", "ai", "the", "va", "cho", "em", "can", "tim", "thong", "tin"];
    var tokens = Array.from(new Set(q.split(/\s+/).filter(function (t) { return t.length > 1 && ignored.indexOf(t) === -1; })));
    if (!tokens.length) return 0;
    var titleHits = tokens.filter(function (t) { return title.indexOf(t) !== -1; }).length;
    var bodyHits = tokens.filter(function (t) { return body.indexOf(t) !== -1; }).length;
    var titleCoverage = titleHits / tokens.length;
    var bodyCoverage = bodyHits / tokens.length;
    var exact = title.indexOf(q) !== -1 ? 8 : (body.indexOf(q) !== -1 ? 4 : 0);
    return titleCoverage * 9 + bodyCoverage * 3 + exact;
  }
  function wikiSearch(q) {
    var url = "https://vi.wikipedia.org/w/api.php?action=query&generator=search&gsrsearch=" +
      encodeURIComponent(q) + "&gsrlimit=6&prop=extracts|info&exintro=1&explaintext=1&exsentences=2&inprop=url&format=json&origin=*";
    return fetch(url).then(function (r) { if (!r.ok) throw new Error("HTTP " + r.status); return r.json(); })
      .then(function (data) {
        var pages = data && data.query && data.query.pages ? data.query.pages : {};
        return Object.keys(pages).map(function (k) {
          var p = pages[k];
          return { title:p.title, url:p.fullurl || ("https://vi.wikipedia.org/wiki/" + encodeURIComponent(p.title)), snippet:p.extract || "" };
        }).map(function (item) {
          item.score = relevance(q, item);
          return item;
        }).filter(function (item) { return item.score >= 2.5; })
          .sort(function (a, b) { return b.score - a.score; }).slice(0, 1);
      }).catch(function () { return []; });
  }
  function webSearch(q) {
    var input = encodeURIComponent(JSON.stringify({ json: { q: q } }));
    return fetch("/trpc/search.web?input=" + input)
      .then(function (r) { if (!r.ok) throw new Error("HTTP " + r.status); return r.json(); })
      .then(function (payload) {
        var data = payload && payload.result && payload.result.data;
        var results = data && data.json && data.json.results;
        return Array.isArray(results) ? results : [];
      }).catch(function () { return []; });
  }
  function srCard(item, badge) {
    var a = document.createElement("a");
    a.className = "sr-item"; a.href = item.url; a.target = "_blank"; a.rel = "noopener noreferrer";
    a.innerHTML = '<div class="sr-badge">' + esc(badge) + '</div><div class="sr-title">' + esc(item.title) + '</div>' +
      (item.snippet ? '<div class="sr-snip">' + esc(item.snippet) + '</div>' : '') +
      '<div class="sr-url">' + esc(item.url) + '</div>';
    return a;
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
      var wiki = (both[0] || []).filter(function (x) { return x && x.title && x.url; }).slice(0, 1);
      var seen = {};
      wiki.forEach(function (x) { seen[searchNorm(x.title)] = true; });
      var web = (both[1] || []).filter(function (x) {
        if (!x || !x.title || !x.url || !/^https?:\/\//i.test(x.url)) return false;
        var key = searchNorm(x.title);
        if (!key || seen[key]) return false;
        return true;
      }).map(function (x) { x.score = relevance(q, x); return x; })
        .filter(function (x) { return x.score >= 2.5; })
        .sort(function (a, b) { return b.score - a.score; })
        .filter(function (x) {
          var key = searchNorm(x.title);
          if (seen[key]) return false;
          seen[key] = true;
          return true;
        }).slice(0, 5);
      var all = wiki.concat(web);
      if (!all.length) {
        setStatus("Chưa tìm được kết quả nào. Em thử thêm tên tác giả, tên tác phẩm hoặc cụm từ cụ thể hơn nhé.", true);
        return;
      }
      setStatus("Tìm thấy " + all.length + " kết quả phù hợp: " + wiki.length + " Wikipedia + " + web.length + " trang web.", false);
      all.forEach(function (x) {
        searchResults.appendChild(srCard(x, x.url.indexOf("wikipedia.org") !== -1 ? "Wikipedia" : "Web"));
      });
    }).catch(function () { setStatus("Có lỗi khi tìm kiếm. Em thử lại sau nhé.", true); });
  }
  if (searchForm) searchForm.addEventListener("submit", function (e) {
    e.preventDefault(); doSearch(searchInput ? searchInput.value : "");
  });
  var chips = $("#search-chips");
  if (chips) chips.addEventListener("click", function (e) {
    var chip = e.target.closest(".chip");
    if (!chip) return;
    var q = chip.getAttribute("data-q") || "";
    if (searchInput) searchInput.value = q;
    doSearch(q);
  });

  /* ============================================================
     PHẦN 1 — nhận diện thông tin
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
      var html = "";
      if (ex.image) {
        html += '<figure class="fill-figure"><img src="' + esc(ex.image) + '" alt="' + esc(ex.imageAlt || "") + '" loading="lazy"></figure>';
      }
      if (ex.quote) html += '<p class="fill-quote">' + esc(ex.quote) + "</p>";
      html += '<p class="muted small">' + esc(ex.missing) + "</p>";
      html += '<div class="fill-fields">';
      ["work", "type", "author"].forEach(function (f) {
        html += '<div class="fill-field"><label for="f-' + i + "-" + f + '">' + esc(ex.fields[f].label) + "</label>" +
          '<input id="f-' + i + "-" + f + '" data-i="' + i + '" data-f="' + f + '" type="text" autocomplete="off" placeholder="Điền vào đây…"></div>';
      });
      html += "</div>";
      html += '<div class="fill-actions"><button class="btn mint fill-check-one" type="button" data-i="' + i + '">Chấm điểm</button>' +
        '<span class="fill-score" data-i="' + i + '" hidden></span></div>';
      html += '<div class="fill-answer" hidden></div>';
      el.innerHTML = html;
      box.appendChild(el);
    });
  }

  function checkOne(i) {
    var ex = (D.fillExercises || [])[i];
    var el = $('.fill-item[data-i="' + i + '"]');
    if (!ex || !el) return;
    var ansBox = $(".fill-answer", el);
    var lines = [];
    var total = 0, right = 0;
    ["work", "type", "author"].forEach(function (f) {
      var inp = $('input[data-f="' + f + '"]', el);
      var val = norm(inp.value);
      var accepted = (ex.fields[f].answers || []).map(norm);
      var ok = val !== "" && accepted.some(function (a) { return val === a || val.indexOf(a) !== -1 || a.indexOf(val) !== -1; });
      total++;
      if (ok) right++;
      inp.classList.toggle("ok", ok);
      inp.classList.toggle("bad", !ok);
      lines.push((ok ? "✅ " : "❌ ") + esc(ex.fields[f].label) + ": " + esc(ex.fields[f].answers[0]));
    });
    ansBox.innerHTML = lines.join("<br>");
    ansBox.hidden = false;
    var score = $(".fill-score", el);
    if (score) {
      score.hidden = false;
      score.textContent = "Đúng " + right + " / " + total + " ô" + (right === total ? " 🎉" : "");
      score.classList.toggle("is-perfect", right === total);
    }
  }

  function checkFill() {
    var total = 0, right = 0;
    (D.fillExercises || []).forEach(function (ex, i) {
      checkOne(i);
      var el = $('.fill-item[data-i="' + i + '"]');
      if (!el) return;
      ["work", "type", "author"].forEach(function (f) {
        total++;
        if ($('input[data-f="' + f + '"]', el).classList.contains("ok")) right++;
      });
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
    $$("#fill-exercises .fill-score").forEach(function (s) { s.hidden = true; s.textContent = ""; s.classList.remove("is-perfect"); });
    var res = $("#fill-result");
    if (res) res.hidden = true;
  }

  var fillBox = $("#fill-exercises");
  if (fillBox) {
    fillBox.addEventListener("click", function (e) {
      var btn = e.target.closest ? e.target.closest(".fill-check-one") : null;
      if (!btn) return;
      checkOne(Number(btn.getAttribute("data-i")));
    });
  }

  var checkBtn = $("#fill-check");
  var resetBtn = $("#fill-reset");
  if (checkBtn) checkBtn.addEventListener("click", checkFill);
  if (resetBtn) resetBtn.addEventListener("click", resetFill);

  /* ---------- Phần 2 — chỉnh sửa trực tiếp trên poster ---------- */
  function initPoster() {
    var preview = $("#poster-preview");
    var slots = [
      { file: $("#poster-image"), img: $("#preview-image"), placeholder: $("#preview-placeholder"), area: $("#poster-image-area") },
      { file: $("#poster-image-2"), img: $("#preview-image-2"), placeholder: $("#preview-placeholder-2"), area: $("#poster-image-area-2") }
    ];
    var defaults = {};
    if (!preview) return;

    Array.prototype.forEach.call(preview.querySelectorAll("[contenteditable='true']"), function (node, i) {
      defaults[i] = node.innerHTML;
      node.addEventListener("keydown", function (event) {
        if (event.key === "Enter" && node.classList.contains("poster-edit-title")) event.preventDefault();
      });
    });

    slots.forEach(function (slot) {
      function chooseImage() { if (slot.file) slot.file.click(); }
      if (slot.area) {
        slot.area.addEventListener("click", chooseImage);
        slot.area.addEventListener("keydown", function (event) {
          if (event.key === "Enter" || event.key === " ") { event.preventDefault(); chooseImage(); }
        });
      }
      if (slot.file) slot.file.addEventListener("change", function () {
        var f = slot.file.files && slot.file.files[0];
        if (!f) return;
        if (!f.type || f.type.indexOf("image/") !== 0) { slot.file.value = ""; return; }
        var reader = new FileReader();
        reader.onload = function () { slot.img.src = reader.result; slot.img.hidden = false; if (slot.placeholder) slot.placeholder.hidden = true; };
        reader.readAsDataURL(f);
      });
    });

    var download = $("#poster-download");
    if (download) download.addEventListener("click", function () {
      if (typeof window.html2canvas !== "function") {
        window.alert("Không tải được thư viễn xuất ảnh. Em hãy tải lại trang rồi thử lại nhé.");
        return;
      }
      var label = download.textContent;
      download.disabled = true;
      download.textContent = "Đang tạo ảnh...";
      var filled = [];
      Array.prototype.forEach.call(preview.querySelectorAll("[contenteditable='true']"), function (node) {
        if (!node.textContent.trim()) {
          filled.push(node);
          node.textContent = node.getAttribute("data-placeholder") || "";
          node.classList.add("poster-ph-export");
        }
      });
      window.html2canvas(preview, { backgroundColor: "#fffef8", scale: 2, useCORS: true, logging: false })
        .then(function (canvas) {
          var link = document.createElement("a");
          var d = new Date();
          var stamp = d.getFullYear() + "-" + String(d.getMonth() + 1).padStart(2, "0") + "-" + String(d.getDate()).padStart(2, "0");
          link.download = "poster-" + stamp + ".png";
          link.href = canvas.toDataURL("image/png");
          document.body.appendChild(link);
          link.click();
          document.body.removeChild(link);
        })
        .catch(function () {
          window.alert("Chưa tạo được ảnh PNG. Em hãy thử lại nhé.");
        })
        .then(function () {
          filled.forEach(function (node) { node.textContent = ""; node.classList.remove("poster-ph-export"); });
          download.disabled = false;
          download.textContent = label;
        });
    });
    var reset = $("#poster-reset");
    var modal = $("#reset-modal");
    var modalOk = $("#reset-modal-ok");
    var modalCancel = $("#reset-modal-cancel");
    var tplModal = $("#template-modal");
    var tplGrid = $("#template-grid");
    var tplCancel = $("#template-modal-cancel");
    var lastFocus = null;
    var pendingTemplate = null;
    var currentTemplate = "co-ban";

    var TEMPLATES = D.posterTemplates || [];
    var FIELDS = ["group", "title", "imageCredit", "imageCredit2", "body", "bodyCredit", "body2", "bodyCredit2"];

    function findTemplate(id) {
      for (var i = 0; i < TEMPLATES.length; i++) if (TEMPLATES[i].id === id) return TEMPLATES[i];
      return TEMPLATES[0];
    }

    function buildThumbs() {
      if (!tplGrid) return;
      tplGrid.innerHTML = "";
      TEMPLATES.forEach(function (t) {
        var b = document.createElement("button");
        b.type = "button";
        b.className = "tpl-card";
        b.setAttribute("data-tpl-id", t.id);
        b.innerHTML =
          '<span class="tpl-thumb" data-tpl="' + esc(t.id) + '">' +
            '<span class="tb-group">' + esc(t.fields.group) + '</span>' +
            '<span class="tb-title">' + esc(t.fields.title) + '</span>' +
            '<span class="tb-art"></span>' +
            '<span class="tb-credit">' + esc(t.fields.imageCredit) + '</span>' +
            (t.fields.image2 ? '<span class="tb-art tb-art-2"></span><span class="tb-credit">' + esc(t.fields.imageCredit2) + '</span>' : '') +
            '<span class="tb-body"></span>' +
            '<span class="tb-credit">' + esc(t.fields.bodyCredit) + '</span>' +
            (t.fills === 2 ? '<span class="tb-body tb-body-2"></span><span class="tb-credit">' + esc(t.fields.bodyCredit2) + '</span>' : '') +
          '</span>' +
          '<span class="tpl-name">' + esc(t.name) + '</span>';
        tplGrid.appendChild(b);
      });
    }

    function hasContent() {
      var any = false;
      Array.prototype.forEach.call(preview.querySelectorAll("[contenteditable='true']"), function (n) {
        if (n.textContent.trim()) any = true;
      });
      return any;
    }

    function applyTemplate(id) {
      var t = findTemplate(id);
      if (!t) return;
      currentTemplate = t.id;
      preview.setAttribute("data-template", t.id);
      var credits = preview.querySelectorAll(".poster-credit-line span");
      var nodes = {
        group: preview.querySelector(".poster-group"),
        title: preview.querySelector(".poster-edit-title"),
        imageCredit: credits[0] || null,
        imageCredit2: credits[1] || null,
        body: preview.querySelector(".poster-body"),
        bodyCredit: credits[2] || null,
        body2: preview.querySelector(".poster-body-2"),
        bodyCredit2: credits[3] || null
      };
      FIELDS.forEach(function (key) {
        if (nodes[key]) nodes[key].setAttribute("data-placeholder", t.fields[key] || "");
      });
      slots.forEach(function (slot, i) {
        var ph = i === 0 ? t.fields.image : t.fields.image2;
        if (slot.placeholder) slot.placeholder.textContent = ph || "＋ Thêm hình ảnh";
        if (slot.file) slot.file.value = "";
        if (slot.img) { slot.img.hidden = true; slot.img.removeAttribute("src"); }
        if (slot.placeholder) slot.placeholder.hidden = false;
      });
      Array.prototype.forEach.call(preview.querySelectorAll("[contenteditable='true']"), function (n) { n.innerHTML = ""; });
    }

    function closeModal() {
      if (modal) modal.hidden = true;
      pendingTemplate = null;
      if (lastFocus && typeof lastFocus.focus === "function") lastFocus.focus();
      lastFocus = null;
    }
    function openModalFor(tplId) {
      if (!modal) return;
      var t = findTemplate(tplId);
      pendingTemplate = t ? t.id : currentTemplate;
      var mTitle = $("#reset-modal-title"), mDesc = $("#reset-modal-desc");
      if (mTitle) mTitle.textContent = "Đổi sang mẫu \u201c" + (t ? t.name : "") + "\u201d?";
      if (mDesc) mDesc.textContent = "Poster đang có nội dung. Nội dung hiện tại sẽ bị xoá và thay bằng mẫu " + (t ? t.name : "") + ". Thao tác này không thể hoàn tác.";
      if (modalOk) modalOk.textContent = "Xoá và dùng mẫu";
      modal.hidden = false;
      if (modalCancel) modalCancel.focus();
    }
    function openTemplateModal() {
      if (!tplModal) return;
      lastFocus = document.activeElement;
      buildThumbs();
      Array.prototype.forEach.call($$(".tpl-card", tplGrid || document), function (c) {
        c.setAttribute("data-current", c.getAttribute("data-tpl-id") === currentTemplate ? "1" : "0");
      });
      tplModal.hidden = false;
      var cur = $(".tpl-card[data-current='1']", tplGrid || document);
      if (cur) cur.focus();
    }
    function closeTemplateModal() {
      if (!tplModal) return;
      tplModal.hidden = true;
      if (lastFocus && typeof lastFocus.focus === "function") lastFocus.focus();
      lastFocus = null;
    }

    if (reset) reset.addEventListener("click", openTemplateModal);
    if (tplCancel) tplCancel.addEventListener("click", closeTemplateModal);
    if (tplModal) tplModal.addEventListener("click", function (event) {
      if (event.target === tplModal) closeTemplateModal();
    });
    if (tplGrid) tplGrid.addEventListener("click", function (event) {
      var card = event.target.closest(".tpl-card");
      if (!card) return;
      var id = card.getAttribute("data-tpl-id");
      closeTemplateModal();
      if (id === currentTemplate && !hasContent()) { applyTemplate(id); return; }
      if (hasContent()) openModalFor(id);
      else applyTemplate(id);
    });
    if (modalCancel) modalCancel.addEventListener("click", closeModal);
    if (modalOk) modalOk.addEventListener("click", function () {
      var id = pendingTemplate || currentTemplate;
      closeModal();
      applyTemplate(id);
    });
    if (modal) modal.addEventListener("click", function (event) {
      if (event.target === modal) closeModal();
    });
    document.addEventListener("keydown", function (event) {
      if (event.key !== "Escape") return;
      if (modal && !modal.hidden) closeModal();
      else if (tplModal && !tplModal.hidden) closeTemplateModal();
    });

    applyTemplate(currentTemplate);
  }

  /* ---------- Khởi động ---------- */
  renderQuickQuiz();
  renderSituations();
  renderFill();
  initPoster();
})();
