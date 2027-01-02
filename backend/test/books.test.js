import test, { before, after } from "node:test";
import assert from "node:assert/strict";
import { boot } from "../test-support/api.js";
import { BOOKS } from "../src/books/index.js";

let t;
before(async () => {
  t = await boot();
});
after(async () => {
  await t?.stop();
});

const topicsOf = (b) => b.sections.flatMap((s) => s.topics);

test("darsliklar: har dars alohida mavzu, har savolda 2–3 ta har xil variant, hamma matn ikki tilda", () => {
  const ids = new Set();
  const topicIds = new Set();
  for (const b of BOOKS) {
    assert.ok(b.title.uz && b.title.ru, b.id);
    for (const s of b.sections) {
      assert.ok(s.title.uz && s.title.ru, `${b.id}/${s.id}`);
      for (const tp of s.topics) {
        assert.ok(!topicIds.has(tp.id), tp.id);
        topicIds.add(tp.id);
        assert.ok(tp.title.uz && tp.title.ru, tp.id);
        assert.ok(tp.questions.length >= 3, `${tp.id}: kamida 3 ta savol`);
        if (tp.review) continue;
        for (const q of tp.questions) {
          assert.ok(q.prompt.uz && q.prompt.ru && q.explanation.uz && q.explanation.ru, q.id);
          const n = q.options.length;
          assert.ok(n >= 2 && n <= 3, `${q.id}: 2–3 ta katta javob`);
          assert.ok(q.answer >= 0 && q.answer < n, q.id);
          assert.ok(q.options.every((o) => o.uz && o.ru), q.id);
          assert.equal(new Set(q.options.map((o) => o.uz)).size, n, `${q.id} (uz)`);
          assert.equal(new Set(q.options.map((o) => o.ru)).size, n, `${q.id} (ru)`);
          assert.ok(!ids.has(q.id), q.id);
          ids.add(q.id);
        }
      }
    }
  }
  assert.ok(ids.size >= 500);
  assert.ok(topicIds.size >= 150);
});

test("1-sinf mini-o‘yinlari: harf va o‘qish darslari turiga qarab, savollar qisqa", () => {
  const all = BOOKS.filter((b) => b.grade === 1).flatMap((b) => topicsOf(b).filter((x) => !x.review).map((x) => ({ ...x, book: b.id })));
  const kinds = (id) => new Set(all.find((x) => x.id === id).questions.map((q) => q.kind));
  assert.deepEqual([...kinds("alifbe-1.m")].sort(), ["case", "missing", "sound", "syllables"]);
  assert.ok(kinds("oqish-1-1.olkamda-qish").has("yesno") && kinds("oqish-1-1.olkamda-qish").has("riddle") && kinds("oqish-1-1.olkamda-qish").has("meaning"));
  for (const tp of all.filter((x) => x.book !== "ona-tili-1-1" && x.book !== "ona-tili-1-2" && x.questions[0].kind !== "choice"))
    for (const q of tp.questions)
      for (const lang of ["uz", "ru"]) {
        const words = q.prompt[lang].split(/\s+/).filter((w) => /\p{L}|\d/u.test(w)).length;
        assert.ok(words >= 4 && words <= 11, `${q.id} [${lang}]: ${q.prompt[lang]}`);
      }
});

test("darsliklar API: ro‘yxat, dars bo‘yicha mashq (javobsiz, ikki tilda), serverda tekshirish", async () => {
  const { token } = await t.signup("books");
  // Mehmon ro‘yxatni ko‘radi (1-sinf), lekin mashq boshlay olmaydi
  assert.ok((await t.call("GET", "/api/books")).body.books.every((b) => b.grade === 1), "mehmonga 1-sinf");

  const list = (await t.call("GET", "/api/books", { token })).body.books;
  assert.deepEqual(list.map((b) => b.id), ["alifbe-1", "ona-tili-1-1", "ona-tili-1-2", "oqish-1-1", "oqish-1-2", "matematika-1-1", "matematika-1-2", "tabiiy-fanlar-1-1", "tabiiy-fanlar-1-2", "ingliz-tili-1"]);
  assert.equal(list[3].title.ru, "Литературное чтение");

  const quiz = (await t.call("GET", "/api/books/topics/oqish-1-1.navroz/quiz", { token })).body;
  assert.equal(quiz.topic.title.uz, "Kulib keldi Navro‘zim");
  assert.equal(quiz.questions.length, topicsOf(BOOKS[3]).find((x) => x.id === "oqish-1-1.navroz").questions.length);
  assert.ok(quiz.questions.every((q) => !("correctIndex" in q) && !("answer" in q) && q.options.length <= 3 && q.prompt.ru && q.options.every((o) => o.ru)));
  const yesno = quiz.questions.find((x) => x.kind === "yesno");
  assert.deepEqual(yesno.options.map((o) => o.uz), ["Ha", "Yo‘q"], "Ha / Yo‘q joyida qoladi");

  const q = quiz.questions[0];
  assert.equal((await t.call("POST", "/api/books/answer", { token, body: { quizId: quiz.quizId, questionId: q.id, answer: 9 } })).status, 400);
  const first = await t.call("POST", "/api/books/answer", { token, body: { quizId: quiz.quizId, questionId: q.id, answer: 0 } });
  assert.equal(first.status, 200);
  assert.ok(first.body.explanation.uz && first.body.explanation.ru);
  assert.equal(first.body.correct, first.body.correctIndex === 0);
  const again = await t.call("POST", "/api/books/answer", { token, body: { quizId: quiz.quizId, questionId: q.id, answer: 1 } });
  assert.deepEqual(again.body, first.body, "birinchi javob hisoblanadi, ikkinchisi uni o‘zgartirmaydi");

  const review = (await t.call("GET", "/api/books/topics/oqish-1-1.qish-takror/quiz", { token })).body;
  assert.equal(review.questions.length, 10, "takrorlash darsi bo‘lim savollaridan 10 tasini oladi");
  assert.ok(review.questions.every((x) => x.id.startsWith("oqish-1-1.")));

  assert.equal((await t.call("GET", "/api/books/topics/oqish-1-1.yoq/quiz", { token })).status, 404);
});

test("darsliklar qidiruvi: fan bo‘yicha, so‘z boshidan, ruscha ham; mashq qidirilgan so‘zga qaratiladi", async () => {
  const { token } = await t.signup("books-search");
  const search = async (qs) => (await t.call("GET", `/api/books/search?${qs}`, { token })).body.topics;

  const all = await search("subject=reading");
  assert.ok(all.length >= 50 && all.every((x) => x.bookId.startsWith("oqish")));
  assert.ok((await search("book=alifbe-1")).every((x) => x.bookId === "alifbe-1"));

  const qish = await search(`subject=reading&q=${encodeURIComponent("qish")}`);
  assert.ok(qish[0].titleHit && !qish[0].review, "dars birinchi, takrorlash keyin");
  assert.ok(qish.some((x) => x.topicId === "oqish-1-1.olkamda-qish"));
  assert.ok(!qish.some((x) => x.topicId === "oqish-1-1.oqishni-bilsang"), "«o‘qish» «qish» deb topilmaydi");

  const ru = await search(`subject=reading&q=${encodeURIComponent("зима")}`);
  assert.ok(ru.length > 0 && ru[0].titleHit, "ruscha nom bo‘yicha ham topiladi");

  assert.deepEqual(await search("q=zzzqqq"), []);
  assert.equal((await search("subject=mathematics")).length, 84, "matematika: 74 dars + 10 takrorlash");
  assert.equal((await search("subject=english")).length, 56, "ingliz tili: 42 dars + 14 takrorlash");
  assert.equal((await search("subject=russian")).length, 0, "1-sinfda rus tili yo‘q");
  assert.equal((await t.call("GET", "/api/books/search?subject=nope", { token })).status, 400);

  const nav = (await search(`subject=reading&q=${encodeURIComponent("Navro'z")}`))[0];
  assert.equal(nav.topicId, "oqish-1-1.navroz", "apostrof turi farq qilmaydi");

  const focused = (await t.call("GET", `/api/books/topics/oqish-1-1.jonajon-yurtim/quiz?q=${encodeURIComponent("Samarqand")}`, { token })).body;
  assert.equal(focused.focus, "Samarqand");
  assert.ok(focused.questions.length >= 1 && focused.questions.length < 6);
});

test("darsliklar faqat o‘quvchining sinfi uchun: boshqa sinf darsliklari 2-sinfga yopiq", async () => {
  const { token } = await t.signup("books-grade2", { grade: 2, subject: "mathematics", mascot: "kitobdost" });
  const list = (await t.call("GET", "/api/books", { token })).body.books;
  assert.deepEqual(list.map((b) => b.id), ["ona-tili-2-1", "ona-tili-2-2", "oqish-2-1", "matematika-2-1", "matematika-2-2", "tabiiy-fanlar-2-1", "rus-tili-2", "ingliz-tili-2"]);
  const found = (await t.call("GET", "/api/books/search?subject=reading", { token })).body.topics;
  assert.ok(found.length > 0 && found.every((x) => x.bookId === "oqish-2-1"), "qidiruv ham faqat o‘z sinfidan");
  assert.equal((await t.call("GET", "/api/books/topics/matematika-2-1.q31-9/quiz", { token })).body.questions.length, 6);
  assert.equal((await t.call("GET", "/api/books/topics/oqish-1-1.navroz/quiz", { token })).status, 403, "1-sinf darsligi yopiq");
});

test("4-sinf darsliklari: 10 ta kitob, barcha fanlar, savollar to‘g‘ri tuzilgan", async () => {
  const g4 = BOOKS.filter((b) => b.grade === 4);
  assert.equal(g4.length, 10, "4-sinf: 10 ta darslik");
  assert.deepEqual([...new Set(g4.map((b) => b.subject))].sort(), ["english", "mathematics", "native-language", "natural-science", "reading", "russian"]);
  for (const b of g4)
    for (const tp of topicsOf(b)) {
      assert.ok(tp.questions.length >= 4, `${tp.id}: savollar yetarli`);
      for (const q of tp.review ? [] : tp.questions) {
        const opts = q.options.map((o) => o.uz);
        assert.equal(opts.length, 3, q.id);
        assert.equal(new Set(opts).size, 3, `${q.id}: javoblar takrorlanmaydi`);
        assert.ok(!opts.some((o) => /NaN|undefined|Infinity/.test(o)), q.id);
      }
    }
  // Kasr va bo‘linish generatorlari to‘g‘ri hisoblaydi
  const pct = topicsOf(g4.find((b) => b.id === "matematika-4-3")).find((x) => x.id.endsWith(".foiz"));
  for (const q of pct.questions) {
    const m = q.prompt.uz.match(/^(\d+) ning (\d+)% i/);
    if (m) assert.equal(q.options[0].uz, String((+m[1] * +m[2]) / 100), q.id);
  }

  const { token } = await t.signup("books-grade4", { grade: 4, subject: "mathematics", mascot: "kitobdost" });
  const list = (await t.call("GET", "/api/books", { token })).body.books;
  assert.equal(list.length, 10);
  assert.ok(list.every((b) => b.grade === 4));
  const quiz = (await t.call("GET", "/api/books/topics/matematika-4-1.bolinish-3/quiz", { token })).body;
  assert.equal(quiz.questions.length, 6);
  assert.equal((await t.call("GET", "/api/books/topics/oqish-1-1.navroz/quiz", { token })).status, 403, "1-sinf darsligi yopiq");
  const { token: t1 } = await t.signup("books-grade1-g4");
  assert.equal((await t.call("GET", "/api/books/topics/rus-tili-4.leto/quiz", { token: t1 })).status, 403, "4-sinf darsligi 1-sinfga yopiq");
});

test("1-sinf matematika va tabiiy fanlar: hisob o‘yinlari to‘g‘ri, rasmlar bilan sanash", async () => {
  const math = BOOKS.filter((b) => b.grade === 1 && b.subject === "mathematics").flatMap((b) => topicsOf(b).filter((x) => !x.review));
  assert.equal(math.length, 74, "74 ta matematika darsi");
  for (const tp of math)
    for (const q of tp.questions) {
      if (q.counts) assert.ok(q.counts.every((c) => c.emoji && c.n >= 1 && c.n <= 10), q.id);
      const expr = q.display?.match(/^(\d+) ([+−]) (\d+) = \?$/);
      if (expr) {
        const v = expr[2] === "+" ? +expr[1] + +expr[3] : +expr[1] - +expr[3];
        assert.equal(q.options[q.answer].uz, String(v), q.id);
      }
    }
  const science = BOOKS.filter((b) => b.grade === 1 && b.subject === "natural-science").flatMap((b) => topicsOf(b).filter((x) => !x.review));
  assert.equal(science.length, 28, "28 ta tabiiy fanlar darsi");
  for (const tp of science) assert.deepEqual([...new Set(tp.questions.map((q) => q.kind))].sort(), ["choice", "riddle", "yesno"], tp.id);

  const english = topicsOf(BOOKS.find((b) => b.id === "ingliz-tili-1")).filter((x) => !x.review);
  assert.equal(english.length, 42, "42 ta ingliz tili darsi");
  for (const tp of english) {
    assert.deepEqual([...new Set(tp.questions.map((q) => q.kind))].sort(), ["choice", "meaning", "yesno"], tp.id);
    assert.ok(tp.questions[0].picture || tp.questions[0].display, `${tp.id}: rasm yoki son bilan`);
  }

  const { token } = await t.signup("books-math");
  const quiz = (await t.call("GET", "/api/books/topics/matematika-1-1.sanoq/quiz", { token })).body;
  assert.ok(quiz.questions.some((q) => q.counts?.length > 0), "sanash savolida rasmlar soni keladi");
});

for (const [grade, count] of [[2, 8], [3, 8]]) test(`${grade}-sinf darsliklari: ${count} ta kitob, savollar to‘g‘ri tuzilgan, hisoblar mustaqil tekshiriladi`, async () => {
  const own = BOOKS.filter((b) => b.grade === grade);
  assert.equal(own.length, count);
  assert.deepEqual([...new Set(own.map((b) => b.subject))].sort(), ["english", "mathematics", "native-language", "natural-science", "reading", "russian"]);
  let computed = 0;
  for (const b of own)
    for (const tp of topicsOf(b)) {
      assert.ok(tp.questions.length >= (b.subject === "mathematics" ? 6 : 5), `${tp.id}: savollar yetarli`);
      for (const q of tp.review ? [] : tp.questions) {
        const opts = q.options.map((o) => o.uz);
        assert.equal(opts.length, 3, q.id);
        assert.ok(!opts.some((o) => /NaN|undefined|Infinity/.test(o)) && !/NaN|undefined/.test(q.prompt.uz + q.prompt.ru), q.id);
        // «12 × 3 = ?» ko‘rinishidagi har bir misol generatorsiz qayta hisoblanadi
        const m = b.subject === "mathematics" && q.prompt.uz.match(/^([\d\s()+−×:]+) = \?( \(qoldiqli\))?$/);
        if (!m) continue;
        const js = m[1].replace(/\s/g, "").replace(/−/g, "-").replace(/×/g, "*").replace(/:/g, "/");
        const value = Function(`return ${js}`)();
        const n = (o) => o.replace(/ \(.*/, "").replace(/\s/g, "");
        if (m[2]) {
          const [a, d] = js.split("/").map(Number);
          assert.equal(opts[0].replace(/(\d) (?=\d{3})/g, "$1"), `${Math.floor(a / d)} (qoldiq ${a % d})`, q.id);
        } else {
          assert.equal(n(opts[0]), String(value), `${q.id}: ${q.prompt.uz}`);
          assert.ok(opts.slice(1).every((o) => n(o) !== String(value)), q.id);
        }
        computed++;
      }
    }
  assert.ok(computed > 150, `${computed} ta misol tekshirildi`);

  const { token } = await t.signup(`books-own-${grade}`, { grade, subject: "mathematics", mascot: "kitobdost" });
  const list = (await t.call("GET", "/api/books", { token })).body.books;
  assert.equal(list.length, count);
  assert.ok(list.every((b) => b.grade === grade));
  const math = grade === 2 ? "matematika-2-2.qoshish-50" : "matematika-3-1.qoshish-16";
  assert.equal((await t.call("GET", `/api/books/topics/${math}/quiz`, { token })).body.questions.length, 6);
  assert.equal((await t.call("GET", "/api/books/topics/rus-tili-4.leto/quiz", { token })).status, 403, "4-sinf darsligi yopiq");
});
