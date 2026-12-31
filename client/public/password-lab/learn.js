/* ============================================================
   Tab "Tìm hiểu chung" — 3 thẻ kiến thức
   Mật khẩu ký tự · Khóa hình vẽ · Sinh trắc học
   Mỗi thẻ có: Định nghĩa · Phạm vi sử dụng · Ví dụ · Tạo thử (kiểm tra mạnh yếu)
   ============================================================ */
(function () {
  "use strict";

  var $ = function (sel, root) { return (root || document).querySelector(sel); };
  var $$ = function (sel, root) { return Array.prototype.slice.call((root || document).querySelectorAll(sel)); };

  var LEARN = {
    text: {
      name: "Mật khẩu ký tự",
      ico: "🔑",
      def: "Mật khẩu ký tự là một dãy chữ cái, chữ số và ký hiệu đặc biệt mà em tự nghĩ ra và ghi nhớ. Đây là cách bảo vệ tài khoản phổ biến nhất: em gõ đúng dãy đó thì mới vào được tài khoản.",
      scope: [
        "Hầu hết tài khoản: email, mạng xã hội, ngân hàng, tài khoản học tập.",
        "Dùng được trên mọi thiết bị có bàn phím hoặc bàn phím ảo.",
        "Nên dùng kèm xác thực hai lớp (mã gửi về điện thoại) để an toàn hơn."
      ],
      examples: ["Meo_Xanh!2026", "T7#mK2!pL9", "NangMai#HocTap8"],
      tip: "Mật khẩu mạnh: dài từ 12 ký tự, có chữ hoa, chữ thường, số và ký hiệu, không dùng tên hay ngày sinh."
    },
    pattern: {
      name: "Khóa hình vẽ",
      ico: "✨",
      def: "Khóa hình vẽ (pattern lock) là cách khóa bằng một hình vẽ nối các chấm trên lưới 3×3. Em vuốt theo đúng thứ tự các chấm đã chọn thì mở được khóa.",
      scope: [
        "Điện thoại và máy tính bảng — màn hình khóa.",
        "Một số ứng dụng dùng hình vẽ thay cho mã PIN.",
        "Tiện và nhanh, nhưng dễ bị người khác nhìn thấy khi em vuốt trước mặt họ."
      ],
      examples: ["Chữ Z: 1 → 2 → 3 → 5 → 7 → 8 → 9", "Chữ L: 1 → 4 → 7 → 8 → 9", "Hình gấp khúc: 1 → 3 → 8 → 4 → 9"],
      tip: "Đừng chọn hình quá đơn giản như một đường thẳng hay chữ L. Che tay khi vuốt và bật thêm khóa vân tay."
    },
    bio: {
      name: "Sinh trắc học",
      ico: "🧬",
      def: "Sinh trắc học là dùng đặc điểm riêng của cơ thể để mở khóa: vân tay, khuôn mặt, mống mắt (vòng màu trong mắt). Mỗi người có đặc điểm này khác nhau nên rất khó làm giả.",
      scope: [
        "Mở khóa điện thoại bằng vân tay hoặc nhận diện khuôn mặt.",
        "Xác nhận thanh toán, mở ứng dụng ngân hàng.",
        "Dùng kèm mật khẩu: sinh trắc học để mở nhanh, mật khẩu để dự phòng."
      ],
      examples: ["Vân tay: đặt ngón tay lên cảm biến", "Khuôn mặt: nhìn vào camera", "Mống mắt: soi mắt vào cảm biến"],
      tip: "Sinh trắc học không thể đổi như mật khẩu — nếu bị lộ thì không thay được. Vì vậy đừng chia sẻ ảnh vân tay, và luôn đặt mật khẩu dự phòng."
    }
  };

  /* ---------- Quản lý tab ----------
     app.js chỉ biết 3 phần gốc (decode/create/challenge) và sẽ đẩy mọi tên
     lại về "decode". Vì vậy learn.js tự bắt sự kiện ở pha capture (chạy trước
     listener của app.js) để điều khiển hai thẻ lớn "Tìm hiểu chung" / "Bài tập",
     và sửa lại trạng thái sau khi app.js chạy xong. */
  var BASE_TABS = ["decode", "create", "challenge"];
  var currentSub = "decode";
  var bypass = false;

  function setBigTab(which) {
    $$(".tab").forEach(function (t) {
      var on = t.getAttribute("data-tab") === which;
      t.classList.toggle("is-active", on);
      t.setAttribute("aria-selected", on ? "true" : "false");
    });
  }

  function showLearnTab() {
    setBigTab("learn");
    BASE_TABS.forEach(function (n) {
      var p = $("#panel-" + n);
      if (p) p.hidden = true;
    });
    var pp = $("#panel-practice");
    if (pp) pp.hidden = true;
    var fin = $("#scr-final");
    if (fin) fin.classList.remove("active");
    var main = $("main");
    if (main) main.classList.remove("is-final");
    var lp = $("#panel-learn");
    if (lp) lp.hidden = false;
    showLearnHome();
    window.scrollTo({ top: 0, behavior: "smooth" });
  }

  function showPracticeTab(sub) {
    if (sub) currentSub = sub;
    var lp = $("#panel-learn");
    if (lp) lp.hidden = true;
    var pp = $("#panel-practice");
    if (pp) pp.hidden = false;
    BASE_TABS.forEach(function (n) {
      var p = $("#panel-" + n);
      if (p) p.hidden = n !== currentSub;
    });
    $$(".subtab").forEach(function (t) {
      var on = t.getAttribute("data-subtab") === currentSub;
      t.classList.toggle("is-active", on);
      t.setAttribute("aria-selected", on ? "true" : "false");
    });
    setBigTab("practice");
    var fin = $("#scr-final");
    if (fin) fin.classList.remove("active");
    var main = $("main");
    if (main) main.classList.remove("is-final");
  }

  /* Gọi lại hàm khởi động của app.js cho một phần bài tập.
     app.js chỉ nghe click trên [data-tab] nên ta bắn một click giả. */
  function runAppTab(name) {
    var tmp = document.createElement("button");
    tmp.setAttribute("data-tab", name);
    tmp.style.display = "none";
    document.body.appendChild(tmp);
    tmp.click();
    tmp.remove();
  }

  function hideAllPanels() {
    var lp = $("#panel-learn");
    if (lp) lp.hidden = true;
    var pp = $("#panel-practice");
    if (pp) pp.hidden = true;
    BASE_TABS.forEach(function (n) {
      var p = $("#panel-" + n);
      if (p) p.hidden = true;
    });
  }

  document.addEventListener("click", function (e) {
    if (bypass) return;

    if (e.target.closest('[data-tab="learn"]')) {
      e.preventDefault();
      e.stopImmediatePropagation();
      showLearnTab();
      return;
    }

    if (e.target.closest('[data-tab="practice"]')) {
      e.preventDefault();
      e.stopImmediatePropagation();
      var sub = $('.subtab[data-subtab="' + currentSub + '"]');
      if (sub) { bypass = true; sub.click(); bypass = false; }
      runAppTab(currentSub);
      showPracticeTab(currentSub);
      return;
    }

    var subBtn = e.target.closest("[data-subtab]");
    if (subBtn) {
      currentSub = subBtn.getAttribute("data-subtab");
      setTimeout(function () { runAppTab(currentSub); showPracticeTab(currentSub); }, 0);
      return;
    }

    if (e.target.closest("#brand-home") || e.target.closest("#final-back") || e.target.closest("#final-back-2")) {
      setTimeout(function () { runAppTab("decode"); showPracticeTab("decode"); }, 0);
      return;
    }

    if (e.target.closest("#ch-final")) {
      setTimeout(hideAllPanels, 0);
      return;
    }

    if (e.target.closest("#btn-replay")) {
      setTimeout(function () { runAppTab("decode"); showPracticeTab("decode"); }, 0);
    }
  }, true);

  /* Mở sẵn thẻ "Tìm hiểu chung" khi vào app */
  function bootLearn() {
    setTimeout(function () {
      if ($("#panel-learn")) showLearnTab();
    }, 0);
  }
  if (document.readyState === "loading") document.addEventListener("DOMContentLoaded", bootLearn);
  else bootLearn();

  function learnSection(title, html) {
    return '<div class="card learn-sec"><h3>' + title + '</h3>' + html + '</div>';
  }

  function showLearnHome() {
    var grid = $("#learn-grid");
    var detail = $("#learn-detail");
    if (!grid || !detail) return;
    grid.hidden = false;
    detail.hidden = true;
    var body = $("#learn-body");
    if (body) body.innerHTML = "";
  }

  function tryResultHTML(score, level, tips) {
    var lvText = level === "manh" ? "MẠNH" : level === "tb" ? "TRUNG BÌNH" : "YẾU";
    return '<div class="try-bar" data-lv="' + level + '"><i style="width:' + score + '%"></i></div>' +
      '<div class="try-lv ' + level + '">' + lvText + ' — ' + score + '/100 điểm</div>' +
      '<ul class="try-tips">' + tips.map(function (t) { return "<li>💡 " + t + "</li>"; }).join("") + '</ul>';
  }

  /* Kiểm tra mạnh yếu mật khẩu ký tự (giống tab "Tự tạo") */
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

  /* Kiểm tra mạnh yếu khóa hình vẽ */
  function evaluatePattern(seq) {
    var score = 0;
    var tips = [];
    if (seq.length >= 4) score += 30; else tips.push("Nối ít nhất 4 chấm để khó đoán hơn.");
    if (seq.length >= 6) score += 20;
    if (seq.length >= 8) score += 10;

    var straight = true;
    for (var i = 2; i < seq.length; i++) {
      var a = seq[i - 2], b = seq[i - 1], c = seq[i];
      var ra = Math.floor((a - 1) / 3), ca = (a - 1) % 3;
      var rb = Math.floor((b - 1) / 3), cb = (b - 1) % 3;
      var rc = Math.floor((c - 1) / 3), cc = (c - 1) % 3;
      if ((rb - ra) !== (rc - rb) || (cb - ca) !== (cc - cb)) { straight = false; break; }
    }
    if (straight && seq.length >= 3) {
      score = Math.min(score, 20);
      tips.push("Hình thẳng hàng rất dễ đoán — hãy vẽ hình gấp khúc.");
    } else if (seq.length >= 3) {
      score += 20;
    }

    var corners = 0;
    for (var j = 1; j < seq.length - 1; j++) {
      var p = seq[j - 1], q = seq[j], r2 = seq[j + 1];
      var rp = Math.floor((p - 1) / 3), cp = (p - 1) % 3;
      var rq = Math.floor((q - 1) / 3), cq = (q - 1) % 3;
      var rr = Math.floor((r2 - 1) / 3), cr = (r2 - 1) % 3;
      if ((rq - rp) !== (rr - rq) || (cq - cp) !== (cr - cq)) corners++;
    }
    if (corners >= 2) score += 20; else tips.push("Thêm vài chỗ gấp khúc để hình khó đoán hơn.");

    score = Math.max(0, Math.min(100, score));
    var level = score >= 70 ? "manh" : score >= 40 ? "tb" : "yeu";
    if (!tips.length) tips.push("Hình vẽ tốt! Nhớ che tay khi vuốt và không cho người khác xem.");
    return { score: score, level: level, tips: tips };
  }

  /* Kiểm tra mạnh yếu sinh trắc học */
  function evaluateBio(kind) {
    var map = {
      finger: { score: 85, level: "manh", tips: ["Vân tay nhanh và tiện, nhưng đừng chia sẻ ảnh vân tay của em.", "Luôn đặt mật khẩu dự phòng khi vân tay không nhận."] },
      face: { score: 70, level: "manh", tips: ["Khuôn mặt có thể bị mở bằng ảnh nếu máy không có cảm biến chiều sâu.", "Bật thêm mật khẩu dự phòng và không đưa máy cho người lạ."] },
      iris: { score: 95, level: "manh", tips: ["Mống mắt rất khó làm giả — đây là cách an toàn nhất trong ba cách.", "Vẫn nên có mật khẩu dự phòng phòng khi cảm biến lỗi."] }
    };
    return map[kind] || map.finger;
  }

  function openLearn(key) {
    var d = LEARN[key];
    if (!d) return;
    var grid = $("#learn-grid");
    var detail = $("#learn-detail");
    var body = $("#learn-body");
    if (!grid || !detail || !body) return;
    grid.hidden = true;
    detail.hidden = false;

    var html = "";
    html += '<div class="panel-head"><h2 class="screen-title">' + d.ico + ' ' + d.name + '</h2></div>';
    html += learnSection("Định nghĩa", "<p>" + d.def + "</p>");
    html += learnSection("Phạm vi sử dụng", "<ul>" + d.scope.map(function (x) { return "<li>" + x + "</li>"; }).join("") + "</ul>");
    html += learnSection("Ví dụ", '<div class="learn-ex">' + d.examples.map(function (x) {
      return '<span class="learn-chip' + (key === "pattern" ? " violet" : key === "bio" ? " mint" : "") + '">' + x + '</span>';
    }).join("") + '</div><p style="margin-top:10px">💡 ' + d.tip + '</p>');

    if (key === "text") {
      html += learnSection("Tạo thử — kiểm tra mạnh yếu",
        '<div class="try-box">' +
        '<div class="try-row">' +
        '<input id="try-pw" class="try-input" type="text" maxlength="40" autocomplete="off" autocapitalize="off" autocorrect="off" spellcheck="false" placeholder="Gõ mật khẩu thử, ví dụ: Meo_Xanh!2026">' +
        '<button class="btn primary" type="button" id="try-pw-btn">Kiểm tra</button>' +
        '</div>' +
        '<div class="try-result" id="try-pw-res" hidden></div>' +
        '</div>');
    } else if (key === "pattern") {
      var dots = "";
      for (var i = 1; i <= 9; i++) dots += '<button class="pat-dot" type="button" data-dot="' + i + '">' + i + '</button>';
      html += learnSection("Tạo thử — vẽ hình và kiểm tra mạnh yếu",
        '<div class="pat-wrap">' +
        '<div class="pat-grid" id="pat-grid">' +
        '<svg class="pat-lines" id="pat-lines" aria-hidden="true">' +
        '<polyline class="pat-path" id="pat-path" points=""></polyline>' +
        '<line class="pat-live" id="pat-live" x1="0" y1="0" x2="0" y2="0"></line>' +
        '</svg>' + dots + '</div>' +
        '<div class="pat-side">' +
        '<div class="pat-code" id="pat-code">Chưa chọn chấm nào</div>' +
        '<div class="try-result" id="pat-res" hidden></div>' +
        '<div class="btns"><button class="btn ghost" type="button" id="pat-clear">Xóa và vẽ lại</button></div>' +
        '</div></div>');
    } else {
      html += learnSection("Tạo thử — chọn cách mở khóa và kiểm tra mạnh yếu",
        '<div class="try-box">' +
        '<div class="bio-grid">' +
        '<button class="bio-opt" type="button" data-bio="finger">' +
        '<img class="bio-img" src="images/van-tay.png" alt="Minh hoạ mở khóa bằng vân tay" loading="lazy">' +
        '<span class="bio-name">🫆 Vân tay</span>' +
        '</button>' +
        '<button class="bio-opt" type="button" data-bio="face">' +
        '<img class="bio-img" src="images/khuon-mat.png" alt="Minh hoạ mở khóa bằng khuôn mặt" loading="lazy">' +
        '<span class="bio-name">🧑🏻‍🦱 Khuôn mặt</span>' +
        '</button>' +
        '<button class="bio-opt" type="button" data-bio="iris">' +
        '<img class="bio-img" src="images/mong-mat.png" alt="Minh hoạ mở khóa bằng mống mắt" loading="lazy">' +
        '<span class="bio-name">👁️ Mống mắt</span>' +
        '</button>' +
        '</div>' +
        '<div class="try-result" id="bio-res" hidden></div>' +
        '</div>');
    }

    body.innerHTML = html;
    window.scrollTo({ top: 0, behavior: "smooth" });

    if (key === "text") {
      var btn = $("#try-pw-btn");
      var input = $("#try-pw");
      if (btn) btn.addEventListener("click", function () {
        var v = input.value;
        var box = $("#try-pw-res");
        if (!v) { box.hidden = false; box.innerHTML = '<p class="feedback bad">Em hãy gõ một mật khẩu thử trước nhé!</p>'; return; }
        var r = evaluatePassword(v);
        box.hidden = false;
        box.innerHTML = tryResultHTML(r.score, r.level, r.tips);
      });
      if (input) input.addEventListener("keydown", function (e) { if (e.key === "Enter" && btn) btn.click(); });
    }

    if (key === "pattern") {
      var seq = [];
      var gridEl = $("#pat-grid");
      var pathEl = $("#pat-path");
      var liveEl = $("#pat-live");
      var drawing = false;

      /* Tâm của một chấm, tính theo toạ độ bên trong lưới */
      var centerOf = function (n) {
        var b = $('.pat-dot[data-dot="' + n + '"]', gridEl);
        if (!b) return null;
        return { x: b.offsetLeft + b.offsetWidth / 2, y: b.offsetTop + b.offsetHeight / 2 };
      };

      var drawLines = function (live) {
        var pts = [];
        seq.forEach(function (n) {
          var c = centerOf(n);
          if (c) pts.push(c.x + "," + c.y);
        });
        if (pathEl) pathEl.setAttribute("points", pts.join(" "));
        if (liveEl) {
          if (live && pts.length) {
            liveEl.setAttribute("x1", pts[pts.length - 1].split(",")[0]);
            liveEl.setAttribute("y1", pts[pts.length - 1].split(",")[1]);
            liveEl.setAttribute("x2", live.x);
            liveEl.setAttribute("y2", live.y);
            liveEl.style.opacity = "1";
          } else {
            liveEl.style.opacity = "0";
          }
        }
      };

      var paint = function (live) {
        $$(".pat-dot", gridEl).forEach(function (b) {
          var n = parseInt(b.getAttribute("data-dot"), 10);
          var idx = seq.indexOf(n);
          b.classList.toggle("on", idx !== -1);
          if (idx !== -1) b.setAttribute("data-order", idx + 1);
          else b.removeAttribute("data-order");
        });
        drawLines(live);
        $("#pat-code").textContent = seq.length ? "Hình của em: " + seq.join(" → ") : "Chưa chọn chấm nào";
        var box = $("#pat-res");
        if (seq.length >= 2) {
          var r = evaluatePattern(seq);
          box.hidden = false;
          box.innerHTML = tryResultHTML(r.score, r.level, r.tips);
        } else {
          box.hidden = true;
        }
      };

      var addDot = function (b) {
        if (!b) return;
        var n = parseInt(b.getAttribute("data-dot"), 10);
        if (seq.indexOf(n) === -1) seq.push(n);
      };

      var dotAt = function (x, y) {
        var el = document.elementFromPoint(x, y);
        return el ? el.closest(".pat-dot") : null;
      };

      var localPoint = function (e) {
        var r = gridEl.getBoundingClientRect();
        return { x: e.clientX - r.left, y: e.clientY - r.top };
      };

      /* Vẽ bằng cách vuốt (chuột / cảm ứng) */
      gridEl.addEventListener("pointerdown", function (e) {
        var b = e.target.closest(".pat-dot");
        if (!b) return;
        e.preventDefault();
        drawing = true;
        try { gridEl.setPointerCapture(e.pointerId); } catch (err) {}
        addDot(b);
        paint(localPoint(e));
      });
      gridEl.addEventListener("pointermove", function (e) {
        if (!drawing) return;
        e.preventDefault();
        var p = localPoint(e);
        var b = dotAt(e.clientX, e.clientY);
        if (b) addDot(b);
        paint(p);
      });
      var endDraw = function () {
        if (!drawing) return;
        drawing = false;
        paint();
      };
      gridEl.addEventListener("pointerup", endDraw);
      gridEl.addEventListener("pointercancel", endDraw);

      /* Bấm từng chấm (bàn phím / trình duyệt không hỗ trợ pointer) */
      gridEl.addEventListener("click", function (e) {
        var b = e.target.closest(".pat-dot");
        if (!b) return;
        addDot(b);
        paint();
      });

      $("#pat-clear").addEventListener("click", function () { seq = []; paint(); });
      window.addEventListener("resize", function () { if (document.body.contains(gridEl)) drawLines(); });
    }

    if (key === "bio") {
      $$("[data-bio]", body).forEach(function (b) {
        b.addEventListener("click", function () {
          $$("[data-bio]", body).forEach(function (o) { o.classList.toggle("is-on", o === b); });
          var r = evaluateBio(b.getAttribute("data-bio"));
          var box = $("#bio-res");
          box.hidden = false;
          box.innerHTML = tryResultHTML(r.score, r.level, r.tips);
        });
      });
    }
  }

  /* Mở thẻ / quay lại */
  document.addEventListener("click", function (e) {
    var card = e.target.closest("[data-learn]");
    if (card) { openLearn(card.getAttribute("data-learn")); return; }
    if (e.target.closest("#learn-back")) { showLearnHome(); }
  });

  /* Cho app.js gọi khi bấm tab "Tìm hiểu chung" */
  window.PasswordLabLearn = { showHome: showLearnHome, open: openLearn, showTab: showLearnTab };
})();
