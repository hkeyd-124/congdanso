/* ============================================================
   Dữ liệu tĩnh cho app "Tôn trọng bản quyền"
   ============================================================ */
window.BQ_DATA = {
  /* ---------- Thẻ 1: câu hỏi nhanh ---------- */
  quickQuiz: [
    {
      q: "Tác phẩm của em có bản quyền ngay khi nào?",
      opts: ["Khi em đăng ký với cơ quan nhà nước", "Ngay khi em tạo ra tác phẩm", "Khi em dán dấu © lên tác phẩm"],
      answer: 1,
      exp: "Bản quyền phát sinh tự động ngay khi tác phẩm được tạo ra, không cần đăng ký hay dán dấu ©."
    },
    {
      q: "Quyền nào sau đây là quyền nhân thân của tác giả?",
      opts: ["Quyền sao chép tác phẩm", "Quyền đứng tên tác giả trên tác phẩm", "Quyền bán bản sao tác phẩm"],
      answer: 1,
      exp: "Đứng tên tác giả là quyền nhân thân, gắn với con người tác giả và thường không chuyển nhượng được."
    },
    {
      q: "Em chép một đoạn ngắn trong sách để bình luận trong bài tập. Cần làm gì?",
      opts: ["Không cần làm gì cả", "Ghi rõ tên tác giả và nguồn", "Phải xin phép tác giả bằng văn bản"],
      answer: 1,
      exp: "Trích dẫn hợp lý cho học tập thì được, nhưng phải ghi rõ tác giả và nguồn."
    },
    {
      q: "Logo và tên thương hiệu của một cửa hàng được bảo vệ bởi loại quyền nào?",
      opts: ["Bản quyền tác giả", "Thương hiệu", "Bằng sáng chế"],
      answer: 1,
      exp: "Tên gọi, logo dùng để phân biệt sản phẩm được bảo hộ bởi quyền sở hữu công nghiệp — thương hiệu."
    },
    {
      q: "Đăng lại ảnh của người khác lên mạng xã hội mà có ghi nguồn thì có vi phạm không?",
      opts: ["Không, vì đã ghi nguồn", "Có thể vẫn vi phạm, vì chưa được tác giả cho phép", "Chỉ vi phạm khi bán ảnh"],
      answer: 1,
      exp: "Ghi nguồn chưa đủ — đăng lại là dùng tác phẩm, cần được tác giả cho phép."
    }
  ],

  /* ---------- Thẻ 2: tình huống ----------
     ask: đáp án đúng cho "Có cần xin phép tác giả không?" (true = Có)
     cite: đáp án đúng cho "Có cần trích nguồn không?" (true = Có)
     level: safe | careful | violate
  */
  situations: [
    {
      text: "Em chép nguyên một đoạn 5 câu trong bài văn mẫu của bạn cùng lớp vào bài tập làm văn của mình, không ghi gì.",
      ask: true, cite: true, level: "violate",
      exp: "Chép nguyên văn bài của người khác mà không xin phép và không trích dẫn là sao chép — gian lận học thuật. Cần xin phép tác giả và ghi rõ nguồn."
    },
    {
      text: "Em lấy một bức ảnh chụp phong cảnh trên Google Images, đăng lên trang trường mà không hỏi ai.",
      ask: true, cite: true, level: "violate",
      exp: "Ảnh trên Google vẫn có tác giả. Đăng lại là dùng tác phẩm nên cần xin phép, và luôn phải ghi nguồn."
    },
    {
      text: "Em trích 2 câu thơ trong Truyện Kiều để phân tích trong bài văn, có ghi tên Nguyễn Du và tên tác phẩm.",
      ask: false, cite: true, level: "safe",
      exp: "Trích dẫn ngắn để phân tích, có ghi tác giả và tác phẩm là hợp lý. Không cần xin phép, nhưng phải trích nguồn."
    },
    {
      text: "Em dùng một bản nhạc có ghi \"Miễn phí sử dụng\" trên mạng, nhưng chỗ ghi nguồn chỉ ghi \"Nguồn: Google\".",
      ask: false, cite: true, level: "careful",
      exp: "Nhạc ghi miễn phí thì không cần xin phép, nhưng \"Nguồn: Google\" không phải là nguồn thật. Phải tìm đúng tên tác giả và trang gốc để ghi nguồn."
    },
    {
      text: "Em tự chụp một bức ảnh có bạn mình đang cầm một bức tranh do bạn khác vẽ, rồi đăng ảnh lên mạng xã hội.",
      ask: true, cite: true, level: "careful",
      exp: "Ảnh là của em, nhưng trong ảnh có tác phẩm của người khác (bức tranh). Đăng ảnh là dùng cả bức tranh đó — nên xin phép bạn vẽ tranh và ghi nguồn."
    },
    {
      text: "Em đọc một ý tưởng hay trong sách, rồi tự viết lại bằng lời của mình, không chép câu nào của sách.",
      ask: false, cite: true, level: "safe",
      exp: "Ý tưởng không được bảo hộ bản quyền, chỉ cách diễn đạt mới được. Em viết lại bằng lời mình thì không cần xin phép, nhưng nên ghi nguồn ý tưởng."
    },
    {
      text: "Em chép nguyên 3 câu trong sách vào bài, chỉ đổi vài từ cho khác đi.",
      ask: true, cite: true, level: "violate",
      exp: "Đổi vài từ mà vẫn giữ nguyên câu chữ, cấu trúc thì vẫn là sao chép. Cần xin phép và trích nguồn — hoặc tốt hơn là tự viết lại hoàn toàn."
    },
    {
      text: "Em dùng một đoạn nhạc không lời trong video bài tập nhóm, video chỉ để nộp cho cô giáo, không đăng ở đâu.",
      ask: false, cite: true, level: "careful",
      exp: "Dùng trong bài học, không công khai, không thu tiền thì thường được coi là hợp lý — không cần xin phép, nhưng vẫn nên ghi nguồn bản nhạc."
    },
    {
      text: "Em tải một bộ ảnh có giấy phép Creative Commons (ghi rõ được dùng tự do), dùng làm bìa báo tường và ghi tên tác giả.",
      ask: false, cite: true, level: "safe",
      exp: "Giấy phép Creative Commons đã cho phép dùng, nên không cần xin phép riêng. Vẫn phải ghi tên tác giả theo điều kiện của giấy phép."
    },
    {
      text: "Em lấy bài viết của một trang web, xóa tên tác giả đi rồi đăng lại dưới tên mình.",
      ask: true, cite: true, level: "violate",
      exp: "Xóa tên tác giả và nhận là của mình là vi phạm nặng: vừa xâm phạm quyền tài sản, vừa xâm phạm quyền nhân thân (quyền đứng tên tác giả)."
    },
    {
      text: "Em vẽ lại một nhân vật hoạt hình nổi tiếng rồi bán tranh đó cho các bạn.",
      ask: true, cite: true, level: "violate",
      exp: "Nhân vật hoạt hình là tác phẩm có bản quyền. Vẽ lại rồi bán là dùng tác phẩm để kinh doanh — phải xin phép chủ sở hữu."
    },
    {
      text: "Em dùng một đoạn văn của tác giả đã mất hơn 100 năm để làm ví dụ trong bài giảng của lớp.",
      ask: false, cite: true, level: "safe",
      exp: "Tác phẩm đã hết thời hạn bảo hộ thì dùng tự do, không cần xin phép. Vẫn nên ghi nguồn để người đọc biết xuất xứ."
    }
  ],

  /* ---------- Thẻ 3: bài mẫu điền chỗ trống ----------
     answers: mảng các đáp án được chấp nhận (so khớp sau khi bỏ dấu, chữ thường)
  */
  fillExercises: [
    {
      quote: "\"Trăm năm trong cõi người ta, / Chữ tài chữ mệnh khéo là ghét nhau.\"",
      missing: "Đoạn thơ trên thiếu tên tác giả và tên tác phẩm.",
      fields: {
        author: { label: "Tên tác giả", answers: ["nguyen du", "nguyễn du"] },
        work: { label: "Tên tác phẩm", answers: ["truyen kieu", "truyện kiều", "doan truong tan thanh", "đoạn trường tân thanh"] },
        source: { label: "Nguồn (link/sách)", answers: ["wikipedia", "vi.wikipedia.org", "sach giao khoa", "sgk", "ngu van 9", "ngữ văn 9", "ngu van 10", "ngữ văn 10", "van hoc 9", "văn học 9"] }
      }
    },
    {
      quote: "\"Tôi chỉ có một ham muốn, ham muốn tột bậc, là làm sao cho nước ta được hoàn toàn độc lập, dân ta được hoàn toàn tự do, đồng bào ai cũng có cơm ăn áo mặc, ai cũng được học hành.\"",
      missing: "Câu nói trên thiếu người nói và nguồn ghi lại.",
      fields: {
        author: { label: "Người nói", answers: ["ho chi minh", "hồ chí minh", "bac ho", "bác hồ", "nguyen ai quoc", "nguyễn ái quốc"] },
        work: { label: "Tên tác phẩm / văn bản", answers: ["tuyen ngon doc lap", "tuyên ngôn độc lập", "ho chi minh toan tap", "hồ chí minh toàn tập", "tra loi phong van", "trả lời phỏng vấn"] },
        source: { label: "Nguồn (link/sách)", answers: ["wikipedia", "vi.wikipedia.org", "ho chi minh toan tap", "hồ chí minh toàn tập", "sach giao khoa", "sgk", "ngu van 12", "ngữ văn 12"] }
      }
    },
    {
      quote: "Bức ảnh em bé chạy trên con đường sau vụ bom napalm (1972) nổi tiếng thế giới, được đăng lại trên một trang tin mà không ghi tác giả hay nguồn ảnh.",
      missing: "Bức ảnh trên thiếu tên tác giả, tên tác phẩm và nguồn.",
      fields: {
        author: { label: "Tên tác giả", answers: ["nick ut", "huynh cong ut", "huỳnh công út", "ut", "út"] },
        work: { label: "Tên tác phẩm", answers: ["the terror of war", "em be napalm", "em bé napalm", "napalm girl", "co be napalm", "cô bé napalm"] },
        source: { label: "Nguồn (link/sách)", answers: ["wikipedia", "vi.wikipedia.org", "ap", "associated press", "bao", "báo"] }
      }
    },
    {
      quote: "\"Học, học nữa, học mãi.\"",
      missing: "Câu nói trên thiếu người nói.",
      fields: {
        author: { label: "Người nói", answers: ["lenin", "v.i. lenin", "v i lenin", "vladimir lenin", "vladimir ilyich lenin"] },
        work: { label: "Tên tác phẩm / nguồn ghi lại", answers: ["khong ro", "không rõ", "chua ro", "chưa rõ", "cau noi", "câu nói", "danh ngon", "danh ngôn"] },
        source: { label: "Nguồn (link/sách)", answers: ["wikipedia", "vi.wikipedia.org", "danh ngon", "danh ngôn", "sach giao khoa", "sgk"] }
      }
    }
  ]
};
