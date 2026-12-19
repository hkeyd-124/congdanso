/* ============================================================
   Phòng thí nghiệm mật khẩu — Password Lab
   Toàn bộ trò chơi chạy trong trình duyệt, không gửi dữ liệu đi đâu.
   ============================================================ */
(function () {
  "use strict";

  var $ = function (sel, root) { return (root || document).querySelector(sel); };
  var $$ = function (sel, root) { return Array.prototype.slice.call((root || document).querySelectorAll(sel)); };

  /* ---------- Trạng thái ---------- */
  var state = {
    pts: 0,
    decodeDone: false,
    createDone: false,
    challengeDone: false,
    challengeCount: 0,
    challengeTotal: 5
  };

  /* ---------- Robot ---------- */
  function robotSVG(mood) {
    var eyes = mood === "cheer"
      ? '<path d="M30 44q6-8 12 0" fill="none" stroke="#2F3A5C" stroke-width="3.5" stroke-linecap="round"/><path d="M58 44q6-8 12 0" fill="none" stroke="#2F3A5C" stroke-width="3.5" stroke-linecap="round"/>'
      : '<circle cx="36" cy="44" r="5" fill="#2F3A5C"/><circle cx="64" cy="44" r="5" fill="#2F3A5C"/><circle cx="37.5" cy="42.5" r="1.6" fill="#fff"/><circle cx="65.5" cy="42.5" r="1.6" fill="#fff"/>';
    var mouth = mood === "cheer"
      ? '<path d="M38 60q12 14 24 0z" fill="#EE8AAE" stroke="#2F3A5C" stroke-width="3" stroke-linejoin="round"/>'
      : '<path d="M40 60q10 8 20 0" fill="none" stroke="#2F3A5C" stroke-width="3.5" stroke-linecap="round"/>';
    return '' +
      '<svg viewBox="0 0 100 100" aria-hidden="true">' +
        '<line x1="50" y1="14" x2="50" y2="24" stroke="#2F3A5C" stroke-width="3.5" stroke-linecap="round"/>' +
        '<circle cx="50" cy="11" r="5" fill="#F5B942" stroke="#2F3A5C" stroke-width="3"/>' +
        '<rect x="18" y="24" width="64" height="50" rx="18" fill="#BFE3F7" stroke="#2F3A5C" stroke-width="3.5"/>' +
        '<rect x="26" y="34" width="48" height="30" rx="12" fill="#fff" stroke="#2F3A5C" stroke-width="3"/>' +
        eyes + mouth +
        '<rect x="8" y="42" width="10" height="18" rx="5" fill="#FFD6E3" stroke="#2F3A5C" stroke-width="3"/>' +
        '<rect x="82" y="42" width="10" height="18" rx="5" fill="#FFD6E3" stroke="#2F3A5C" stroke-width="3"/>' +
        '<rect x="30" y="78" width="40" height="12" rx="6" fill="#9378D6" stroke="#2F3A5C" stroke-width="3"/>' +
      '</svg>';
  }

  function renderRobots() {
    $$("[data-robot]").forEach(function (el) {
      el.innerHTML = robotSVG(el.getAttribute("data-mood") || "happy");
    });
  }

  /* ---------- Điều hướng tab ---------- */
  var TABS = ["decode", "create", "challenge"];

  function showTab(name) {
    if (TABS.indexOf(name) === -1) name = "decode";
    $$(".tab").forEach(function (t) {
      var on = t.getAttribute("data-tab") === name;
      t.classList.toggle("is-active", on);
      t.setAttribute("aria-selected", on ? "true" : "false");
    });
    TABS.forEach(function (n) {
      var p = $("#panel-" + n);
      if (p) p.hidden = n !== name;
    });
    var fin = $("#scr-final");
    if (fin) fin.classList.remove("active");
    var main = $("main");
    if (main) main.classList.remove("is-final");
    window.scrollTo({ top: 0, behavior: "smooth" });
    if (name === "decode") startDecode();
    if (name === "create") resetCreate();
    if (name === "challenge") startChallenge(state.challengeTotal);
  }

  function showFinal() {
    $$(".tab").forEach(function (t) {
      t.classList.remove("is-active");
      t.setAttribute("aria-selected", "false");
    });
    TABS.forEach(function (n) {
      var p = $("#panel-" + n);
      if (p) p.hidden = true;
    });
    var fin = $("#scr-final");
    if (fin) fin.classList.add("active");
    var main = $("main");
    if (main) main.classList.add("is-final");
    window.scrollTo({ top: 0, behavior: "smooth" });
    renderFinal();
  }

  document.addEventListener("click", function (e) {
    var tab = e.target.closest("[data-tab]");
    if (tab) {
      e.preventDefault();
      showTab(tab.getAttribute("data-tab"));
    }
  });

  $("#brand-home").addEventListener("click", function () { showTab("decode"); });
  $("#final-back").addEventListener("click", function () { showTab("decode"); });
  $("#final-back-2").addEventListener("click", function () { showTab("decode"); });

  /* ---------- HUD ---------- */
  function updateHUD() {
    $("#pts").textContent = state.pts;
    var done = (state.decodeDone ? 1 : 0) + (state.createDone ? 1 : 0) + (state.challengeDone ? 1 : 0);
    $("#prog-lbl").textContent = done + "/3 chức năng";
    $("#sg0").style.width = state.decodeDone ? "100%" : "0%";
    $("#sg1").style.width = state.createDone ? "100%" : "0%";
    $("#sg2").style.width = state.challengeDone ? "100%" : "0%";
    var all = state.decodeDone && state.createDone && state.challengeDone;
    $("#btn-final").hidden = !all;
    var chFinal = $("#ch-final");
    if (chFinal) chFinal.hidden = !all;
  }

  function addPts(n) {
    state.pts += n;
    updateHUD();
  }

  /* ============================================================
     1. GIẢI MÃ MẬT KHẨU
     ============================================================ */
  var DECODE_CARDS = [
    { pw: "123456", level: "yeu", why: "Dãy số liên tiếp quen thuộc nhất, ai cũng đoán được." },
    { pw: "password", level: "yeu", why: "Từ tiếng Anh phổ biến nhất trong các mật khẩu yếu." },
    { pw: "qwerty123", level: "yeu", why: "Các phím liền nhau trên bàn phím kèm 123, rất dễ đoán." },
    { pw: "admin2024", level: "yeu", why: "Tên tài khoản mặc định kèm năm, kẻ xấu thử đầu tiên." },
    { pw: "iloveyou", level: "yeu", why: "Cụm từ quen thuộc, dễ bị đoán." },
    { pw: "saigon123", level: "yeu", why: "Tên thành phố kèm 123, dễ đoán." },
    { pw: "hcm2008", level: "yeu", why: "Tên viết tắt kèm năm, dễ đoán." },
    { pw: "minhanh1999", level: "yeu", why: "Tên riêng kèm năm sinh, người quen có thể đoán ra." },
    { pw: "vietnam2025", level: "yeu", why: "Tên đất nước kèm năm, rất phổ biến và dễ đoán." },
    { pw: "abc@123", level: "tb", why: "Có chữ hoa, số và ký hiệu nhưng là mẫu mặc định rất quen thuộc." },
    { pw: "P@ssw0rd", level: "tb", why: "Thay chữ bằng ký hiệu giống số nhưng vẫn là từ “password” quen thuộc." },
    { pw: "Admin@1234", level: "tb", why: "Tên tài khoản mặc định kèm mẫu số quen thuộc, dễ bị thử." },
    { pw: "Saigon!2025", level: "tb", why: "Có ký hiệu nhưng vẫn là tên thành phố kèm năm, dễ đoán." },
    { pw: "Hanoi_2009#", level: "tb", why: "Có ký hiệu nhưng gắn với tên thành phố và năm, dễ đoán." },
    { pw: "Hocsinh@2k10", level: "tb", why: "Có ký hiệu nhưng là từ quen thuộc kèm năm sinh, dễ đoán." },
    { pw: "Matkhau!2026", level: "tb", why: "Có ký hiệu nhưng vẫn là từ “mật khẩu” quen thuộc kèm năm." },
    { pw: "Tuan_120598", level: "tb", why: "Tên riêng kèm ngày sinh, người quen có thể đoán ra." },
    { pw: "Qwe!rty@123", level: "tb", why: "Chèn ký hiệu vào hàng phím quen thuộc nhưng vẫn dễ đoán." },
    { pw: "C@feSuaDa#88", level: "manh", why: "Dài, có chữ hoa, số và ký hiệu, không theo mẫu quen." },
    { pw: "m4y-tinh-c@m-tay", level: "manh", why: "Dài, trộn chữ, số và ký hiệu, không thành từ dễ đoán." },
    { pw: "TroiXanh#BanCong2026", level: "manh", why: "Dài, có chữ hoa, số và ký hiệu, khó đoán." },
    { pw: "7kL!p9R@v2M#x4Q", level: "manh", why: "Trộn đủ chữ hoa, chữ thường, số và ký hiệu, không thành từ." },
    { pw: "Gach-Mua-Rao-Sau-Nha$9", level: "manh", why: "Dài, có chữ hoa, số và ký hiệu, không theo mẫu quen." },
    { pw: "bN8$qL2#vZ9@mK4!tX7", level: "manh", why: "Trộn đủ chữ hoa, chữ thường, số và nhiều ký hiệu, không thành từ." },
    { pw: "CaPheDenDa.KhongDuong!2026", level: "manh", why: "Dài, có chữ hoa, số và ký hiệu, không theo mẫu quen." }
  ];

  var DECODE_PAGE_SIZE = 5;
  var DECODE_PAGES = 5;
  var dec = { pages: [], page: 0, cards: [], selected: null, placed: 0, pts: 0, drag: null, finished: false };

  function shuffle(arr) {
    var a = arr.slice();
    for (var i = a.length - 1; i > 0; i--) {
      var j = Math.floor(Math.random() * (i + 1));
      var t = a[i]; a[i] = a[j]; a[j] = t;
    }
    return a;
  }

  /* Chia 25 thẻ thành 5 trang, mỗi trang 5 thẻ có đủ yếu / trung bình / mạnh.
     Mỗi lần chơi lại sẽ xáo trộn để ra các thẻ khác nhau. */
  function buildDecodePages() {
    var byLv = { yeu: [], tb: [], manh: [] };
    DECODE_CARDS.forEach(function (c) { byLv[c.level].push(c); });
    var pages = [];
    for (var p = 0; p < DECODE_PAGES; p++) pages.push([]);
    /* Mỗi thẻ vào trang ít thẻ nhất mà trang đó chưa có mức này,
       để mỗi trang đúng 5 thẻ và có đủ yếu / trung bình / mạnh. */
    ["yeu", "tb", "manh"].forEach(function (lv) {
      shuffle(byLv[lv]).forEach(function (c) {
        var best = null;
        shuffle(pages.map(function (_, i) { return i; })).forEach(function (i) {
          if (pages[i].length >= DECODE_PAGE_SIZE) return;
          if (pages[i].some(function (x) { return x.level === lv; })) return;
          if (!best || pages[i].length < pages[best].length) best = i;
        });
        if (best === null) {
          for (var i = 0; i < DECODE_PAGES; i++) {
            if (pages[i].length < DECODE_PAGE_SIZE && (best === null || pages[i].length < pages[best].length)) best = i;
          }
        }
        pages[best].push(c);
      });
    });
    return pages.map(function (list) {
      return {
        cards: shuffle(list).map(function (c, i) {
          return { id: "c" + i, pw: c.pw, level: c.level, why: c.why, placed: false };
        }),
        placed: 0,
        pts: 0,
        done: false
      };
    });
  }

  function pagesSignature(pages) {
    return pages.map(function (pg) {
      return pg.cards.map(function (c) { return c.pw; }).join("|");
    }).join("||");
  }

  function startDecode() {
    if (dec.pages.length && !dec.finished) { loadDecodePage(dec.page); return; }
    var prevSig = dec.pages.length ? pagesSignature(dec.pages) : "";
    var pages = buildDecodePages();
    for (var tries = 0; tries < 30 && pagesSignature(pages) === prevSig; tries++) pages = buildDecodePages();
    dec.pages = pages;
    dec.page = 0;
    dec.finished = false;
    dec.pts = 0;
    loadDecodePage(0);
  }

  function loadDecodePage(n) {
    dec.page = Math.max(0, Math.min(DECODE_PAGES - 1, n));
    var pg = dec.pages[dec.page];
    dec.cards = pg.cards;
    dec.selected = null;
    dec.placed = pg.placed;
    dec.pts = pg.pts;
    $("#dec-result").hidden = true;
    $("#dec-title").textContent = "Tuyệt vời! Em đã phân loại xong " + dec.cards.length + " mật khẩu!";
    $("#dec-msg").textContent = "Chạm vào một thẻ, rồi chạm vào hộp. Hoặc kéo thẻ thả vào hộp nhé!";
    $("#dec-msg").className = "feedback";
    $$(".box-body").forEach(function (b) { b.innerHTML = ""; });
    dec.cards.forEach(function (c) {
      if (!c.placed) return;
      var body = $('.box[data-level="' + c.level + '"] .box-body');
      var chip = document.createElement("span");
      chip.className = "pw-card placed";
      chip.textContent = c.pw;
      body.appendChild(chip);
    });
    renderPool();
    renderPager();
  }

  function renderPager() {
    var lbl = $("#dec-page-lbl");
    if (lbl) lbl.textContent = "Trang " + (dec.page + 1) + "/" + DECODE_PAGES;
    var dots = $("#dec-dots");
    if (dots) {
      dots.innerHTML = "";
      dec.pages.forEach(function (pg, i) {
        var d = document.createElement("button");
        d.type = "button";
        d.className = "pager-num c" + (i % 5) + (i === dec.page ? " on" : "") + (pg.done ? " done" : "");
        d.setAttribute("aria-label", "Trang " + (i + 1));
        d.setAttribute("aria-current", i === dec.page ? "page" : "false");
        d.innerHTML = "<span class=\"pn-num\">" + (i + 1) + "</span><i class=\"pn-spark\" aria-hidden=\"true\"></i><i class=\"pn-splash\" aria-hidden=\"true\"></i>";
        d.addEventListener("click", function () { loadDecodePage(i); });
        dots.appendChild(d);
      });
    }
    var prev = $("#dec-prev");
    var next = $("#dec-next-page");
    if (prev) prev.disabled = dec.page === 0;
    if (next) next.disabled = dec.page === DECODE_PAGES - 1;
  }

  function renderPool() {
    var pool = $("#pool");
    pool.innerHTML = "";
    var left = 0;
    dec.cards.forEach(function (c) {
      if (c.placed) return;
      left++;
      var el = document.createElement("button");
      el.type = "button";
      el.className = "pw-card" + (dec.selected === c.id ? " selected" : "");
      el.textContent = c.pw;
      el.dataset.id = c.id;
      el.addEventListener("pointerdown", onCardPointerDown);
      el.addEventListener("click", function () {
        if (dec.drag && dec.drag.moved) return;
        dec.selected = dec.selected === c.id ? null : c.id;
        renderPool();
      });
      pool.appendChild(el);
    });
    $("#dec-count").textContent = "Còn " + left + " thẻ";
  }

  function onCardPointerDown(e) {
    var el = e.currentTarget;
    var id = el.dataset.id;
    var card = dec.cards.filter(function (c) { return c.id === id; })[0];
    if (!card || card.placed) return;
    var startX = e.clientX, startY = e.clientY;
    var rect = el.getBoundingClientRect();
    var offX = startX - rect.left, offY = startY - rect.top;
    var moved = false;
    var ghost = null;

    function move(ev) {
      var dx = ev.clientX - startX, dy = ev.clientY - startY;
      if (!moved && Math.sqrt(dx * dx + dy * dy) < 8) return;
      if (!moved) {
        moved = true;
        ghost = el.cloneNode(true);
        ghost.classList.add("dragging");
        ghost.style.width = rect.width + "px";
        document.body.appendChild(ghost);
        el.style.opacity = ".35";
      }
      ghost.style.left = (ev.clientX - offX) + "px";
      ghost.style.top = (ev.clientY - offY) + "px";
      var box = boxAt(ev.clientX, ev.clientY);
      $$(".box").forEach(function (b) { b.classList.toggle("over", b === box); });
    }

    function up(ev) {
      window.removeEventListener("pointermove", move);
      window.removeEventListener("pointerup", up);
      window.removeEventListener("pointercancel", up);
      if (ghost) ghost.remove();
      el.style.opacity = "";
      $$(".box").forEach(function (b) { b.classList.remove("over"); });
      if (moved) {
        dec.drag = { moved: true };
        setTimeout(function () { dec.drag = null; }, 50);
        var box = boxAt(ev.clientX, ev.clientY);
        if (box) placeCard(id, box.dataset.level);
      }
    }

    window.addEventListener("pointermove", move);
    window.addEventListener("pointerup", up);
    window.addEventListener("pointercancel", up);
  }

  function boxAt(x, y) {
    var boxes = $$(".box");
    for (var i = 0; i < boxes.length; i++) {
      var r = boxes[i].getBoundingClientRect();
      if (x >= r.left && x <= r.right && y >= r.top && y <= r.bottom) return boxes[i];
    }
    return null;
  }

  function placeCard(id, level) {
    var card = dec.cards.filter(function (c) { return c.id === id; })[0];
    if (!card || card.placed) return;
    var msg = $("#dec-msg");
    if (card.level === level) {
      card.placed = true;
      dec.placed++;
      dec.pts += 10;
      var pg = dec.pages[dec.page];
      pg.placed = dec.placed;
      pg.pts = dec.pts;
      addPts(10);
      var body = $('.box[data-level="' + level + '"] .box-body');
      var chip = document.createElement("span");
      chip.className = "pw-card placed";
      chip.textContent = card.pw;
      body.appendChild(chip);
      msg.textContent = "Chính xác! " + card.pw + " thuộc hộp này. +10 điểm";
      msg.className = "feedback ok";
      dec.selected = null;
      renderPool();
      if (dec.placed === dec.cards.length) finishDecodePage();
    } else {
      msg.textContent = "Chưa đúng rồi! Hãy nghĩ lại xem " + card.pw + " dễ đoán hay khó đoán nhé.";
      msg.className = "feedback bad";
    }
  }

  $$(".box").forEach(function (box) {
    box.addEventListener("click", function () {
      if (dec.selected) placeCard(dec.selected, box.dataset.level);
    });
    box.addEventListener("keydown", function (e) {
      if ((e.key === "Enter" || e.key === " ") && dec.selected) {
        e.preventDefault();
        placeCard(dec.selected, box.dataset.level);
      }
    });
  });

  function finishDecodePage() {
    var pg = dec.pages[dec.page];
    pg.done = true;
    var last = dec.page === DECODE_PAGES - 1;
    var list = $("#ex-list");
    list.innerHTML = "";
    dec.cards.forEach(function (c) {
      var li = document.createElement("li");
      li.innerHTML = '<code>' + escapeHtml(c.pw) + '</code><span class="tag ' + c.level + '">' +
        (c.level === "yeu" ? "YẾU" : c.level === "tb" ? "TRUNG BÌNH" : "MẠNH") + '</span><span>' + escapeHtml(c.why) + '</span>';
      list.appendChild(li);
    });
    $("#dec-pts").textContent = dec.pts;
    $("#dec-title").textContent = last
      ? "Tuyệt vời! Em đã phân loại xong cả " + (DECODE_PAGE_SIZE * DECODE_PAGES) + " mật khẩu!"
      : "Tuyệt vời! Em đã phân loại xong " + dec.cards.length + " mật khẩu!";
    var nextBtn = $("#dec-next");
    if (nextBtn) {
      nextBtn.hidden = last;
      nextBtn.textContent = "Trang tiếp theo →";
    }
    $("#dec-result").hidden = false;
    renderPager();
    if (last) {
      dec.finished = true;
      state.decodeDone = true;
      updateHUD();
      confetti(40);
    } else {
      confetti(20);
    }
  }

  function escapeHtml(s) {
    return String(s).replace(/[&<>"']/g, function (ch) {
      return { "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[ch];
    });
  }

  $("#dec-again").addEventListener("click", function () {
    dec.pages = [];
    dec.finished = false;
    startDecode();
  });
  var decNextBtn = $("#dec-next");
  if (decNextBtn) decNextBtn.addEventListener("click", function () { loadDecodePage(dec.page + 1); });
  var decPrevBtn = $("#dec-prev");
  if (decPrevBtn) decPrevBtn.addEventListener("click", function () { loadDecodePage(dec.page - 1); });
  var decNextPageBtn = $("#dec-next-page");
  if (decNextPageBtn) decNextPageBtn.addEventListener("click", function () { loadDecodePage(dec.page + 1); });

  /* ============================================================
     2. TỰ TẠO MẬT KHẨU
     ============================================================ */
  function resetCreate() {
    $("#pw").value = "";
    $("#res").hidden = true;
    $("#pw-msg").textContent = "";
    $("#pw-msg").className = "feedback";
  }

  function evaluatePassword(pw) {
    var checks = [];
    var score = 0;
    var len = pw.length;
    var hasLower = /[a-zà-ỹ]/.test(pw);
    var hasUpper = /[A-ZÀ-Ỹ]/.test(pw);
    var hasDigit = /[0-9]/.test(pw);
    var hasSymbol = /[^A-Za-zÀ-ỹ0-9\s]/.test(pw);
    var common = ["123456", "12345678", "matkhau", "password", "qwerty", "abc123", "iloveyou", "111111", "123123", "admin"];

    checks.push({ ok: len >= 8, text: "Dài ít nhất 8 ký tự" });
    if (len >= 8) score += 20;
    if (len >= 12) score += 15;
    if (len >= 16) score += 10;

    checks.push({ ok: hasLower && hasUpper, text: "Có cả chữ hoa và chữ thường" });
    if (hasLower && hasUpper) score += 20;

    checks.push({ ok: hasDigit, text: "Có chữ số" });
    if (hasDigit) score += 15;

    checks.push({ ok: hasSymbol, text: "Có ký hiệu đặc biệt (! @ # $ ...)" });
    if (hasSymbol) score += 20;

    var isCommon = common.indexOf(pw.toLowerCase()) !== -1;
    checks.push({ ok: !isCommon && len > 0, text: "Không phải mật khẩu quá phổ biến" });
    if (isCommon) score = Math.min(score, 15);

    var repeated = /(.)\1{2,}/.test(pw);
    checks.push({ ok: !repeated && len > 0, text: "Không lặp một ký tự nhiều lần" });
    if (repeated) score -= 10;

    score = Math.max(0, Math.min(100, score));
    var level = score >= 70 ? "manh" : score >= 40 ? "tb" : "yeu";

    var tips = [];
    if (len < 12) tips.push("Thử dài hơn 12 ký tự để khó đoán hơn.");
    if (!(hasLower && hasUpper)) tips.push("Thêm cả chữ hoa và chữ thường.");
    if (!hasDigit) tips.push("Thêm vài chữ số.");
    if (!hasSymbol) tips.push("Thêm ký hiệu đặc biệt như ! @ # $.");
    if (isCommon) tips.push("Đừng dùng mật khẩu phổ biến như 123456 hay qwerty.");
    if (repeated) tips.push("Tránh lặp cùng một ký tự nhiều lần.");
    if (!tips.length) tips.push("Tuyệt vời! Hãy ghi nhớ mật khẩu này và không chia sẻ cho ai.");

    return { score: score, level: level, checks: checks, tips: tips };
  }

  $("#btn-check").addEventListener("click", function () {
    var pw = $("#pw").value;
    var msg = $("#pw-msg");
    if (!pw) {
      msg.textContent = "Em hãy gõ một mật khẩu thử trước nhé!";
      msg.className = "feedback bad";
      return;
    }
    var r = evaluatePassword(pw);
    $("#res").hidden = false;
    var line = $("#score-line");
    line.textContent = r.level === "manh" ? "MẬT KHẨU MẠNH" : r.level === "tb" ? "MẬT KHẨU TRUNG BÌNH" : "MẬT KHẨU YẾU";
    line.className = "score-line " + r.level;
    var tree = $("#tree");
    tree.dataset.lv = r.level;
    tree.classList.remove("pop");
    void tree.offsetWidth;
    tree.classList.add("pop");
    $("#tree-lv").textContent = r.level === "manh" ? "MẠNH" : r.level === "tb" ? "TRUNG BÌNH" : "YẾU";
    $("#tree-frac").textContent = (r.level === "manh" ? "3/3" : r.level === "tb" ? "2/3" : "1/3") + " cây";

    $("#checks").innerHTML = r.checks.map(function (c) {
      return '<li class="' + (c.ok ? "ok" : "no") + '"><span class="ico">' + (c.ok ? "✓" : "○") + '</span>' + c.text + '</li>';
    }).join("");
    $("#tips").innerHTML = r.tips.map(function (t) { return "<li>💡 " + t + "</li>"; }).join("");

    msg.textContent = r.level === "manh"
      ? "Tuyệt vời! Đây là một mật khẩu mạnh. +20 điểm"
      : r.level === "tb"
        ? "Khá ổn! Em có thể làm mạnh hơn nữa. +10 điểm"
        : "Mật khẩu còn yếu, em hãy thử cải thiện nhé!";
    msg.className = "feedback " + (r.level === "manh" ? "ok" : r.level === "tb" ? "" : "bad");

    if (!state.createDone) {
      state.createDone = true;
      addPts(r.level === "manh" ? 20 : r.level === "tb" ? 10 : 5);
      updateHUD();
      if (r.level === "manh") confetti(30);
    }
  });

  $("#btn-clear").addEventListener("click", resetCreate);

  /* ============================================================
     3. THỬ THÁCH BẢO MẬT
     ============================================================ */
  var SCENARIOS = [
    {
      ico: "📩", title: "Tin nhắn lạ",
      text: "Một người lạ nhắn tin: “Chúc mừng em trúng thưởng! Gửi mật khẩu tài khoản để nhận quà nhé!”",
      q: "Em sẽ làm gì?",
      opts: [
        { t: "Gửi mật khẩu ngay để nhận quà", ok: false, fb: "Không nên! Không ai được hỏi mật khẩu của em, kể cả người quen." },
        { t: "Không trả lời và báo cho người lớn", ok: true, fb: "Chính xác! Đây là tin nhắn lừa đảo. Hãy báo cho bố mẹ hoặc thầy cô." },
        { t: "Hỏi lại xem họ là ai rồi gửi", ok: false, fb: "Vẫn nguy hiểm! Chỉ cần gửi một lần là tài khoản có thể bị chiếm." }
      ]
    },
    {
      ico: "👥", title: "Bạn thân mượn tài khoản",
      text: "Bạn thân của em hỏi mượn mật khẩu để chơi game cùng.",
      q: "Em nên làm gì?",
      opts: [
        { t: "Cho bạn mượn, bạn thân mà", ok: false, fb: "Không nên! Mật khẩu là của riêng em, kể cả bạn thân cũng không nên biết." },
        { t: "Từ chối nhẹ nhàng và chơi cùng bằng cách khác", ok: true, fb: "Đúng rồi! Em có thể chơi cùng bạn mà không cần chia sẻ mật khẩu." },
        { t: "Viết mật khẩu ra giấy đưa bạn", ok: false, fb: "Rất nguy hiểm! Giấy có thể bị người khác nhìn thấy." }
      ]
    },
    {
      ico: "📶", title: "Wi-Fi công cộng",
      text: "Em đang ở quán cà phê, dùng Wi-Fi miễn phí và muốn đăng nhập tài khoản học tập.",
      q: "Cách làm an toàn nhất?",
      opts: [
        { t: "Đăng nhập bình thường, Wi-Fi miễn phí mà", ok: false, fb: "Cẩn thận! Wi-Fi công cộng có thể bị kẻ xấu nghe lén." },
        { t: "Hỏi chủ quán mật khẩu Wi-Fi rồi đăng nhập", ok: false, fb: "Vẫn chưa đủ an toàn nếu mạng không được bảo vệ." },
        { t: "Chờ về nhà hoặc dùng mạng di động để đăng nhập", ok: true, fb: "Chính xác! Mạng riêng an toàn hơn nhiều so với Wi-Fi công cộng." }
      ]
    },
    {
      ico: "🔑", title: "Một mật khẩu cho mọi tài khoản",
      text: "Em dùng cùng một mật khẩu cho tất cả các tài khoản cho dễ nhớ.",
      q: "Điều gì có thể xảy ra?",
      opts: [
        { t: "Không sao, dễ nhớ là tốt", ok: false, fb: "Không an toàn! Lộ một tài khoản là mất hết các tài khoản khác." },
        { t: "Nếu một tài khoản bị lộ, kẻ xấu vào được tất cả", ok: true, fb: "Đúng vậy! Mỗi tài khoản nên có mật khẩu riêng." },
        { t: "Chỉ cần mật khẩu thật dài là được", ok: false, fb: "Chưa đủ! Dùng chung một mật khẩu vẫn rất rủi ro." }
      ]
    },
    {
      ico: "📝", title: "Ghi mật khẩu ở đâu?",
      text: "Em có nhiều mật khẩu và sợ quên.",
      q: "Cách nào an toàn hơn?",
      opts: [
        { t: "Dán giấy ghi mật khẩu lên màn hình", ok: false, fb: "Không nên! Ai đi ngang cũng đọc được." },
        { t: "Ghi vào sổ tay cá nhân cất kỹ, hoặc dùng trình quản lý mật khẩu", ok: true, fb: "Tốt lắm! Hãy giữ nơi cất thật kín và không chia sẻ." },
        { t: "Nhắn mật khẩu vào nhóm chat lớp", ok: false, fb: "Rất nguy hiểm! Cả lớp và người ngoài đều có thể thấy." }
      ]
    },
    {
      ico: "🔔", title: "Cảnh báo đăng nhập lạ",
      text: "Em nhận được thông báo: “Có người vừa đăng nhập vào tài khoản của em từ một máy lạ.”",
      q: "Em nên làm gì đầu tiên?",
      opts: [
        { t: "Bỏ qua, chắc hệ thống báo nhầm", ok: false, fb: "Không nên bỏ qua! Đây có thể là dấu hiệu tài khoản bị chiếm." },
        { t: "Đổi mật khẩu ngay và báo cho người lớn", ok: true, fb: "Chính xác! Đổi mật khẩu ngay và nhờ người lớn hỗ trợ." },
        { t: "Đăng xuất rồi thôi", ok: false, fb: "Chưa đủ! Kẻ xấu vẫn có thể đăng nhập lại nếu em chưa đổi mật khẩu." }
      ]
    },
    {
      ico: "🎁", title: "Trang web giả mạo",
      text: "Một trang web trông giống trang trường nhưng địa chỉ hơi lạ, yêu cầu em nhập mật khẩu.",
      q: "Em sẽ làm gì?",
      opts: [
        { t: "Nhập thử xem sao", ok: false, fb: "Nguy hiểm! Đây có thể là trang giả để đánh cắp mật khẩu." },
        { t: "Kiểm tra kỹ địa chỉ và hỏi thầy cô trước khi nhập", ok: true, fb: "Đúng rồi! Luôn kiểm tra địa chỉ trang web trước khi nhập mật khẩu." },
        { t: "Nhập mật khẩu cũ, không quan trọng", ok: false, fb: "Không nên! Mật khẩu cũ vẫn có thể dùng để đoán mật khẩu mới." }
      ]
    },
    {
      ico: "🧑‍💻", title: "Máy tính dùng chung",
      text: "Em dùng máy tính ở thư viện trường để đăng nhập tài khoản.",
      q: "Sau khi dùng xong, em nên làm gì?",
      opts: [
        { t: "Đóng trình duyệt là xong", ok: false, fb: "Chưa đủ! Tài khoản có thể vẫn còn đăng nhập." },
        { t: "Đăng xuất và xóa lịch sử trình duyệt", ok: true, fb: "Chính xác! Luôn đăng xuất khi dùng máy chung." },
        { t: "Để nguyên cho bạn dùng tiếp", ok: false, fb: "Không nên! Người sau có thể vào tài khoản của em." }
      ]
    },
    {
      ico: "📱", title: "Mã xác minh OTP",
      text: "Một người gọi điện nói là nhân viên ngân hàng, xin mã OTP vừa gửi vào điện thoại của em.",
      q: "Em nên làm gì?",
      opts: [
        { t: "Đọc mã OTP cho họ", ok: false, fb: "Tuyệt đối không! Không ai được hỏi mã OTP của em." },
        { t: "Không đọc mã và cúp máy, báo cho bố mẹ", ok: true, fb: "Chính xác! Đây là chiêu lừa đảo rất phổ biến." },
        { t: "Gửi mã qua tin nhắn cho họ", ok: false, fb: "Không nên! Gửi OTP cũng nguy hiểm như đọc cho họ nghe." }
      ]
    },
    {
      ico: "🔄", title: "Đổi mật khẩu định kỳ",
      text: "Em đã dùng một mật khẩu tốt suốt hai năm.",
      q: "Em có nên đổi mật khẩu không?",
      opts: [
        { t: "Không cần, mật khẩu tốt rồi", ok: false, fb: "Nên đổi định kỳ, nhất là khi nghi ngờ bị lộ." },
        { t: "Nên đổi định kỳ và khi nghi ngờ bị lộ", ok: true, fb: "Đúng rồi! Đổi mật khẩu định kỳ giúp tài khoản an toàn hơn." },
        { t: "Chỉ đổi khi bị nhắc nhở", ok: false, fb: "Chủ động đổi định kỳ sẽ an toàn hơn." }
      ]
    },
    {
      ico: "🖼️", title: "Ảnh chụp màn hình",
      text: "Em chụp màn hình có chứa mật khẩu rồi gửi vào nhóm chat để hỏi bạn.",
      q: "Việc này có an toàn không?",
      opts: [
        { t: "An toàn, chỉ bạn bè trong lớp thấy", ok: false, fb: "Không an toàn! Ảnh có thể bị chuyển tiếp cho người khác." },
        { t: "Không an toàn, mật khẩu có thể bị lộ", ok: true, fb: "Chính xác! Không bao giờ gửi mật khẩu qua ảnh hay tin nhắn." },
        { t: "An toàn nếu xóa ảnh sau khi hỏi", ok: false, fb: "Xóa rồi vẫn có thể bị người khác lưu lại trước đó." }
      ]
    },
    {
      ico: "🧩", title: "Câu hỏi bảo mật",
      text: "Câu hỏi bảo mật: “Tên con vật em yêu thích?” — ai cũng biết em thích mèo.",
      q: "Em nên chọn câu trả lời thế nào?",
      opts: [
        { t: "Trả lời “mèo” cho dễ nhớ", ok: false, fb: "Dễ đoán quá! Người quen có thể đoán ra." },
        { t: "Dùng câu trả lời riêng, khó đoán và ghi nhớ kỹ", ok: true, fb: "Tốt lắm! Câu trả lời bảo mật cũng cần khó đoán như mật khẩu." },
        { t: "Trả lời tên thú cưng của em", ok: false, fb: "Người quen có thể biết tên thú cưng của em." }
      ]
    },
    {
      ico: "💬", title: "Trang web hỏi mật khẩu cũ",
      text: "Một trang web yêu cầu em nhập mật khẩu cũ để “nâng cấp tài khoản”.",
      q: "Em nên làm gì?",
      opts: [
        { t: "Nhập mật khẩu cũ vì không còn dùng", ok: false, fb: "Không nên! Mật khẩu cũ có thể giúp kẻ xấu đoán mật khẩu mới." },
        { t: "Không nhập, kiểm tra trang web thật và hỏi người lớn", ok: true, fb: "Chính xác! Không nhập mật khẩu vào trang lạ." },
        { t: "Nhập thử một mật khẩu sai", ok: false, fb: "Không nên tương tác với trang lạ như vậy." }
      ]
    },
    {
      ico: "🛜", title: "Ứng dụng lạ xin quyền",
      text: "Một ứng dụng game miễn phí xin quyền đọc tin nhắn và danh bạ của em.",
      q: "Em nên làm gì?",
      opts: [
        { t: "Đồng ý hết để chơi game", ok: false, fb: "Nguy hiểm! Ứng dụng có thể đọc tin nhắn và danh bạ của em." },
        { t: "Từ chối quyền không cần thiết và hỏi người lớn", ok: true, fb: "Đúng rồi! Chỉ cấp quyền thật cần thiết cho ứng dụng tin cậy." },
        { t: "Đồng ý rồi xóa ứng dụng sau", ok: false, fb: "Dữ liệu có thể đã bị lấy đi trước khi em xóa." }
      ]
    },
    {
      ico: "🔐", title: "Khóa máy khi rời đi",
      text: "Em rời chỗ ngồi một lát nhưng máy tính vẫn đang mở tài khoản.",
      q: "Em nên làm gì?",
      opts: [
        { t: "Đi nhanh rồi quay lại, không sao", ok: false, fb: "Không nên! Người khác có thể dùng tài khoản của em." },
        { t: "Khóa máy hoặc đăng xuất trước khi rời đi", ok: true, fb: "Chính xác! Luôn khóa máy khi rời chỗ." },
        { t: "Nhờ bạn ngồi canh giúp", ok: false, fb: "Vẫn không an toàn bằng việc tự khóa máy." }
      ]
    },
    {
      ico: "🎣", title: "Email trúng thưởng",
      text: "Em nhận được email: “Em trúng điện thoại! Bấm vào đây và đăng nhập để nhận quà.”",
      q: "Em nên làm gì?",
      opts: [
        { t: "Bấm vào link và đăng nhập ngay", ok: false, fb: "Nguy hiểm! Link có thể dẫn tới trang giả đánh cắp mật khẩu." },
        { t: "Không bấm link, xóa email và báo người lớn", ok: true, fb: "Chính xác! Email trúng thưởng bất ngờ thường là lừa đảo." },
        { t: "Chuyển tiếp cho bạn bè cùng nhận", ok: false, fb: "Không nên! Em có thể làm bạn bè gặp nguy hiểm theo." }
      ]
    },
    {
      ico: "🔢", title: "Mã PIN điện thoại",
      text: "Em đặt mã PIN điện thoại là 1234 cho dễ nhớ.",
      q: "Em nên làm gì?",
      opts: [
        { t: "Giữ nguyên, dễ nhớ là được", ok: false, fb: "Không nên! 1234 là mã dễ đoán nhất." },
        { t: "Đổi sang mã khó đoán hơn và không chia sẻ với ai", ok: true, fb: "Đúng rồi! Mã PIN cũng cần khó đoán như mật khẩu." },
        { t: "Đổi sang ngày sinh của em", ok: false, fb: "Ngày sinh rất dễ đoán với người quen." }
      ]
    },
    {
      ico: "🧑‍🤝‍🧑", title: "Bạn nhờ đăng nhập hộ",
      text: "Một bạn nhờ em đăng nhập tài khoản của bạn ấy trên máy của em.",
      q: "Em nên làm gì?",
      opts: [
        { t: "Đăng nhập giúp bạn luôn", ok: false, fb: "Không nên! Tài khoản của bạn có thể bị lưu lại trên máy em." },
        { t: "Từ chối và nhắc bạn tự đăng nhập trên máy của bạn", ok: true, fb: "Chính xác! Không nên đăng nhập tài khoản người khác trên máy mình." },
        { t: "Đăng nhập giúp rồi đăng xuất ngay", ok: false, fb: "Vẫn có rủi ro mật khẩu bị lưu lại trong trình duyệt." }
      ]
    },
    {
      ico: "📋", title: "Mật khẩu dán trên bàn",
      text: "Em thấy tờ giấy ghi mật khẩu Wi-Fi của lớp dán ngay trên bàn giáo viên.",
      q: "Em nên làm gì?",
      opts: [
        { t: "Chụp ảnh rồi gửi cho cả lớp", ok: false, fb: "Không nên! Mật khẩu sẽ bị lan ra ngoài lớp học." },
        { t: "Nhắc thầy cô cất tờ giấy ở nơi kín hơn", ok: true, fb: "Tốt lắm! Mật khẩu không nên để ở nơi ai cũng thấy." },
        { t: "Kệ, không liên quan tới em", ok: false, fb: "Em có thể giúp cả lớp an toàn hơn bằng cách nhắc thầy cô." }
      ]
    },
    {
      ico: "🕵️", title: "Người lạ hỏi thông tin",
      text: "Trong game online, một người lạ hỏi em tên gì, học trường nào, mật khẩu game là gì.",
      q: "Em nên làm gì?",
      opts: [
        { t: "Kể hết cho vui", ok: false, fb: "Nguy hiểm! Không nên chia sẻ thông tin cá nhân cho người lạ." },
        { t: "Không chia sẻ thông tin và chặn người đó", ok: true, fb: "Chính xác! Người lạ online có thể dùng thông tin để lừa em." },
        { t: "Chỉ nói mật khẩu game, không sao", ok: false, fb: "Không nên! Mật khẩu game cũng là tài khoản của em." }
      ]
    },
    {
      ico: "🧹", title: "Máy tính chung ở nhà",
      text: "Em dùng chung máy tính với anh chị em trong nhà và chọn “Ghi nhớ mật khẩu” trên trình duyệt.",
      q: "Em nên làm gì?",
      opts: [
        { t: "Cứ để trình duyệt nhớ mật khẩu", ok: false, fb: "Không nên! Người khác dùng máy có thể vào tài khoản của em." },
        { t: "Không chọn ghi nhớ và đăng xuất khi dùng xong", ok: true, fb: "Đúng rồi! Máy dùng chung không nên lưu mật khẩu." },
        { t: "Ghi nhớ rồi xóa sau", ok: false, fb: "Trong lúc chưa xóa, người khác đã có thể vào được." }
      ]
    },
    {
      ico: "📧", title: "Email xác nhận đổi mật khẩu",
      text: "Em nhận được email “Xác nhận đổi mật khẩu” dù em không hề yêu cầu đổi.",
      q: "Em nên làm gì?",
      opts: [
        { t: "Bấm vào link trong email để xem", ok: false, fb: "Không nên! Link có thể là giả mạo để lấy mật khẩu." },
        { t: "Không bấm link, vào thẳng trang web chính thức để kiểm tra và báo người lớn", ok: true, fb: "Chính xác! Luôn tự mở trang web chính thức thay vì bấm link lạ." },
        { t: "Bỏ qua vì chắc ai đó nhập nhầm", ok: false, fb: "Không nên bỏ qua! Có thể ai đó đang cố đổi mật khẩu của em." }
      ]
    },
    {
      ico: "🔗", title: "Link rút gọn lạ",
      text: "Một link rút gọn được gửi vào nhóm lớp: “Nhận tài liệu ôn thi tại đây”, bấm vào thì đòi đăng nhập.",
      q: "Em nên làm gì?",
      opts: [
        { t: "Đăng nhập để tải tài liệu", ok: false, fb: "Nguy hiểm! Trang đòi đăng nhập có thể là trang giả." },
        { t: "Hỏi thầy cô hoặc bạn gửi link xem có đúng không trước khi đăng nhập", ok: true, fb: "Đúng rồi! Kiểm tra nguồn gửi trước khi đăng nhập." },
        { t: "Đăng nhập bằng mật khẩu cũ cho an toàn", ok: false, fb: "Không nên! Mật khẩu cũ vẫn có thể bị lợi dụng." }
      ]
    },
    {
      ico: "🧪", title: "Thử mật khẩu trên trang lạ",
      text: "Một trang web cho biết “độ mạnh mật khẩu” và yêu cầu em gõ mật khẩu thật đang dùng.",
      q: "Em nên làm gì?",
      opts: [
        { t: "Gõ mật khẩu thật để xem điểm", ok: false, fb: "Nguy hiểm! Trang lạ có thể ghi lại mật khẩu em vừa gõ." },
        { t: "Chỉ thử bằng một mật khẩu ví dụ, không phải mật khẩu thật", ok: true, fb: "Chính xác! Không bao giờ nhập mật khẩu thật vào trang không tin cậy." },
        { t: "Gõ mật khẩu thật rồi đổi sau", ok: false, fb: "Không nên! Mật khẩu đã bị lộ ngay khi em gõ." }
      ]
    },
    {
      ico: "📲", title: "Cài ứng dụng ngoài kho",
      text: "Một người gửi file ứng dụng qua tin nhắn, nói rằng cài vào sẽ có mật khẩu VIP miễn phí.",
      q: "Em nên làm gì?",
      opts: [
        { t: "Cài ngay để nhận quà", ok: false, fb: "Nguy hiểm! Ứng dụng lạ có thể đánh cắp tài khoản của em." },
        { t: "Không cài và báo cho người lớn", ok: true, fb: "Chính xác! Chỉ cài ứng dụng từ nguồn tin cậy." },
        { t: "Cài rồi gỡ ngay sau khi xem", ok: false, fb: "Ứng dụng có thể đã lấy dữ liệu trước khi em gỡ." }
      ]
    },
    {
      ico: "🗝️", title: "Mật khẩu trong sổ ghi chú",
      text: "Em lưu tất cả mật khẩu trong ứng dụng ghi chú trên điện thoại, không khóa gì cả.",
      q: "Cách nào an toàn hơn?",
      opts: [
        { t: "Giữ nguyên, điện thoại có mật khẩu rồi", ok: false, fb: "Chưa đủ! Ai mở được điện thoại là đọc được hết." },
        { t: "Dùng ứng dụng ghi chú có khóa hoặc trình quản lý mật khẩu", ok: true, fb: "Tốt lắm! Hãy bảo vệ nơi lưu mật khẩu bằng mật khẩu riêng." },
        { t: "Gửi cho chính mình qua tin nhắn để khỏi quên", ok: false, fb: "Không nên! Tin nhắn có thể bị người khác xem được." }
      ]
    },
    {
      ico: "🧑‍🏫", title: "Thầy cô nhờ gửi mật khẩu",
      text: "Một tài khoản tự xưng là thầy cô nhắn tin xin mật khẩu tài khoản học tập của em để “chấm điểm”.",
      q: "Em nên làm gì?",
      opts: [
        { t: "Gửi ngay vì là thầy cô", ok: false, fb: "Không nên! Tài khoản có thể là giả mạo. Thầy cô thật không cần mật khẩu của em." },
        { t: "Không gửi, hỏi trực tiếp thầy cô ở lớp", ok: true, fb: "Chính xác! Hãy kiểm tra trực tiếp với thầy cô thật." },
        { t: "Gửi nhưng nhờ thầy cô giữ bí mật", ok: false, fb: "Vẫn nguy hiểm! Không nên gửi mật khẩu cho bất kỳ ai." }
      ]
    },
    {
      ico: "🛒", title: "Mua tài khoản giá rẻ",
      text: "Có người bán tài khoản game “xịn” giá rất rẻ, chỉ cần em gửi mật khẩu tài khoản của em để đổi.",
      q: "Em nên làm gì?",
      opts: [
        { t: "Đổi ngay, rẻ quá mà", ok: false, fb: "Nguy hiểm! Đây là chiêu lừa lấy tài khoản của em." },
        { t: "Không đổi và báo cho người lớn", ok: true, fb: "Chính xác! Không đổi tài khoản của mình cho người lạ." },
        { t: "Đổi thử rồi đổi lại mật khẩu sau", ok: false, fb: "Không nên! Người đó có thể đổi mật khẩu trước em." }
      ]
    },
    {
      ico: "🧯", title: "Tài khoản bị đăng nhập lạ",
      text: "Bạn của em nói tài khoản của bạn ấy bị người lạ đăng nhập và đổi mật khẩu.",
      q: "Em nên khuyên bạn thế nào?",
      opts: [
        { t: "Bảo bạn tạo tài khoản mới, bỏ tài khoản cũ", ok: false, fb: "Chưa đủ! Cần báo ngay để khóa tài khoản và bảo vệ dữ liệu." },
        { t: "Báo ngay cho người lớn và nhờ hỗ trợ khôi phục tài khoản", ok: true, fb: "Đúng rồi! Cần báo ngay cho người lớn và bộ phận hỗ trợ." },
        { t: "Bảo bạn đăng nhập lại nhiều lần xem sao", ok: false, fb: "Không nên! Đăng nhập lại không giải quyết được việc bị chiếm tài khoản." }
      ]
    }
  ];

  var ch = { list: [], idx: 0, correct: 0, answered: false };

  function startChallenge(total) {
    state.challengeTotal = total;
    var picked = shuffle(SCENARIOS).slice(0, Math.min(total, SCENARIOS.length));
    var offset = Math.floor(Math.random() * 3);
    ch.list = picked.map(function (s, i) {
      var correct = s.opts.filter(function (o) { return o.ok; })[0];
      var wrong = shuffle(s.opts.filter(function (o) { return !o.ok; }));
      var target = (i + offset) % 3;
      var opts = [];
      var wi = 0;
      for (var k = 0; k < 3; k++) {
        if (k === target) opts.push(correct);
        else opts.push(wrong[wi++]);
      }
      return { ico: s.ico, title: s.title, text: s.text, q: s.q, opts: opts };
    });
    ch.idx = 0;
    ch.correct = 0;
    ch.answered = false;
    $("#ch-done").hidden = true;
    $("#ch-card").hidden = false;
    renderChallenge();
  }

  function renderChallenge() {
    var s = ch.list[ch.idx];
    ch.answered = false;
    $("#ch-scene").textContent = s.ico;
    $("#ch-title").textContent = s.title;
    $("#ch-text").textContent = s.text;
    $("#ch-q").textContent = s.q;
    $("#ch-fb").hidden = true;
    $("#ch-next").hidden = true;
    var opts = $("#ch-opts");
    opts.innerHTML = "";
    s.opts.forEach(function (o, i) {
      var b = document.createElement("button");
      b.type = "button";
      b.className = "opt";
      b.innerHTML = '<span class="opt-key">' + "ABC"[i] + '</span><span>' + escapeHtml(o.t) + '</span>';
      b.addEventListener("click", function () { answerChallenge(i, b); });
      opts.appendChild(b);
    });
    var dots = $("#ch-dots");
    dots.innerHTML = "";
    ch.list.forEach(function (_, i) {
      var d = document.createElement("span");
      d.className = "dot" + (i < ch.idx ? " ok" : i === ch.idx ? " on" : "");
      dots.appendChild(d);
    });
  }

  function answerChallenge(i, btn) {
    if (ch.answered) return;
    ch.answered = true;
    var s = ch.list[ch.idx];
    var chosen = s.opts[i];
    var fb = $("#ch-fb");
    var fbText = $("#ch-fb-text");
    $$("#ch-opts .opt").forEach(function (b, j) {
      b.disabled = true;
      if (s.opts[j].ok) b.classList.add("correct");
      else if (j === i) b.classList.add("wrong");
    });
    if (chosen.ok) {
      ch.correct++;
      addPts(10);
      fb.className = "ch-fb ok";
      fbText.textContent = "✓ " + chosen.fb + " +10 điểm";
    } else {
      fb.className = "ch-fb bad";
      fbText.textContent = "✗ " + chosen.fb;
    }
    fb.hidden = false;
    var next = $("#ch-next");
    next.hidden = false;
    next.textContent = ch.idx === ch.list.length - 1 ? "Xem kết quả" : "Tiếp tục";
  }

  $("#ch-next").addEventListener("click", function () {
    if (ch.idx < ch.list.length - 1) {
      ch.idx++;
      renderChallenge();
    } else {
      finishChallenge();
    }
  });

  function finishChallenge() {
    state.challengeCount = ch.list.length;
    state.challengeDone = true;
    $("#ch-card").hidden = true;
    $("#ch-done").hidden = false;
    $("#ch-title-done").textContent = "Làm tốt lắm! Em đã hoàn thành " + ch.list.length + " tình huống.";
    updateHUD();
    confetti(50);
  }

  $("#ch-more").addEventListener("click", function () {
    startChallenge(10);
  });

  $("#ch-final").addEventListener("click", showFinal);

  /* ---------- Chúc mừng ---------- */
  function renderFinal() {
    $("#final-pts").textContent = state.pts;
    confetti(80);
  }

  $("#btn-replay").addEventListener("click", resetAll);

  function resetAll() {
    state.pts = 0;
    state.decodeDone = false;
    state.createDone = false;
    state.challengeDone = false;
    state.challengeCount = 0;
    state.challengeTotal = 5;
    updateHUD();
    showTab("decode");
  }

  /* ---------- Pháo giấy ---------- */
  function confetti(n) {
    var fx = $("#fx");
    var colors = ["#6FB8E3", "#EE8AAE", "#4FBF94", "#9378D6", "#F5B942", "#FF7A59"];
    for (var i = 0; i < n; i++) {
      var c = document.createElement("span");
      c.className = "confetti";
      c.style.left = Math.random() * 100 + "vw";
      c.style.background = colors[Math.floor(Math.random() * colors.length)];
      c.style.animationDuration = (1.6 + Math.random() * 1.6) + "s";
      c.style.animationDelay = (Math.random() * 0.4) + "s";
      c.style.transform = "rotate(" + Math.random() * 360 + "deg)";
      fx.appendChild(c);
      (function (el) { setTimeout(function () { el.remove(); }, 3600); })(c);
    }
  }

  /* ---------- Khởi động ---------- */
  function init() {
    renderRobots();
    updateHUD();
    showTab("decode");
  }

  if (document.readyState === "loading") document.addEventListener("DOMContentLoaded", init);
  else init();
})();