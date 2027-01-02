import { test, expect } from "@playwright/test";
import { API, loginViaApi, playQuiz, answerCurrent, uniqueEmail } from "./helpers";

test("mehmon: bosh sahifa ochiq (namunaviy savollar), shaxsiy bo‘limda ro‘yxatdan o‘tish taklifi; kirgan foydalanuvchi o‘z sahifasiga", async ({ page, request }) => {
  await page.goto("/");
  await expect(page.getByRole("heading", { name: /O‘yin orqali o‘qish/ })).toBeVisible();
  await expect(page.getByText(/Savol 1 \/ 5/)).toBeVisible();
  // Namunaviy savolga javob — natija darhol ko‘rinadi
  await page.locator("#sinab-koring button").filter({ hasText: /\S/ }).nth(4).click();
  await expect(page.getByText(/^(To‘g‘ri!|Noto‘g‘ri\.)/)).toBeVisible();
  // Darsliklar: ro‘yxatdan o‘tmasdan ko‘rish mumkin
  await page.goto("/darsliklar");
  await page.getByRole("button", { name: "4-sinf" }).click();
  await expect(page.getByText(/3 ta darslik · \d+ ta mavzu/).first()).toBeVisible();
  // Shaxsiy bo‘lim — haydab chiqarilmaydi, taklif ko‘rsatiladi
  await page.goto("/progress");
  await expect(page.getByRole("heading", { name: "Natijalar saqlanishi uchun hisob kerak" })).toBeVisible();
  await page.goto("/duel");
  await page.getByRole("button", { name: /Raqib topish/ }).click();
  await expect(page.getByRole("heading", { name: "Davom etish uchun ro‘yxatdan o‘ting" })).toBeVisible();

  await loginViaApi(page, request);
  await page.goto("/");
  await page.waitForURL("**/dashboard");
});

test("to‘liq yo‘l: ro‘yxatdan o‘tish → qahramon/sinf/fan → test → natija → saqlanish → do‘kon → ota-ona", async ({ page }) => {
  const email = uniqueEmail();
  // Bosh sahifa yo‘q: mehmon darhol ro‘yxatdan o‘tishga yo‘naltiriladi; modul onboarding'da tanlanadi
  await page.goto("/register");
  await page.getByLabel("Ismingiz").fill("Aziz");
  await page.getByLabel("Email manzil").fill(email);
  await page.getByLabel("Parol", { exact: true }).fill("secret123");

  // Rozilik belgilanmasa — ro‘yxatdan o‘tib bo‘lmaydi
  await page.getByRole("button", { name: "Ro‘yxatdan o‘tish" }).click();
  await expect(page.getByText("Davom etish uchun ota-ona roziligi kerak")).toBeVisible();
  await page.getByRole("checkbox").check();
  await page.getByRole("button", { name: "Ro‘yxatdan o‘tish" }).click();
  await page.waitForURL("**/onboarding");

  // Birinchi qadam — jins; ro‘yxatdan to‘liq o‘tilmaguncha yon panel yo‘q. Sayt ranglari o‘zgarmaydi.
  await expect(page.getByRole("heading", { name: "Sen o‘g‘il bolamisan yoki qiz bola?" })).toBeVisible();
  await expect(page.locator(".app-sidebar")).toHaveCount(0);
  await page.getByRole("radio", { name: /O‘g‘il bola/ }).click();
  await page.screenshot({ path: "shots/gender-step.png" });
  await page.getByRole("button", { name: /Davom etish/ }).click();
  // O‘g‘il bola uchun o‘ziga xos qahramonlar ro‘yxati
  await expect(page.getByRole("radio", { name: /Kosmonavt Bek/ })).toBeVisible();
  await expect(page.getByRole("radio", { name: /Quruvchi Ekskavator/ })).toBeVisible();
  await expect(page.getByRole("radio", { name: /Kitob-do‘st/ })).toBeVisible(); // hamma uchun
  await expect(page.getByRole("radio", { name: /Bulutcha/ })).toHaveCount(0); // faqat qiz bolalar uchun
  await page.screenshot({ path: "shots/boy-heroes.png" });

  await page.getByRole("radio", { name: /Kosmonavt Bek/ }).click();
  await page.getByRole("button", { name: "Shu qahramonni tanlayman" }).click();
  await page.getByRole("button", { name: /Davom etish/ }).click();
  // Dizayn: tanlanadi → ko‘rinishi chiqadi → yoqmasa tahrirlanadi → davom etish bilan saqlanadi
  const html = page.locator("html");
  await expect(page.getByRole("heading", { name: "Saytingiz qanday rangda bo‘lsin?" })).toBeVisible();
  await expect(html).not.toHaveAttribute("data-main");
  await page.getByRole("button", { name: /Asalari/ }).click();
  await expect(page.getByRole("heading", { name: "Saytingiz shunday ko‘rinadi!" })).toBeVisible();
  await expect(page.getByTestId("design-mock")).toContainText("Salom, Aziz!");
  await expect(html).toHaveAttribute("data-main", "yellow");
  await expect(html).toHaveAttribute("data-theme", "dark");
  await page.getByRole("button", { name: "Tahrirlash" }).click();
  await page.getByRole("radiogroup", { name: "Asosiy rang" }).getByRole("radio", { name: "Ko‘k" }).click();
  await page.getByRole("radiogroup", { name: "Fon" }).getByRole("radio", { name: "Oq" }).click();
  await page.getByRole("radiogroup", { name: "Naqsh" }).getByRole("radio", { name: "Yulduzlar" }).click();
  await expect(html).toHaveAttribute("data-theme", "light");
  await page.getByRole("button", { name: /Davom etish/ }).click();
  await page.getByRole("radio", { name: /3-sinf/ }).click();
  await page.reload(); // sahifa yangilansa ham dizayn joyida
  await expect(html).toHaveAttribute("data-main", "blue");
  await expect(html).toHaveAttribute("data-pattern", "stars");
  await page.getByRole("radio", { name: /3-sinf/ }).click();
  await page.getByRole("button", { name: "Tasdiqlash" }).click();
  await page.getByRole("radio", { name: /Matematika/ }).click();
  await page.getByRole("button", { name: "Darsni boshlash" }).click();
  await page.waitForURL("**/dashboard");
  await expect(page.getByRole("heading", { name: "Salom, Aziz!" })).toBeVisible();
  await expect(page.locator(".app-sidebar").first()).toBeAttached();

  // Testlar ro‘yxati: 5 bosqich, faqat birinchisi ochiq
  await page.getByRole("link", { name: /Testlarni ko‘rish/ }).click();
  await expect(page.getByRole("heading", { name: "5 bosqichli testlar" })).toBeVisible();
  await expect(page.getByText("Oldingi bosqichni kamida 60% bilan yakunlang").first()).toBeVisible();
  await page.getByRole("link", { name: /Boshlash/ }).first().click();

  await expect(page.getByText(/Savol 1 \/ 10/)).toBeVisible();
  await playQuiz(page);
  await expect(page.getByText("Aniqlik")).toBeVisible();
  await expect(page.getByText("1-bosqich · Boshlang‘ich").first()).toBeVisible();
  await expect(page.getByRole("button", { name: "Keyingi bosqich" })).toBeVisible();

  // Saytni qayta yuklagach progress saqlanadi
  await page.goto("/dashboard");
  await page.reload();
  await expect(page.getByText("70 ball", { exact: true })).toBeVisible(); // 10 × 5 + "Birinchi qadam" (20)

  // Ota-ona bo‘limi: PIN, statistika
  await page.goto("/parent");
  await page.getByLabel("Yangi PIN-kod").fill("1234");
  await page.getByLabel("Hisob paroli (tasdiqlash uchun)").fill("secret123");
  await page.getByRole("button", { name: "PIN o‘rnatish va kirish" }).click();
  await expect(page.getByRole("heading", { name: /Ota-onalar kabineti/ })).toBeVisible();
  await expect(page.getByText("Topshirilgan testlar", { exact: true })).toBeVisible();
  await expect(page.getByRole("cell", { name: "1-bosqich · Boshlang‘ich" })).toBeVisible();
  await expect(page.getByText("Ma’lumot kam: kamida 3 ta test kerak")).toBeVisible();
});

test("test o‘rtasida sahifa yangilansa, shu savoldan davom etadi", async ({ page, request }) => {
  await loginViaApi(page, request);
  await page.goto("/quiz?test=level-1");
  await expect(page.getByText(/Savol 1 \/ 10/)).toBeVisible();
  for (let i = 0; i < 3; i++) {
    await answerCurrent(page);
    await page.getByRole("button", { name: /Keyingi savol/ }).click();
  }
  await expect(page.getByText(/Savol 4 \/ 10/)).toBeVisible();
  await page.reload();
  await expect(page.getByText(/Savol 4 \/ 10/)).toBeVisible();
  await expect(page.getByText("7 ta savol qoldi")).toBeVisible();
});

test("xato javobdan keyin yozma tahlil: tanlangan va to‘g‘ri javob, qayerda adashildi, qanday yechiladi", async ({ page, request }) => {
  await loginViaApi(page, request);
  await page.goto("/quiz?test=level-1");
  await expect(page.getByText(/Savol 1 \/ 10/)).toBeVisible();
  await answerCurrent(page, { wrong: true });
  const card = page.getByRole("status").filter({ hasText: "Yana bir bor urinib ko‘r" });
  for (const title of ["Sening javobing", "To‘g‘ri javob", "Qayerda adashding?", "Qanday yechiladi?"]) await expect(card.getByText(title, { exact: true })).toBeVisible();
  await expect(card.getByText(/ga ko‘p|ga kam|ni tanlading/).first()).toBeVisible();
  await page.screenshot({ path: "shots/wrong-analysis.png" });
});

test("xato kirish: noto‘g‘ri parol tushunarli xabar beradi", async ({ page }) => {
  await page.goto("/login");
  await page.getByLabel("Email manzil").fill("nobody@example.com");
  await page.getByLabel("Parol", { exact: true }).fill("wrong-password");
  await page.getByRole("button", { name: "Kirish" }).click();
  await expect(page.getByRole("alert").filter({ hasText: "Email yoki parol noto‘g‘ri" })).toBeVisible();
});

test("internet uzilsa javob 'saqlandi' deb ko‘rsatilmaydi, aloqa tiklangach o‘zi yuboriladi", async ({ page, request, context }) => {
  await loginViaApi(page, request);
  await page.goto("/quiz?test=level-1");
  await expect(page.getByText(/Savol 1 \/ 10/)).toBeVisible();
  await context.setOffline(true);
  await page.locator("main button").filter({ hasText: /^A/ }).first().click();
  await expect(page.getByText(/Internet yo‘q — javobingiz hali yuborilmadi/)).toBeVisible();
  await expect(page.getByText(/To‘g‘ri javob!|Yana bir bor urinib ko‘r/)).toBeHidden();
  await context.setOffline(false);
  await expect(page.getByText(/To‘g‘ri javob!|Yana bir bor urinib ko‘r/)).toBeVisible({ timeout: 30_000 });
  // server tomonda aynan bitta javob saqlangan
  await page.reload();
  await expect(page.getByText(/Savol 2 \/ 10/)).toBeVisible();
});

test("qorong‘i mavzu va katta shrift saqlanadi", async ({ page, request }) => {
  await loginViaApi(page, request);
  await page.goto("/profile");
  await page.getByRole("radio", { name: /Qorong‘i/ }).click();
  await page.getByRole("radio", { name: /Juda katta/ }).click();
  await expect(page.locator("html")).toHaveAttribute("data-theme", "dark");
  await expect(page.locator("html")).toHaveAttribute("data-size", "xlarge");
  const bg = await page.evaluate(() => getComputedStyle(document.body).backgroundColor);
  expect(bg).toBe("rgb(12, 26, 19)");
  await page.reload();
  await expect(page.locator("html")).toHaveAttribute("data-theme", "dark");
  const fontSize = await page.evaluate(() => getComputedStyle(document.documentElement).fontSize);
  expect(parseFloat(fontSize)).toBeGreaterThan(20);
});

test("PWA: manifest, service worker, offline sahifa va API keshlanmaydi", async ({ page, context }) => {
  await page.goto("/login");
  const manifest = await (await page.request.get("/manifest.webmanifest")).json();
  expect(manifest.display).toBe("standalone");
  expect(manifest.icons.map((i: { sizes: string }) => i.sizes)).toContain("512x512");
  await expect(page.locator("link[rel='manifest']")).toHaveCount(1);

  await page.evaluate(async () => {
    await navigator.serviceWorker.ready;
  });
  await page.reload();
  await page.goto("/register");
  await page.goto("/login");

  await context.setOffline(true);
  await page.goto("/login");
  await expect(page.getByText("Qaytganingdan xursandmiz!")).toBeVisible(); // oldin ochilgan sahifa keshdan
  await page.goto("/tasks"); // hech ochilmagan sahifa
  await expect(page.getByRole("heading", { name: "Internet yo‘q" })).toBeVisible();
  await context.setOffline(false);

  const cached = await page.evaluate(async () => {
    const out: string[] = [];
    for (const k of await caches.keys()) for (const r of await (await caches.open(k)).keys()) out.push(r.url);
    return out;
  });
  expect(cached.length).toBeGreaterThan(0);
  expect(cached.filter((u) => u.includes("/api/") || u.includes(":4100"))).toEqual([]);
});

test("ota-ona bo‘limi PIN-kodsiz yopiq", async ({ page, request }) => {
  const { token } = await loginViaApi(page, request);
  const r = await request.get(`${API}/api/parent/overview`, { headers: { Authorization: `Bearer ${token}` } });
  expect(r.status()).toBe(403);
  await page.goto("/parent");
  await expect(page.getByRole("heading", { name: /Ota-onalar uchun bo‘lim/ })).toBeVisible();
  await expect(page.getByRole("heading", { name: /Ota-onalar kabineti/ })).toBeHidden();
});

test("aralash test va imtihondan tugamasdan chiqib bo‘lmaydi; oddiy bosqichda menyu bor", async ({ page, request }) => {
  await loginViaApi(page, request);
  const nav = page.getByRole("link", { name: "Testlar", exact: true });

  // Oddiy bosqichli test: menyu ko‘rinadi
  await page.goto("/quiz?test=level-1");
  await expect(page.getByText(/Savol 1 \/ 10/)).toBeVisible();
  await expect(nav.first()).toBeVisible();

  for (const [test, banner] of [["mixed", /Aralash test tugamaguncha chiqib bo‘lmaydi/], ["exam", /Imtihon tugamaguncha chiqib bo‘lmaydi/]] as const) {
    await page.goto("/tests");
    await page.goto(`/quiz?test=${test}`);
    await expect(page.getByText(/Savol 1 \/ 20/)).toBeVisible();
    await expect(page.getByText(banner)).toBeVisible();
    // Menyu, logotip havolasi va chiqish tugmasi yo‘q
    await expect(nav).toHaveCount(0);
    await expect(page.getByRole("link", { name: /MultiKids/ })).toHaveCount(0);
    await expect(page.getByRole("button", { name: "Chiqish" })).toHaveCount(0);
    // "Orqaga" tugmasi testda qoldiradi
    await page.goBack();
    await page.waitForTimeout(500);
    expect(page.url()).toContain(`/quiz?test=${test}`);
    await expect(page.getByText(/Savol 1 \/ 20/)).toBeVisible();
  }
});

const GRADE_WARNING =/barcha yutuqlar shu sinfda saqlanadi.*noldan boshlanadi/;

test("boshlang‘ich sinfdan o‘tish: ogohlantirish va ota-ona PIN-kodi", async ({ page, request }) => {
  const { token } = await loginViaApi(page, request); // 3-sinf
  const auth = { Authorization: `Bearer ${token}` };
  await page.goto("/profile");
  await page.getByRole("button", { name: "Sinfni o‘zgartirish" }).click();
  const dialog = page.getByRole("dialog");
  await expect(dialog.getByText(GRADE_WARNING)).toBeVisible();
  await expect(dialog.getByText(/ota-ona PIN-kodi kerak/)).toBeVisible();
  await expect(dialog.getByRole("link", { name: "Ota-ona bo‘limiga o‘tish" })).toBeVisible(); // PIN hali yo‘q
  await dialog.getByRole("radio", { name: /4-sinf/ }).click();
  await expect(dialog.getByRole("button", { name: "Sinfga o‘tish" })).toBeDisabled(); // PIN kiritilmaguncha

  // Server ham PIN-kodsiz o‘tkazmaydi
  expect((await request.post(`${API}/api/me/grade`, { data: { grade: 4 }, headers: auth })).status()).toBe(403);

  await request.post(`${API}/api/parent/pin`, { data: { pin: "4321", password: "secret123" }, headers: auth });
  await page.reload();
  await page.getByRole("button", { name: "Sinfni o‘zgartirish" }).click();
  await page.getByLabel("PIN-kod").fill("4321");
  await page.getByRole("button", { name: /Ota-ona sifatida ochish/ }).click();
  await page.getByRole("dialog").getByRole("radio", { name: /4-sinf/ }).click();
  await page.getByRole("button", { name: "Sinfga o‘tish" }).click();
  await page.waitForURL("**/dashboard");
  await expect(page.getByText("4-sinf").first()).toBeVisible();
});

test("har bir sinf alohida profil: yutuqlar o‘z sinfida qoladi, yangi sinf noldan, qaytsa eskisi qaytadi", async ({ page, request }) => {
  const { token } = await loginViaApi(page, request); // 3-sinf
  await request.post(`${API}/api/parent/pin`, { data: { pin: "4321", password: "secret123" }, headers: { Authorization: `Bearer ${token}` } });
  await page.goto("/quiz?test=level-1");
  await expect(page.getByText(/Savol 1 \/ 10/)).toBeVisible();
  await playQuiz(page);
  await expect(page.getByText("Aniqlik")).toBeVisible();

  const points = async () => {
    await page.goto("/dashboard");
    await expect(page.locator("main:visible")).toContainText("Jami ball");
    const card = page.locator("main:visible").getByText("Jami ball").locator("..");
    await expect(card).not.toContainText("–"); // natijalar yuklangunicha procherk ko‘rinadi
    return (await card.innerText()).match(/\d+/)?.[0];
  };
  const switchTo = async (grade: number) => {
    await page.goto("/profile");
    await page.getByRole("button", { name: "Sinfni o‘zgartirish" }).click();
    const dialog = page.getByRole("dialog");
    await expect(dialog.getByText(GRADE_WARNING)).toBeVisible();
    if (await dialog.getByLabel("PIN-kod").count()) {
      await dialog.getByLabel("PIN-kod").fill("4321");
      await dialog.getByRole("button", { name: /Ota-ona sifatida ochish/ }).click();
    }
    await dialog.getByRole("radio", { name: new RegExp(`${grade}-sinf`) }).click();
    await dialog.getByRole("button", { name: "Sinfga o‘tish" }).click();
    await page.waitForURL("**/dashboard");
    await expect(page.getByText(`${grade}-sinf`).first()).toBeVisible();
  };

  const at3 = await points();
  expect(Number(at3)).toBeGreaterThan(0);
  await switchTo(4);
  expect(await points()).toBe("0"); // yangi sinf noldan
  await switchTo(3);
  expect(await points()).toBe(at3); // yutuqlar o‘z joyida
});

test("faqat 1–4-sinflar: onboarding'da modul tanlovi yo‘q, sinf almashtirishda ham faqat 1–4", async ({ page, request }) => {
  await page.goto("/register");
  await page.getByLabel("Ismingiz").fill("Dilnoza");
  await page.getByLabel("Email manzil").fill(uniqueEmail());
  await page.getByLabel("Parol", { exact: true }).fill("secret123");
  await page.getByRole("checkbox").check();
  await page.getByRole("button", { name: "Ro‘yxatdan o‘tish" }).click();
  await page.waitForURL("**/onboarding");
  await expect(page.getByText("O‘zingizga mos modulni tanlang")).toHaveCount(0);
  await page.getByRole("radio", { name: /Qiz bola/ }).click();
  const green = await page.evaluate(() => getComputedStyle(document.documentElement).getPropertyValue("--color-blue-600").trim());
  expect(green).toBe("#23914f"); // qiz bola tanlansa ham sayt ranglari o‘zgarmaydi
  await page.getByRole("button", { name: /Davom etish/ }).click();
  await expect(page.getByRole("radio", { name: /Kosmonavt Bek/ })).toHaveCount(0);
  await page.getByRole("radio", { name: /Bulutcha/ }).click();
  await page.getByRole("button", { name: "Shu qahramonni tanlayman" }).click();
  await page.getByRole("button", { name: /Davom etish/ }).click();
  await page.getByRole("button", { name: /Shirin orzu/ }).click();
  await page.getByRole("button", { name: /Davom etish/ }).click();
  await expect(page.locator("main").getByRole("radio")).toHaveCount(4);
  await expect(page.getByRole("radio", { name: /5-sinf/ })).toHaveCount(0);

  await loginViaApi(page, request);
  await page.goto("/profile");
  await page.getByRole("button", { name: "Sinfni o‘zgartirish" }).click();
  await expect(page.getByRole("dialog").getByRole("radio")).toHaveCount(4);
});

test("til almashtirish: ruscha va o‘zbekcha kirill, tanlov saqlanadi, aralash til yo‘q", async ({ page, request }) => {
  await loginViaApi(page, request);
  await page.goto("/dashboard");
  await expect(page.getByRole("heading", { name: "Salom, Aziz!" })).toBeVisible();

  await page.getByRole("radio", { name: "RU", exact: true }).first().click();
  await expect(page.getByText("Привет, Aziz!")).toBeVisible();
  await expect(page.locator("html")).toHaveAttribute("lang", "ru");
  await expect(page.getByText("Salom, Aziz!")).toBeHidden();
  await expect(page.getByText("Чему научимся сегодня?")).toBeVisible();

  await page.goto("/tests");
  await expect(page.getByRole("heading", { name: "Тесты из 5 уровней" })).toBeVisible();
  await expect(page.getByText("Уровень 1 · Начальный")).toBeVisible();

  // Til qayta yuklangandan keyin ham saqlanadi
  await page.reload();
  await expect(page.getByRole("heading", { name: "Тесты из 5 уровней" })).toBeVisible();

  await page.getByRole("radio", { name: "ЎЗ", exact: true }).first().click();
  await expect(page.getByRole("heading", { name: "5 босқичли тестлар" })).toBeVisible();
  await expect(page.locator("html")).toHaveAttribute("lang", "uz-Cyrl");

  await page.getByRole("radio", { name: "UZ", exact: true }).first().click();
  await expect(page.getByRole("heading", { name: "5 bosqichli testlar" })).toBeVisible();
});

test("kirill rejimida savol matni ham o‘giriladi (o‘zbek tilidagi fan)", async ({ page, request }) => {
  await loginViaApi(page, request, { grade: 3, subject: "native-language", mascot: "kitobdost" });
  await page.addInitScript(() => localStorage.setItem("multikids-locale", "uz-cyrl"));
  await page.goto("/quiz?test=level-1");
  const prompt = (await page.locator("main h1").first().textContent()) ?? "";
  expect(prompt).toMatch(/[А-Яа-яЎўҚқҒғҲҳ]/);
  expect(prompt).not.toMatch(/\b(qaysi|so‘z|harf)\b/i);
});

test("telefonda til tanlash yuqori panelda menyu tugmasi yonida, ochiladigan menyuda yo‘q", async ({ page, request }) => {
  await page.setViewportSize({ width: 390, height: 800 });
  await loginViaApi(page, request);
  await page.goto("/dashboard");
  const header = page.locator("header").first();
  await expect(header.getByRole("radiogroup", { name: /Til/ })).toBeVisible();
  await expect(header.getByRole("button", { name: "Menyu" })).toBeVisible();
  await page.screenshot({ path: "shots/mobile-header.png" });
  await header.getByRole("button", { name: "Menyu" }).click();
  const drawer = page.getByRole("dialog", { name: "Menyu" });
  await expect(drawer.getByRole("link", { name: /Testlar/ })).toBeVisible();
  await expect(drawer.getByRole("radiogroup", { name: /Til/ })).toHaveCount(0);
  await page.screenshot({ path: "shots/mobile-drawer.png" });
});

test("darsliklar: fan moduli → mavzuni qidirish → savollar, qahramon o‘ng tomonda", async ({ page, request }) => {
  await loginViaApi(page, request, { grade: 1, subject: "native-language", mascot: "kitobdost", gender: "boy" });
  await page.goto("/dashboard");
  await page.getByRole("link", { name: "Darsliklar" }).first().click();
  await expect(page).toHaveURL(/\/darsliklar/);

  // 1) Fan modullari: darsligi bor fanlar ochiq, qolganlari "Tez orada"
  await expect(page.getByRole("button", { name: /^Ingliz tili/ })).toBeEnabled();
  await expect(page.getByText("Tez orada")).toHaveCount(0); // 1-sinfda hamma fanning darsligi bor
  await expect(page.getByRole("button", { name: /^Matematika/ })).toBeEnabled();
  await expect(page.getByRole("button", { name: /^Tabiiy fanlar/ })).toBeEnabled();
  await expect(page.getByRole("button", { name: /^Rus tili/ })).toHaveCount(0); // 1-sinfda rus tili o‘qitilmaydi
  await page.screenshot({ path: "test-results/darsliklar-modules.png", fullPage: true });
  await page.getByRole("button", { name: /^O‘qish/ }).click();

  // 2) Qidiruv: «qish» — mavzu nomida, «o‘qish» so‘zi chalg‘itmaydi
  const search = page.getByRole("searchbox", { name: "Mavzuni qidirish" });
  await search.fill("qish");
  await expect(page.getByText(/«qish» bo‘yicha \d+ ta mavzu topildi/)).toBeVisible();
  await expect(page.locator("main mark", { hasText: "qish" }).first()).toBeVisible();
  await search.fill("Ulug‘bek");
  await expect(page.getByText(/«Ulug‘bek» — \d+ ta savolda/).first()).toBeVisible();
  await page.screenshot({ path: "test-results/darsliklar-search.png", fullPage: true });
  await search.fill("zzzqqq");
  await expect(page.getByText(/hech narsa topilmadi/)).toBeVisible();
  await search.fill("");
  // Ko‘rib chiqishda darslar bo‘limlarga ajratilgan, har biri alohida mavzu
  await expect(page.getByRole("heading", { name: "Qoyilman qish ishiga" })).toBeVisible();
  // Bo‘limlar yig‘iladigan: faqat birinchisi ochiq, yopiqlarida darslar soni ko‘rinadi; bitta faol «Boshlash» kartasi
  const winter = page.getByRole("button", { name: "Qoyilman qish ishiga" });
  await expect(winter).toHaveAttribute("aria-expanded", "false");
  await expect(winter).toContainText(/\d+ ta dars/);
  await expect(page.locator("main [aria-expanded=true]")).toHaveCount(1);
  await expect(page.getByRole("button", { name: /Boshlash/ })).toHaveCount(1);
  await winter.click();
  await expect(winter).toHaveAttribute("aria-expanded", "true");
  await page.screenshot({ path: "test-results/darsliklar-lessons.png", fullPage: true });
  await expect(page.locator("main").last()).not.toContainText(/\p{Extended_Pictographic}/u); // stiker emas — ikonka
  await expect(page.getByRole("button", { name: /O‘lkamda qish/ })).toBeVisible();
  await expect(page.getByRole("button", { name: /Takrorlash|takrorlash/ }).first()).toBeVisible();
  await page.getByRole("button", { name: "O‘qish savodxonligi · 1-qism" }).click();
  await expect(page.getByRole("button", { name: /O‘qish savodxonligi · 2-qism/ })).toHaveAttribute("aria-pressed", "false");
  await search.fill("qish");
  await page.getByRole("button", { name: /O‘lkamda qish/ }).click();

  // 3) 1-sinf o‘yin ekrani: tepada «Ortga» + raund, markazda qahramon + savol + ovoz, pastda 2–3 ta katta javob
  await expect(page.getByText("Raund 1/4")).toBeVisible();
  await expect(page.getByText(/O‘lkamda qish/)).toBeVisible();
  const answers = page.locator("main > section").last().getByRole("button");
  await expect(answers).toHaveCount(2); // birinchi o‘yin — «Ha / Yo‘q»
  await expect(answers.first()).toContainText("Ha");
  const back = (await page.getByRole("button", { name: "Ortga" }).boundingBox())!;
  const question = (await page.getByRole("heading", { level: 1 }).boundingBox())!;
  const mascot = (await page.locator("main canvas").first().boundingBox())!;
  const firstAnswer = (await answers.first().boundingBox())!;
  expect(back.y).toBeLessThan(mascot.y);
  expect(mascot.y).toBeLessThan(question.y);
  expect(firstAnswer.y).toBeGreaterThan(question.y + question.height);
  expect(firstAnswer.height).toBeGreaterThanOrEqual(100);
  for (let i = 0; i < 4; i++) {
    await expect(page.getByText(`Raund ${i + 1}/4`)).toBeVisible();
    const opts = await answers.count();
    expect(opts).toBeGreaterThanOrEqual(2);
    expect(opts).toBeLessThanOrEqual(3);
    await answers.first().click();
    if (i === 0) await page.screenshot({ path: "test-results/darsliklar-question.png" });
    await page.getByRole("button", { name: /Keyingisi|Natijani ko‘rish/ }).click();
  }
  await expect(page.getByRole("button", { name: /Yana o‘ynash/ })).toBeVisible();
  await page.screenshot({ path: "test-results/darsliklar-result.png" });

  // Harf darsi: tovush, harf, tushib qolgan harf, bo‘g‘in o‘yinlari
  // «Keyingisi» — darslikdagi keyingi darsni ochadi
  await page.getByRole("button", { name: "Keyingisi" }).click();
  await expect(page.getByText(/Rosa maza qish/).first()).toBeVisible();
  await expect(page.getByText(/^Raund 1\//)).toBeVisible();
  await page.getByRole("button", { name: "Ortga" }).click();
  // Tugatilgan dars belgilanadi (qidiruvda mos bo‘lim avtomatik ochiladi)
  await page.getByRole("searchbox", { name: "Mavzuni qidirish" }).fill("O‘lkamda qish");
  await expect(page.getByRole("button", { name: /O‘lkamda qish.*Bajarilgan/ })).toBeVisible();
  await page.getByRole("button", { name: "Fanlar" }).click();
  await page.getByRole("button", { name: /^Ona tili/ }).click();
  await page.getByRole("searchbox", { name: "Mavzuni qidirish" }).fill("M harfi");
  await expect(page.getByRole("button", { name: /\[m\] tovushi\. M harfi/ })).toBeVisible();
  await page.screenshot({ path: "test-results/darsliklar-letter-cards.png", fullPage: true });
  await page.getByRole("button", { name: /\[m\] tovushi\. M harfi/ }).click();
  await expect(page.getByText("Raund 1/4")).toBeVisible();
  await expect(answers).toHaveCount(3);
  await expect(answers.first().locator("svg")).toBeVisible(); // javobdagi rasm — ikonka
  await expect(page.locator("main").last()).not.toContainText(/\p{Extended_Pictographic}/u);
  await page.screenshot({ path: "test-results/darsliklar-letter.png" });
  await page.getByRole("button", { name: "Ortga" }).click();

  // 4) Rus tili: fanlar, darslar va savollar ruscha
  await page.evaluate(() => localStorage.setItem("multikids-locale", "ru"));
  await page.goto("/darsliklar");
  await page.getByRole("button", { name: /^Чтение/ }).click();
  await expect(page.getByRole("heading", { name: "Чудеса зимы" })).toBeVisible();
  await page.getByRole("searchbox", { name: "Поиск темы" }).fill("зима");
  await page.getByRole("button", { name: /Зима в моём крае/ }).click();
  await expect(page.getByText(/Зима в моём крае/)).toBeVisible();
  await expect(page.getByText("Раунд 1/4")).toBeVisible();
  await expect(page.getByRole("button", { name: "Назад" })).toBeVisible();
  await page.locator("main > section").last().getByRole("button").first().click();
  await expect(page.getByRole("button", { name: /Дальше/ })).toBeVisible();
  await expect(page.locator("main").last()).not.toContainText(/she’rida|so‘zining/);
  await page.screenshot({ path: "test-results/darsliklar-ru.png" });
});

test("darsliklar faqat o‘z sinfi uchun: 2-sinf o‘z kitoblarini ko‘radi", async ({ page, request }) => {
  await loginViaApi(page, request, { grade: 2, subject: "mathematics", mascot: "kitobdost", gender: "boy" });
  await page.goto("/darsliklar");
  await expect(page.getByRole("heading", { name: "2-sinf darsliklari tez orada" })).toHaveCount(0);
  await expect(page.getByRole("button", { name: /^O‘qish/ })).toBeVisible();
  await page.getByRole("button", { name: /^Matematika/ }).click();
  await expect(page.getByRole("button", { name: "Matematika · 2-qism" })).toBeVisible();
  await page.getByRole("button", { name: "O‘nlikkacha to‘ldirib hisoblash" }).click();
  await page.getByRole("button", { name: /31 \+ 9 ko‘rinishida/ }).first().click();
  await expect(page.getByText("Raund 1/6")).toBeVisible();
});

test("darslik natijasi hisobda: ball beriladi, belgi boshqa qurilmada ham turadi, ota-ona ko‘radi", async ({ page, request }) => {
  await loginViaApi(page, request, { grade: 2, subject: "mathematics", mascot: "kitobdost", gender: "boy" });
  const openLesson = async () => {
    await page.goto("/darsliklar");
    await page.getByRole("button", { name: /^Matematika/ }).click();
    await page.getByRole("searchbox", { name: "Mavzuni qidirish" }).fill("31 + 9");
  };
  const lesson = page.getByRole("button", { name: /31 \+ 9 ko‘rinishida/ }).first();
  await openLesson();
  await lesson.click();
  const answers = page.locator("main > section").last().getByRole("button");
  let right = 0;
  for (let i = 0; i < 6; i++) {
    await expect(page.getByText(`Raund ${i + 1}/6`)).toBeVisible();
    const reply = page.waitForResponse((r) => r.url().includes("/api/books/answer"));
    await answers.first().click();
    if ((await (await reply).json()).correct) right++;
    await page.getByRole("button", { name: /Keyingisi|Natijani ko‘rish/ }).click();
  }
  await expect(page.getByText(`${right} / 6`)).toBeVisible();
  if (right) await expect(page.getByText(`+${right * 5} ball`)).toBeVisible();
  await page.screenshot({ path: "test-results/darslik-ball.png" });

  // Boshqa qurilma: qurilma xotirasida hech narsa yo‘q, belgi serverdan keladi
  expect(await page.evaluate(() => Object.keys(localStorage).filter((k) => k.startsWith("multikids-books-done")))).toEqual([]);
  await openLesson();
  await expect(page.getByRole("button", { name: /31 \+ 9 ko‘rinishida.*Bajarilgan/ })).toBeVisible();

  await page.goto("/parent");
  await page.getByLabel("Yangi PIN-kod").fill("4321");
  await page.getByLabel(/Hisob paroli/).fill("secret123");
  await page.getByRole("button", { name: "PIN o‘rnatish va kirish" }).click();
  await expect(page.getByRole("heading", { name: "Darsliklar bo‘yicha" })).toBeVisible();
  await expect(page.getByText(/^1 \/ \d+ dars/)).toBeVisible();
  const card = page.locator("section, div").filter({ has: page.getByRole("heading", { name: "Darsliklar bo‘yicha" }) }).last();
  await expect(card).toContainText(`${right}/6`);
  await card.screenshot({ path: "test-results/ota-ona-darslik.png" });
  await page.setViewportSize({ width: 390, height: 800 });
  expect(await page.evaluate(() => document.documentElement.scrollWidth - innerWidth)).toBeLessThanOrEqual(0);
  await card.screenshot({ path: "test-results/ota-ona-darslik-telefon.png" });
});

test("1-sinf matematika va tabiiy fanlar darsliklari: sanash rasmlari ikonka, savollar o‘ynaladi", async ({ page, request }) => {
  await loginViaApi(page, request, { grade: 1, subject: "mathematics", mascot: "kitobdost", gender: "boy" });
  await page.goto("/darsliklar");
  await page.getByRole("button", { name: /^Matematika/ }).click();
  await expect(page.getByRole("button", { name: "Matematika · 2-qism" })).toBeVisible();
  await page.screenshot({ path: "test-results/darsliklar-math-lessons.png", fullPage: true });
  const search = page.getByRole("searchbox", { name: "Mavzuni qidirish" });
  await search.fill("Narsalar sanog");
  await page.getByRole("button", { name: /Narsalar sanog‘i/ }).first().click();
  await expect(page.getByText("Raund 1/4")).toBeVisible();
  await expect(page.locator("main").last()).not.toContainText(/\p{Extended_Pictographic}/u);
  await page.screenshot({ path: "test-results/darsliklar-math-count.png" });
  const answers = page.locator("main > section").last().getByRole("button");
  for (let i = 0; i < 4; i++) {
    await expect(page.getByText(`Raund ${i + 1}/4`)).toBeVisible();
    await answers.first().click();
    await page.getByRole("button", { name: /Keyingisi|Natijani ko‘rish/ }).click();
  }
  await expect(page.getByRole("button", { name: /Yana o‘ynash/ })).toBeVisible();
  await page.getByRole("button", { name: "Ortga" }).click().catch(() => {});

  await page.goto("/darsliklar");
  await page.getByRole("button", { name: /^Tabiiy fanlar/ }).click();
  await page.getByRole("searchbox", { name: "Mavzuni qidirish" }).fill("O‘simliklar");
  await page.getByRole("button", { name: /O‘simliklar olami/ }).first().click();
  await expect(page.getByText("Raund 1/4")).toBeVisible();
  expect(await answers.count()).toBeGreaterThanOrEqual(2);
  await expect(page.locator("main").last()).not.toContainText(/\p{Extended_Pictographic}/u);
  await page.screenshot({ path: "test-results/darsliklar-science.png" });
});

test("1-sinf ingliz tili darsligi: rasmdagi so‘z, ma’nosi, ibora — ikonkalar bilan", async ({ page, request }) => {
  await loginViaApi(page, request, { grade: 1, subject: "english", mascot: "kitobdost", gender: "boy" });
  await page.goto("/darsliklar");
  await page.getByRole("button", { name: /^Ingliz tili/ }).click();
  await expect(page.getByRole("button", { name: /Greetings — Salomlashish/ })).toBeVisible();
  await page.screenshot({ path: "test-results/darsliklar-english-lessons.png", fullPage: true });
  await page.getByRole("searchbox", { name: "Mavzuni qidirish" }).fill("pen");
  await page.getByRole("button", { name: /It's a pen\./ }).first().click();
  await expect(page.getByText("Raund 1/4")).toBeVisible();
  await expect(page.locator("main").last()).not.toContainText(/\p{Extended_Pictographic}/u);
  const answers = page.locator("main > section").last().getByRole("button");
  for (let i = 0; i < 4; i++) {
    await expect(page.getByText(`Raund ${i + 1}/4`)).toBeVisible();
    if (i < 2) await page.screenshot({ path: `test-results/darsliklar-english-${i + 1}.png` });
    await answers.first().click();
    await page.getByRole("button", { name: /Keyingisi|Natijani ko‘rish/ }).click();
  }
  await expect(page.getByRole("button", { name: /Yana o‘ynash/ })).toBeVisible();
});

test("bosh sahifada shaxmat kartasi: mehmonda ham, kirgan bolada ham; telefon burilganda sahifa kengayib ketmaydi", async ({ page, request }) => {
  await page.goto("/");
  await page.getByRole("link", { name: /Shaxmat.*Ko‘rish/s }).click();
  await page.waitForURL("**/shaxmat");
  await loginViaApi(page, request);
  await page.goto("/dashboard");
  await page.getByRole("link", { name: /Shaxmat: o‘yna/ }).click();
  await page.waitForURL("**/shaxmat");
  for (const url of ["/dashboard", "/quiz?mode=test&level=1"]) {
    await page.setViewportSize({ width: 820, height: 400 });
    await page.goto(url);
    await expect(page.locator("canvas").first()).toBeVisible();
    await page.waitForTimeout(1200);
    await page.setViewportSize({ width: 360, height: 740 });
    await expect.poll(() => page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(360);
  }
});
