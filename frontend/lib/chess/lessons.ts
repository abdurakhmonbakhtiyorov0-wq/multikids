// "Shaxmatni noldan o‘rganish" darslari. Har dars — qisqa qadamlar: tushuntirish, katakni topish, yulduz yig‘ish, yurish, savol.
// Barcha holatlar scripts/check-lessons.mjs da tekshiriladi (qonuniylik, motlar, yulduzlarga yetib borish). Ro‘yxat backend/src/chessLearn.js bilan bir xil.
import { Chess } from "chess.js";

export type Bi = { uz: string; ru: string };
type Base = { text: Bi; fen?: string; arrows?: string[]; marks?: string[] };
export type Step =
  | (Base & { kind: "say" })
  /** Shu kataklarni bosish. */
  | (Base & { kind: "tap"; squares: string[] })
  /** Bitta dona bilan hamma yulduz (yoki raqib donasi)ni yig‘ish; raqib yurmaydi. */
  | (Base & { kind: "stars"; actor: string; stars: string[] })
  /** To‘g‘ri yurish(lar): [mening variantlarim], [raqib javobi], [mening variantlarim]... `mate` — istalgan mot qabul. */
  | (Base & { kind: "move"; line: string[][]; hint: Bi; mate?: boolean; done?: Bi })
  | (Base & { kind: "quiz"; options: Bi[]; right: number; why?: Bi });
export type Lesson = { id: string; piece: string; title: Bi; about: Bi; steps: Step[] };
export type Unit = { title: Bi; about: Bi; color: string; lessons: Lesson[] };

const b = (uz: string, ru: string): Bi => ({ uz, ru });
const START = "rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq - 0 1";
/** Boshlang‘ich holatdan yurishlar qilingandan keyingi holat. */
const after = (sans: string) => {
  const c = new Chess();
  for (const s of sans.split(" ")) c.move(s);
  return c.fen();
};
const YES = b("Ha", "Да");
const NO = b("Yo‘q", "Нет");

export const UNITS: Unit[] = [
  {
    title: b("Taxta va donalar", "Доска и фигуры"),
    about: b("Kim qanday yuradi", "Кто как ходит"),
    color: "from-emerald-600 to-emerald-800",
    lessons: [
      {
        id: "board", piece: "wp",
        title: b("Taxta bilan tanishuv", "Знакомство с доской"),
        about: b("Kataklar va ularning nomlari", "Клетки и их имена"),
        steps: [
          { kind: "say", text: b("Salom! Men senga shaxmatni noldan o‘rgataman. Bu taxta: 8 ta qator, 8 ta ustun, jami 64 ta katak.", "Привет! Я научу тебя шахматам с нуля. Это доска: 8 рядов, 8 столбцов, всего 64 клетки.") },
          { kind: "say", text: b("Ustunlar harf bilan ataladi: a dan h gacha. Yonib turgani e ustuni.", "Столбцы называются буквами: от a до h. Светится столбец e."), marks: ["e1", "e2", "e3", "e4", "e5", "e6", "e7", "e8"] },
          { kind: "say", text: b("Qatorlar raqam bilan ataladi: 1 dan 8 gacha. Yonib turgani 4-qator.", "Ряды называются цифрами: от 1 до 8. Светится 4-й ряд."), marks: ["a4", "b4", "c4", "d4", "e4", "f4", "g4", "h4"] },
          { kind: "say", text: b("Har bir katakning o‘z nomi bor: avval harf, keyin raqam. Bu katak e4.", "У каждой клетки есть имя: сначала буква, потом цифра. Это клетка e4."), marks: ["e4"] },
          { kind: "tap", text: b("Endi sen top: d5 katagini bos.", "Теперь ты: нажми на клетку d5."), squares: ["d5"] },
          { kind: "tap", text: b("Zo‘r! Endi c3 katagini top.", "Отлично! Теперь найди c3."), squares: ["c3"] },
          { kind: "tap", text: b("Oxirgisi qiyinroq: g7 katagi qani?", "Последняя посложнее: где клетка g7?"), squares: ["g7"] },
        ],
      },
      {
        id: "rook", piece: "wr",
        title: b("Ruh", "Ладья"),
        about: b("To‘g‘ri chiziq bo‘ylab", "По прямой линии"),
        steps: [
          { kind: "say", fen: "8/8/8/8/3R4/8/8/8 w - - 0 1", text: b("Bu ruh, minoraga o‘xshaydi. U to‘g‘ri yuradi: oldinga, orqaga, o‘ngga va chapga. Necha katak bo‘lsa ham!", "Это ладья, она похожа на башню. Ходит прямо: вперёд, назад, вправо и влево. На сколько угодно клеток!"), arrows: ["d4d8", "d4d1", "d4a4", "d4h4"] },
          { kind: "stars", fen: "8/8/8/8/8/8/8/R7 w - - 0 1", actor: "r", stars: ["a6", "f6"], text: b("Ruhni yurgizib ikkala yulduzni yig‘.", "Собери ладьёй обе звезды.") },
          { kind: "stars", fen: "8/8/8/8/2P5/8/2R5/8 w - - 0 1", actor: "r", stars: ["c7"], text: b("Ruh donalar ustidan sakray olmaydi. Piyodani aylanib o‘tib, yulduzga bor.", "Ладья не перепрыгивает фигуры. Обойди пешку и возьми звезду.") },
          { kind: "stars", fen: "8/8/8/p3p3/8/8/4p3/R7 w - - 0 1", actor: "r", stars: ["a5", "e5", "e2"], text: b("Raqib donasini olish uchun uning katagiga bor. Uchala qora piyodani ol!", "Чтобы взять фигуру соперника, встань на её клетку. Возьми все три чёрные пешки!") },
        ],
      },
      {
        id: "bishop", piece: "wb",
        title: b("Fil", "Слон"),
        about: b("Faqat qiyalab", "Только по диагонали"),
        steps: [
          { kind: "say", fen: "8/8/8/8/3B4/8/8/8 w - - 0 1", text: b("Bu fil. U faqat qiyalab yuradi, xohlagancha katakka.", "Это слон. Он ходит только по диагонали, на любое число клеток."), arrows: ["d4a7", "d4g7", "d4a1", "d4g1"] },
          { kind: "stars", fen: "8/8/8/8/8/8/8/2B5 w - - 0 1", actor: "b", stars: ["g5", "d8"], text: b("Fil bilan yulduzlarni yig‘.", "Собери звёзды слоном.") },
          { kind: "stars", fen: "5p2/8/7p/8/8/n7/8/2B5 w - - 0 1", actor: "b", stars: ["h6", "f8", "a3"], text: b("Uchala qora donani ol. Qaysi biridan boshlash kerak?", "Возьми все три чёрные фигуры. С какой начать?") },
          { kind: "quiz", fen: "8/8/8/8/3B4/8/8/8 w - - 0 1", text: b("Fil qora katakda turibdi. U biror kun oq katakka o‘ta oladimi?", "Слон стоит на чёрной клетке. Сможет ли он когда-нибудь попасть на белую?"), options: [YES, NO], right: 1, why: b("To‘g‘ri! Fil butun o‘yin davomida bitta rangdagi kataklarda yuradi.", "Верно! Слон всю игру ходит по клеткам одного цвета.") },
        ],
      },
      {
        id: "queen", piece: "wq",
        title: b("Farzin", "Ферзь"),
        about: b("Eng kuchli dona", "Самая сильная фигура"),
        steps: [
          { kind: "say", fen: "8/8/8/8/3Q4/8/8/8 w - - 0 1", text: b("Farzin eng kuchli dona! U ham ruhdek to‘g‘ri, ham fildek qiyalab yuradi.", "Ферзь — самая сильная фигура! Он ходит и прямо, как ладья, и по диагонали, как слон."), arrows: ["d4d8", "d4d1", "d4a4", "d4h4", "d4a7", "d4g7", "d4a1", "d4g1"] },
          { kind: "stars", fen: "8/8/8/8/8/8/8/3Q4 w - - 0 1", actor: "q", stars: ["d5", "h5", "h1"], text: b("Farzin bilan uchta yulduzni yig‘.", "Собери ферзём три звезды.") },
          { kind: "stars", fen: "4r3/8/8/7p/p7/8/8/3Q4 w - - 0 1", actor: "q", stars: ["a4", "e8", "h5"], text: b("Endi qora donalarni ol. Qiyalab va to‘g‘ri yurishni almashtirib ishlat.", "Теперь возьми чёрные фигуры. Чередуй прямые и диагональные ходы.") },
        ],
      },
      {
        id: "king", piece: "wk",
        title: b("Shoh", "Король"),
        about: b("Eng muhim dona", "Самая важная фигура"),
        steps: [
          { kind: "say", fen: "8/8/8/8/3K4/8/8/8 w - - 0 1", text: b("Shoh eng muhim dona. U har tomonga yuradi, lekin faqat bitta katakka.", "Король — самая важная фигура. Он ходит в любую сторону, но только на одну клетку."), arrows: ["d4d5", "d4d3", "d4c4", "d4e4", "d4c5", "d4e5", "d4c3", "d4e3"] },
          { kind: "stars", fen: "8/8/8/8/8/8/8/4K3 w - - 0 1", actor: "k", stars: ["f3", "g4"], text: b("Shohni shoshmasdan yulduzlargacha olib bor.", "Не спеша приведи короля к звёздам.") },
          { kind: "stars", fen: "8/8/8/3n4/8/8/8/4K3 w - - 0 1", actor: "k", stars: ["e4"], text: b("Shoh hujum ostidagi katakka bora olmaydi. Qora ot e3 va c3 ni qo‘riqlayapti, aylanib o‘t!", "Король не может встать под удар. Чёрный конь сторожит e3 и c3, обойди!") },
          { kind: "quiz", text: b("Shoh qo‘lga tushsa (mot bo‘lsa), nima bo‘ladi?", "Что будет, если королю поставили мат?"), options: [b("O‘yin tugaydi", "Игра заканчивается"), b("Yangi shoh qo‘yiladi", "Поставят нового короля")], right: 0, why: b("Ha! Shuning uchun shohni doim himoya qilamiz.", "Да! Поэтому короля всегда защищаем.") },
        ],
      },
      {
        id: "knight", piece: "wn",
        title: b("Ot", "Конь"),
        about: b("Sakraydigan dona", "Фигура-прыгун"),
        steps: [
          { kind: "say", fen: "8/8/8/8/3N4/8/8/8 w - - 0 1", text: b("Ot “G” harfiga o‘xshab yuradi: ikki katak to‘g‘ri va bir katak yonga.", "Конь ходит буквой «Г»: две клетки прямо и одна вбок."), arrows: ["d4c6", "d4e6", "d4f5", "d4f3", "d4e2", "d4c2", "d4b3", "d4b5"] },
          { kind: "stars", fen: "8/8/8/8/8/8/8/1N6 w - - 0 1", actor: "n", stars: ["c3", "d5"], text: b("Ot bilan ikkita yulduzni yig‘.", "Собери конём две звезды.") },
          { kind: "stars", fen: "8/8/8/8/8/8/PPPPPPPP/6N1 w - - 0 1", actor: "n", stars: ["f3", "e5"], text: b("Ot boshqa donalar ustidan sakray oladi. Bunday qila oladigan yagona dona shu!", "Конь умеет прыгать через фигуры. Больше так не может никто!") },
          { kind: "stars", fen: "4r3/8/5p2/3p4/8/2N5/8/8 w - - 0 1", actor: "n", stars: ["d5", "f6", "e8"], text: b("Ot bilan uchala qora donani ol.", "Возьми конём все три чёрные фигуры.") },
        ],
      },
      {
        id: "pawn", piece: "wp",
        title: b("Piyoda", "Пешка"),
        about: b("Kichik, lekin jasur", "Маленькая, но смелая"),
        steps: [
          { kind: "say", fen: "8/8/8/8/8/8/4P3/8 w - - 0 1", text: b("Piyoda faqat oldinga, bir katak yuradi. Birinchi yurishida esa ikki katak yursa ham bo‘ladi.", "Пешка ходит только вперёд на одну клетку. А первым ходом может пойти сразу на две."), arrows: ["e2e4"], marks: ["e3", "e4"] },
          { kind: "stars", fen: "8/8/8/8/8/8/4P3/8 w - - 0 1", actor: "p", stars: ["e4", "e5"], text: b("Piyodani yulduzlargacha olib bor.", "Доведи пешку до звёзд.") },
          { kind: "stars", fen: "8/8/5p2/4p3/3P4/8/8/8 w - - 0 1", actor: "p", stars: ["e5", "f6"], text: b("Piyoda donani qiyalab oladi! Ikkala qora piyodani ol.", "Бьёт пешка по диагонали! Возьми обе чёрные пешки.") },
          { kind: "quiz", fen: "8/8/8/4p3/4P3/8/8/8 w - - 0 1", text: b("Oq piyodaning oldini qora piyoda to‘sib turibdi. U oldinga yura oladimi?", "Перед белой пешкой стоит чёрная. Может ли белая пойти вперёд?"), options: [YES, NO], right: 1, why: b("To‘g‘ri, piyoda oldidagi donani ola olmaydi va kutib turadi.", "Верно, прямо пешка не бьёт, ей придётся ждать.") },
        ],
      },
      {
        id: "setup", piece: "bk",
        title: b("Donalarni terish", "Расстановка"),
        about: b("O‘yin qanday boshlanadi", "Как начинается игра"),
        steps: [
          { kind: "say", fen: START, text: b("O‘yin boshida donalar shunday turadi. Burchakda ruhlar, yonida otlar, keyin fillar.", "Так стоят фигуры в начале. По углам ладьи, рядом кони, затем слоны."), marks: ["a1", "h1", "b1", "g1", "c1", "f1"] },
          { kind: "tap", fen: START, text: b("Farzin o‘z rangidagi katakda turadi: oq farzin oq katakda. Oq farzinni top va bos.", "Ферзь стоит на клетке своего цвета: белый на белой. Найди белого ферзя."), squares: ["d1"] },
          { kind: "tap", fen: START, text: b("Farzinning yonida shoh turadi. Oq shohni bos.", "Рядом с ферзём стоит король. Нажми на белого короля."), squares: ["e1"] },
          { kind: "quiz", fen: START, text: b("O‘yinda kim birinchi yuradi?", "Кто ходит первым?"), options: [b("Oqlar", "Белые"), b("Qoralar", "Чёрные")], right: 0, why: b("Ha, doim oqlar boshlaydi, keyin navbatma-navbat yuriladi.", "Да, всегда начинают белые, потом ходят по очереди.") },
        ],
      },
    ],
  },
  {
    title: b("O‘yin qoidalari", "Правила игры"),
    about: b("Shoh, mot va maxsus yurishlar", "Шах, мат и особые ходы"),
    color: "from-sky-600 to-sky-800",
    lessons: [
      {
        id: "capture", piece: "bn",
        title: b("Olish va himoya", "Взятие и защита"),
        about: b("Bepul donani qo‘ldan boy berma", "Не упускай бесплатную фигуру"),
        steps: [
          { kind: "move", fen: "6k1/5ppp/1p6/3n4/8/8/5PPP/3R2K1 w - - 0 1", line: [["d1d5"]], text: b("Qora otni hech kim himoya qilmayapti. Uni ol!", "Чёрного коня никто не защищает. Возьми его!"), hint: b("Ruh d ustuni bo‘ylab oldinga yuradi.", "Ладья идёт вперёд по столбцу d.") },
          { kind: "move", fen: "6k1/5ppp/2p5/3p4/8/8/5PPP/n2R2K1 w - - 0 1", line: [["d1a1"]], text: b("Ruh ikkita donaga hujum qilyapti. Himoyasiz turganini ol!", "Ладья нападает на две фигуры. Возьми ту, что без защиты!"), hint: b("d5 dagi piyodani c6 himoya qilyapti. Ot-chi?", "Пешку d5 защищает c6. А коня?") },
          { kind: "move", fen: "4r1k1/5ppp/8/8/4N3/8/3P1PPP/6K1 w - - 0 1", line: [["d2d3", "f2f3"]], text: b("Otingga hujum qilishdi! Uni piyoda bilan himoya qil.", "На твоего коня напали! Защити его пешкой."), hint: b("Piyoda qiyalab himoya qiladi: d3 yoki f3.", "Пешка защищает по диагонали: d3 или f3.") },
        ],
      },
      {
        id: "check", piece: "wr",
        title: b("Shoh berish", "Шах"),
        about: b("Raqib shohiga hujum", "Нападение на короля"),
        steps: [
          { kind: "say", fen: "4k3/8/8/8/8/8/8/4R1K1 b - - 0 1", text: b("Dona shohga hujum qilsa, “shoh!” deyiladi. Raqib shohini darhol qutqarishi shart.", "Когда фигура нападает на короля, это шах. Соперник обязан сразу спасти короля."), arrows: ["e1e8"] },
          { kind: "move", fen: "4k3/8/8/8/8/8/8/R5K1 w - - 0 1", line: [["a1a8", "a1e1"]], text: b("Ruh bilan shoh ber.", "Объяви шах ладьёй."), hint: b("Ruh shoh bilan bitta qatorga yoki ustunga chiqsin.", "Поставь ладью на один ряд или столбец с королём.") },
          { kind: "move", fen: "4k3/8/8/3N4/8/8/8/6K1 w - - 0 1", line: [["d5c7", "d5f6"]], text: b("Endi ot bilan shoh ber.", "А теперь объяви шах конём."), hint: b("Ot sakraganidan keyin e8 ga hujum qilishi kerak.", "После прыжка конь должен нападать на e8.") },
        ],
      },
      {
        id: "escape", piece: "wk",
        title: b("Shohdan qutulish", "Защита от шаха"),
        about: b("Qoch, to‘s yoki ol", "Уйти, закрыться или взять"),
        steps: [
          { kind: "move", fen: "4r1k1/8/8/8/8/8/8/4K3 w - - 0 1", line: [["e1d1", "e1d2", "e1f1", "e1f2"]], text: b("Shohdan qutulishning uchta yo‘li bor. Birinchisi: qochish. Shohni xavfsiz katakka olib bor.", "Есть три способа спастись от шаха. Первый: уйти. Отведи короля на безопасную клетку."), hint: b("e ustunidan chiqib ket.", "Уйди со столбца e.") },
          { kind: "move", fen: "6k1/8/8/8/8/5B2/3R1PPP/r5K1 w - - 0 1", line: [["d2d1", "f3d1"]], text: b("Ikkinchisi: to‘sish. Shoh va ruh orasiga dona qo‘y.", "Второй: закрыться. Поставь фигуру между королём и ладьёй."), hint: b("d1 katagini to‘s.", "Закройся на d1.") },
          { kind: "move", fen: "6k1/8/8/8/8/2B5/5PPP/4r1K1 w - - 0 1", line: [["c3e1"]], text: b("Uchinchisi: hujumchini olib tashlash. Qora ruhni ol!", "Третий: взять нападающего. Возьми чёрную ладью!"), hint: b("Fil qiyalab e1 ga yetadi.", "Слон по диагонали достаёт до e1.") },
        ],
      },
      {
        id: "mate", piece: "wq",
        title: b("Mot", "Мат"),
        about: b("O‘yinda g‘alaba", "Победа в игре"),
        steps: [
          { kind: "say", fen: "R5k1/5ppp/8/8/8/8/5PPP/6K1 b - - 0 1", text: b("Bu mot! Shohga hujum bor, qochishga joy yo‘q, to‘sib ham, olib ham bo‘lmaydi. O‘yin tugadi.", "Это мат! Король под шахом: уйти некуда, закрыться и взять нельзя. Игра окончена."), arrows: ["a8g8"] },
          { kind: "move", fen: "6k1/5ppp/8/8/8/8/5PPP/R5K1 w - - 0 1", line: [["a1a8"]], mate: true, text: b("Endi shu motni o‘zing qo‘y!", "А теперь поставь такой мат!"), hint: b("Ruh oxirgi qatorga chiqsin.", "Ладья идёт на последний ряд.") },
          { kind: "move", fen: "6k1/Q7/5K2/8/8/8/8/8 w - - 0 1", line: [["a7g7"]], mate: true, text: b("Shohing yordam beryapti. Farzin bilan mot qo‘y.", "Твой король помогает. Поставь мат ферзём."), hint: b("Farzinni raqib shohining oldiga, o‘z shohing himoyasiga qo‘y.", "Поставь ферзя вплотную к чужому королю под защиту своего.") },
        ],
      },
      {
        id: "stalemate", piece: "bk",
        title: b("Pat", "Пат"),
        about: b("Kutilmagan durang", "Неожиданная ничья"),
        steps: [
          { kind: "say", fen: "k7/2Q5/1K6/8/8/8/8/8 b - - 0 1", text: b("Qora shohga hujum yo‘q, lekin yuradigan joyi ham yo‘q. Bu pat, o‘yin durang bo‘ladi.", "Чёрному королю шаха нет, но и ходить некуда. Это пат: ничья."), marks: ["a7", "b7", "b8"] },
          { kind: "quiz", fen: "k7/2Q5/1K6/8/8/8/8/8 b - - 0 1", text: b("Oqlarda farzin ortiqcha edi. Pat bo‘lgach kim yutdi?", "У белых был лишний ферзь. Кто выиграл при пате?"), options: [b("Oqlar", "Белые"), b("Hech kim, durang", "Никто, ничья")], right: 1, why: b("Ha, shuning uchun yutib turganda patdan ehtiyot bo‘l.", "Да, поэтому, когда выигрываешь, берегись пата.") },
          { kind: "move", fen: "k7/8/1K6/8/8/8/8/2Q5 w - - 0 1", line: [["c1c8"]], mate: true, text: b("Diqqat: Farzin c7 ga borsa pat bo‘ladi. Sen esa mot qo‘y!", "Внимание: ферзь на c7 — это пат. А ты поставь мат!"), hint: b("Farzin 8-qatorga chiqib shoh bersin.", "Дай шах ферзём по 8-му ряду.") },
        ],
      },
      {
        id: "castling", piece: "wr",
        title: b("Rokirovka", "Рокировка"),
        about: b("Shohni yashirish", "Спрячь короля"),
        steps: [
          { kind: "say", fen: "r3k2r/pppq1ppp/2npbn2/2b1p3/2B1P3/2NPBN2/PPPQ1PPP/R3K2R w KQkq - 0 1", text: b("Rokirovkada ikki dona birdan yuradi: shoh ruh tomonga ikki katak suriladi, ruh esa uning ustidan o‘tadi.", "В рокировке ходят сразу две фигуры: король шагает на две клетки к ладье, а ладья перепрыгивает через него."), arrows: ["e1g1", "h1f1"] },
          { kind: "move", fen: "r3k2r/pppq1ppp/2npbn2/2b1p3/2B1P3/2NPBN2/PPPQ1PPP/R3K2R w KQkq - 0 1", line: [["e1g1"]], text: b("Qisqa rokirovka qil: shohni g1 ga olib bor.", "Сделай короткую рокировку: король на g1."), hint: b("Shohni ushla va g1 katagini bos.", "Возьми короля и нажми g1.") },
          { kind: "move", fen: "r3k2r/pppq1ppp/2npbn2/2b1p3/2B1P3/2NPBN2/PPPQ1PPP/R3K2R w KQkq - 0 1", line: [["e1c1"]], text: b("Endi uzun rokirovka: shohni c1 ga olib bor.", "Теперь длинная: король на c1."), hint: b("Shoh chapga ikki katak yuradi.", "Король идёт на две клетки влево.") },
          { kind: "quiz", fen: "4rk2/8/8/8/8/8/5PPP/4K2R w K - 0 1", text: b("Shohga hujum bo‘lib turganda rokirovka qilsa bo‘ladimi?", "Можно ли рокироваться, когда королю шах?"), options: [YES, NO], right: 1, why: b("To‘g‘ri. Shoh yoki ruh avval yurgan bo‘lsa ham rokirovka mumkin emas.", "Верно. И ещё нельзя, если король или ладья уже ходили.") },
        ],
      },
      {
        id: "promotion", piece: "wq",
        title: b("Piyodaning aylanishi", "Превращение пешки"),
        about: b("Kichkina qahramon farzin bo‘ladi", "Маленький герой станет ферзём"),
        steps: [
          { kind: "say", fen: "8/P5k1/8/8/8/8/6K1/8 w - - 0 1", text: b("Piyoda oxirgi qatorga yetsa, farzin, ruh, fil yoki otga aylanadi!", "Если пешка дойдёт до последнего ряда, она превратится в ферзя, ладью, слона или коня!"), arrows: ["a7a8"] },
          { kind: "move", fen: "8/P5k1/8/8/8/8/6K1/8 w - - 0 1", line: [["a7a8q"]], text: b("Piyodani a8 ga olib bor va farzinni tanla.", "Доведи пешку до a8 и выбери ферзя."), hint: b("Oynachada farzinni tanla, u eng kuchli dona.", "Выбери в окошке ферзя, он самый сильный.") },
          { kind: "move", fen: "3r4/2P2k2/8/8/8/8/6K1/8 w - - 0 1", line: [["c7d8q"]], text: b("Bir yurishda ham ruhni ol, ham farzinga aylan!", "Одним ходом возьми ладью и стань ферзём!"), hint: b("Piyoda qiyalab oladi.", "Пешка бьёт по диагонали.") },
        ],
      },
      {
        id: "enpassant", piece: "bp",
        title: b("Yo‘l-yo‘lakay olish", "Взятие на проходе"),
        about: b("Eng sirli qoida", "Самое загадочное правило"),
        steps: [
          { kind: "say", fen: "4k3/8/8/3pP3/8/8/8/4K3 w - d6 0 1", text: b("Qora piyoda ikki katak sakrab, sening piyodang yoniga tushdi. Uni xuddi bir katak yurgandek olsa bo‘ladi!", "Чёрная пешка прыгнула на две клетки и встала рядом с твоей. Её можно взять так, будто она шагнула на одну!"), arrows: ["d7d5", "e5d6"] },
          { kind: "move", fen: "4k3/8/8/3pP3/8/8/8/4K3 w - d6 0 1", line: [["e5d6"]], text: b("Yo‘l-yo‘lakay ol: piyodani d6 ga yurgiz.", "Возьми на проходе: пешка на d6."), hint: b("Piyoda qiyalab, bo‘sh d6 katagiga boradi.", "Пешка идёт по диагонали на пустую d6.") },
          { kind: "quiz", fen: "4k3/8/8/3pP3/8/8/8/4K3 w - d6 0 1", text: b("Buni bir necha yurishdan keyin ham qilsa bo‘ladimi?", "Можно ли так взять через несколько ходов?"), options: [b("Ha, xohlagan payt", "Да, когда угодно"), b("Yo‘q, faqat darhol", "Нет, только сразу")], right: 1, why: b("To‘g‘ri, faqat raqib sakragan zahoti.", "Верно, только сразу после прыжка соперника.") },
        ],
      },
    ],
  },
  {
    title: b("Birinchi strategiya", "Первая стратегия"),
    about: b("O‘yinni to‘g‘ri boshlash", "Как правильно начать"),
    color: "from-violet-600 to-violet-800",
    lessons: [
      {
        id: "value", piece: "bq",
        title: b("Donalar qadri", "Ценность фигур"),
        about: b("Nimani nimaga almashtirish", "Что на что менять"),
        steps: [
          { kind: "say", fen: START, text: b("Donalarning bahosi: piyoda 1, ot 3, fil 3, ruh 5, farzin 9. Shohning bahosi yo‘q, u bebaho!", "Цена фигур: пешка 1, конь 3, слон 3, ладья 5, ферзь 9. Король бесценен!") },
          { kind: "quiz", text: b("Ruhni berib, otni olsang, foydami?", "Выгодно ли отдать ладью за коня?"), options: [YES, NO], right: 1, why: b("To‘g‘ri: 5 berib 3 olish zarar.", "Верно: отдать 5 и получить 3 невыгодно.") },
          { kind: "move", fen: "6k1/5ppp/3p4/2q5/4N3/8/5PPP/6K1 w - - 0 1", line: [["e4c5"]], text: b("Ot ikkita donani olishi mumkin. Qimmatrog‘ini ol!", "Конь может взять две фигуры. Бери ту, что дороже!"), hint: b("Farzin 9, piyoda 1.", "Ферзь 9, пешка 1.") },
        ],
      },
      {
        id: "opening", piece: "wn",
        title: b("O‘yinni boshlash", "Начало игры"),
        about: b("Uchta oltin qoida", "Три золотых правила"),
        steps: [
          { kind: "say", fen: START, text: b("Birinchi qoida: markazni egalla. Markaz bu e4, d4, e5 va d5.", "Первое правило: займи центр. Центр — это e4, d4, e5 и d5."), marks: ["d4", "e4", "d5", "e5"] },
          { kind: "move", fen: START, line: [["e2e4", "d2d4"]], text: b("Markazga piyoda bilan chiq.", "Займи центр пешкой."), hint: b("e yoki d piyodasini ikki katak yurgiz.", "Двинь пешку e или d на две клетки.") },
          { kind: "move", fen: after("e4 e5"), line: [["g1f3"]], text: b("Ikkinchi qoida: ot va fillarni tez o‘yinga kirit. Otni chiqarib, e5 ga hujum qil.", "Второе правило: быстро выводи коней и слонов. Выведи коня с нападением на e5."), hint: b("g1 dagi ot f3 ga sakraydi.", "Конь с g1 прыгает на f3.") },
          { kind: "move", fen: after("e4 e5 Nf3 Nc6"), line: [["f1c4", "f1b5"]], text: b("Endi filni chiqar.", "Теперь выведи слона."), hint: b("Fil c4 yoki b5 ga boradi.", "Слон идёт на c4 или b5.") },
          { kind: "move", fen: after("e4 e5 Nf3 Nc6 Bc4 Bc5"), line: [["e1g1"]], text: b("Uchinchi qoida: shohni yashir. Rokirovka qil!", "Третье правило: спрячь короля. Сделай рокировку!"), hint: b("Shohni g1 ga olib bor.", "Король идёт на g1."), done: b("Ajoyib! Bu Italyan partiyasi, uni ustalar ham o‘ynaydi.", "Великолепно! Это Итальянская партия, её играют и мастера.") },
        ],
      },
      {
        id: "mate1", piece: "wq",
        title: b("Bir yurishda mot", "Мат в один ход"),
        about: b("To‘rtta masala", "Четыре задачи"),
        steps: [
          { kind: "move", fen: after("e4 e5 Bc4 Nc6 Qh5 Nf6"), line: [["h5f7"]], mate: true, text: b("Bu mashhur “bolalar moti”. f7 ni kim himoya qilyapti? Faqat shoh!", "Это знаменитый «детский мат». Кто защищает f7? Только король!"), hint: b("Farzin va fil bitta katakka qarab turibdi.", "Ферзь и слон смотрят на одну клетку.") },
          { kind: "move", fen: "7k/8/6K1/8/8/8/8/R7 w - - 0 1", line: [["a1a8"]], mate: true, text: b("Shoh bilan ruh birga ishlaydi. Mot qo‘y!", "Король и ладья работают вместе. Поставь мат!"), hint: b("Oxirgi qatordan shoh ber.", "Дай шах по последнему ряду.") },
          { kind: "move", fen: "r4rk1/ppp2ppp/8/7Q/8/3B4/PPP2PPP/6K1 w - - 0 1", line: [["h5h7"]], mate: true, text: b("Farzin va fil juft bo‘lib hujum qiladi. Mot qani?", "Ферзь и слон атакуют вместе. Где мат?"), hint: b("h7 ni fil himoya qilib turibdi.", "Клетку h7 прикрывает слон.") },
          { kind: "move", fen: "6rk/6pp/8/4N3/8/8/8/6K1 w - - 0 1", line: [["e5f7"]], mate: true, text: b("Shohni o‘z donalari qamab qo‘ygan. Uni faqat ot yetib bora oladi!", "Короля заперли свои же фигуры. Достанет только конь!"), hint: b("Ot f7 dan h8 ga hujum qiladi.", "С f7 конь нападает на h8.") },
        ],
      },
      {
        id: "backrank", piece: "wp",
        title: b("Shohga darcha", "Форточка для короля"),
        about: b("Oxirgi qator xavfi", "Опасность последнего ряда"),
        steps: [
          { kind: "say", fen: "3r2k1/5ppp/8/8/8/8/R4PPP/6K1 w - - 0 1", text: b("Ehtiyot bo‘l! Ruhing ketsa, qora ruh d1 ga tushib mot qo‘yadi: shohingni o‘z piyodalaring qamab turibdi.", "Осторожно! Если ладья уйдёт, чёрная встанет на d1 с матом: твоего короля запирают свои пешки."), arrows: ["d8d1"] },
          { kind: "move", fen: "3r2k1/5ppp/8/8/8/8/R4PPP/6K1 w - - 0 1", line: [["h2h3", "h2h4", "g2g3", "g2g4"]], text: b("Piyodani surib, shohga darcha och.", "Сдвинь пешку и открой форточку королю."), hint: b("h yoki g piyodasini sur.", "Двинь пешку h или g.") },
          { kind: "move", fen: "6k1/5ppp/1p6/8/8/7P/3R1PP1/6K1 w - - 0 1", line: [["d2d8"]], mate: true, text: b("Raqib esa darcha ochmagan! Oxirgi qatorga bostirib kir.", "А соперник форточку не открыл! Вторгайся на последний ряд."), hint: b("Ruh d8 ga boradi.", "Ладья идёт на d8.") },
        ],
      },
    ],
  },
  {
    title: b("Taktika", "Тактика"),
    about: b("Chiroyli zarbalar", "Красивые удары"),
    color: "from-orange-600 to-orange-800",
    lessons: [
      {
        id: "fork", piece: "wn",
        title: b("Vilka", "Вилка"),
        about: b("Bir zarbada ikki nishon", "Один удар, две цели"),
        steps: [
          { kind: "say", fen: "r3k3/2N5/8/8/8/8/8/4K3 b - - 0 1", text: b("Vilka: bitta dona birdaniga ikkitasiga hujum qiladi. Shoh qochadi, ruh esa seniki!", "Вилка: одна фигура нападает сразу на две. Король уйдёт, а ладья твоя!"), arrows: ["c7e8", "c7a8"] },
          { kind: "move", fen: "r3k3/8/8/3N4/8/8/8/4K3 w - - 0 1", line: [["d5c7"], ["e8d7"], ["c7a8"]], text: b("Ot bilan vilka qo‘y, keyin ruhni ol.", "Поставь вилку конём, потом возьми ладью."), hint: b("Qaysi katakdan ot shoh va ruhga birdan hujum qiladi?", "С какой клетки конь бьёт и короля, и ладью?") },
          { kind: "move", fen: "4k3/8/8/2r1r3/8/4P3/3P1K2/8 w - - 0 1", line: [["d2d4"]], text: b("Piyoda ham vilka qila oladi! Ikkala ruhga hujum qil.", "И пешка умеет ставить вилку! Напади на обе ладьи."), hint: b("Piyodani ikki katak yurgiz.", "Двинь пешку на две клетки.") },
        ],
      },
      {
        id: "pin", piece: "wb",
        title: b("Bog‘lash", "Связка"),
        about: b("Qimirlay olmaydigan dona", "Фигура, которой нельзя ходить"),
        steps: [
          { kind: "say", fen: "4k3/4n3/8/8/8/8/6K1/4R3 b - - 0 1", text: b("Ot bog‘landi: u ketsa, shoh ruh hujumi ostida qoladi. Shuning uchun ot yura olmaydi.", "Конь связан: если он уйдёт, король попадёт под удар ладьи. Поэтому ходить конём нельзя."), arrows: ["e1e8"] },
          { kind: "move", fen: "4k3/4n3/8/8/8/8/6K1/R7 w - - 0 1", line: [["a1e1"]], text: b("Otni shohga bog‘lab qo‘y.", "Свяжи коня с королём."), hint: b("Ruhni e ustuniga qo‘y.", "Поставь ладью на столбец e.") },
          { kind: "move", fen: "4k3/4n3/8/3P4/8/8/6K1/4R3 w - - 0 1", line: [["d5d6"], ["e8d7"], ["d6e7", "e1e7"]], text: b("Bog‘langan donaga yana hujum qil va uni yutib ol!", "Напади на связанную фигуру ещё раз и выиграй её!"), hint: b("Piyoda bilan hujum qil.", "Напади пешкой.") },
        ],
      },
      {
        id: "skewer", piece: "wr",
        title: b("Teskari bog‘lash", "Сквозной удар"),
        about: b("Kattasi qochadi, orqadagisi seniki", "Важная уйдёт, задняя твоя"),
        steps: [
          { kind: "say", fen: "8/8/8/R2k3q/8/8/8/6K1 b - - 0 1", text: b("Teskari bog‘lash: hujum ostidagi shoh qochishga majbur, orqasidagi farzin esa ochilib qoladi.", "Сквозной удар: король вынужден уйти и открывает ферзя за собой."), arrows: ["a5h5"] },
          { kind: "move", fen: "8/8/8/3k3q/8/8/8/R5K1 w - - 0 1", line: [["a1a5"], ["d5e6"], ["a5h5"]], text: b("Shoh ber va farzinni yutib ol.", "Дай шах и выиграй ферзя."), hint: b("Shoh va farzin 5-qatorda turibdi.", "Король и ферзь стоят на 5-м ряду.") },
        ],
      },
      {
        id: "discovered", piece: "wn",
        title: b("Ochiq hujum", "Открытое нападение"),
        about: b("Yashirin zarba", "Скрытый удар"),
        steps: [
          { kind: "say", fen: "4k3/8/8/1q6/4N3/8/8/4R1K1 w - - 0 1", text: b("Ot ruhning yo‘lini to‘sib turibdi. Ot ketsa, ruh shoh beradi, ot esa bemalol boshqa nishonga sakraydi.", "Конь закрывает ладью. Если он прыгнет, ладья даст шах, а конь спокойно нападёт на другую цель."), arrows: ["e1e8"] },
          { kind: "move", fen: "4k3/8/8/1q6/4N3/8/8/4R1K1 w - - 0 1", line: [["e4c3", "e4d6"], ["e8d8"], ["c3b5", "d6b5"]], text: b("Otni shunday yurgizki, u farzinga hujum qilsin. Keyin uni ol!", "Прыгни конём так, чтобы напасть на ферзя. Потом возьми его!"), hint: b("Farzin b5 da. Ot c3 yoki d6 dan unga yetadi.", "Ферзь на b5. Конь достаёт его с c3 или d6.") },
        ],
      },
    ],
  },
  {
    title: b("O‘yinni yakunlash", "Завершение партии"),
    about: b("G‘alabani qo‘ldan chiqarmaslik", "Не упусти победу"),
    color: "from-rose-600 to-rose-800",
    lessons: [
      {
        id: "tworooks", piece: "wr",
        title: b("Ikki ruh bilan mot", "Мат двумя ладьями"),
        about: b("“Zina” usuli", "Способ «лесенка»"),
        steps: [
          { kind: "say", fen: "8/8/4k3/R7/8/8/8/1R4K1 w - - 0 1", text: b("Ikki ruh zinadek ishlaydi: biri qatorni qo‘riqlaydi, ikkinchisi shoh beradi. Shoh chetga siqiladi.", "Две ладьи работают как лесенка: одна держит ряд, другая даёт шах. Король отступает к краю."), marks: ["a5", "b5", "c5", "d5", "e5", "f5", "g5", "h5"] },
          { kind: "move", fen: "8/8/4k3/R7/8/8/8/1R4K1 w - - 0 1", line: [["b1b6"], ["e6d7"], ["a5a7"], ["d7e8"], ["b6b8"]], text: b("Shohni zinama-zina chetga haydab, mot qo‘y. Uch yurish!", "Гони короля ступенька за ступенькой и поставь мат. Три хода!"), hint: b("Navbati bilan: orqadagi ruh oldinga o‘tib shoh beradi.", "По очереди: задняя ладья шагает вперёд с шахом."), done: b("Mot! Endi ikki ruh bilan har doim yuta olasan.", "Мат! Теперь двумя ладьями ты выиграешь всегда.") },
        ],
      },
      {
        id: "queenmate", piece: "wq",
        title: b("Farzin va shoh bilan mot", "Мат ферзём и королём"),
        about: b("Chetga siq va yakunla", "Оттесни и заверши"),
        steps: [
          { kind: "say", fen: "4k3/8/4K3/8/8/8/8/Q7 w - - 0 1", text: b("Raqib shohi taxta chetida, sening shohing ro‘parasida. Mana endi farzin yakunlaydi.", "Король соперника на краю, твой стоит напротив. Теперь дело за ферзём."), marks: ["d7", "e7", "f7"] },
          { kind: "move", fen: "4k3/8/4K3/8/8/8/8/Q7 w - - 0 1", line: [["a1a8", "a1h8"]], mate: true, text: b("Farzin bilan mot qo‘y.", "Поставь мат ферзём."), hint: b("8-qatordan shoh ber.", "Дай шах по 8-му ряду.") },
          { kind: "move", fen: "7k/5K2/8/8/8/8/8/6Q1 w - - 0 1", line: [["g1g7", "g1g8", "g1h1", "g1h2"]], mate: true, text: b("Yana bitta: bu yerda ham mot bir yurishda.", "Ещё один: здесь тоже мат в один ход."), hint: b("h ustuniga yoki shohning yoniga qara.", "Посмотри на столбец h или рядом с королём.") },
        ],
      },
      {
        id: "final", piece: "wk",
        title: b("Bitiruv imtihoni", "Выпускной экзамен"),
        about: b("Hammasini sinab ko‘ramiz", "Проверим всё вместе"),
        steps: [
          { kind: "quiz", text: b("Qaysi dona boshqalar ustidan sakraydi?", "Какая фигура прыгает через другие?"), options: [b("Fil", "Слон"), b("Ot", "Конь"), b("Ruh", "Ладья")], right: 1 },
          { kind: "move", fen: "2q1k3/8/8/3N4/8/8/8/6K1 w - - 0 1", line: [["d5b6"]], text: b("Otni shunday qo‘yki, u qora farzinga hujum qilsin va o‘zi xavfsiz tursin.", "Поставь коня так, чтобы он напал на ферзя и сам был в безопасности."), hint: b("e7 da shoh otni oladi. Boshqa katak-chi?", "На e7 коня съест король. А другая клетка?") },
          { kind: "move", fen: "6k1/5ppp/8/8/8/8/1Q3PPP/6K1 w - - 0 1", line: [["b2b8"]], mate: true, text: b("Bir yurishda mot qo‘y!", "Поставь мат в один ход!"), hint: b("Oxirgi qatorni esla.", "Вспомни про последний ряд."), done: b("Tabriklayman! Endi sen haqiqiy shaxmatchisan. Robot bilan o‘ynab ko‘r!", "Поздравляю! Теперь ты настоящий шахматист. Сыграй с роботом!") },
        ],
      },
    ],
  },
];

export const LESSONS = UNITS.flatMap((u) => u.lessons);
