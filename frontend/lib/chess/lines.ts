import { toCyrillic } from "@/lib/translit";

// Qahramonning shaxmatdagi gaplari (gap pufagi). Tayyor ovoz yozuvlari faqat o‘yin oxirida (lib/voice.ts) ijro etiladi.
type Two = [uz: string[], ru: string[]];
const LINES = {
  start: [
    ["Omad! Avval markazni egalla, keyin shohingni yashir.", "Boshladik! Shoshilma, avval raqib nima qilmoqchi ekanini o‘yla."],
    ["Удачи! Сначала займи центр, потом спрячь короля.", "Поехали! Не спеши: подумай, чего хочет соперник."],
  ],
  check: [["Shoh! Zo‘r hujum!", "Shoh berding! Raqib endi himoyalanadi."], ["Шах! Отличная атака!", "Ты объявил шах! Теперь сопернику защищаться."]],
  checked: [["Ehtiyot bo‘l, shohingga hujum!", "Senga shoh! Qoch, to‘s yoki urib ol."], ["Осторожно, твоему королю шах!", "Тебе шах! Уйди, закройся или побей."]],
  queen: [["Voy-bo‘y! Farzinni oldingmi? Zo‘rsan!"], ["Ого! Ты забрал ферзя? Супер!"]],
  lostQueen: [["Farzin ketdi... Hechqisi yo‘q, kurash davom etadi!"], ["Ферзь потерян... Ничего, борьба продолжается!"]],
  capture: [["Yaxshi, donani olding!", "Hisob sening foydangga!"], ["Отлично, фигура твоя!", "Счёт в твою пользу!"]],
  castle: [["Rokirovka! Shohing endi xavfsiz."], ["Рокировка! Король в безопасности."]],
  promote: [["Piyoda katta donaga aylandi! Ajoyib!"], ["Пешка превратилась! Великолепно!"]],
  lowTime: [["Vaqt kam qoldi, tezroq yur!"], ["Времени мало, ходи быстрее!"]],
  hint: [["Mana bu yurishni ko‘rib chiq!"], ["Присмотрись к этому ходу!"]],
  undo: [["Qaytardik. Yaxshilab o‘ylab ko‘r!"], ["Вернули ход. Подумай хорошенько!"]],
  botNoDraw: [["Robot durangga rozi emas. O‘ynaymiz!"], ["Робот не согласен на ничью. Играем!"]],
  drawSent: [["Durang taklif qilindi. Javobini kutamiz."], ["Ничья предложена. Ждём ответ."]],
  aborted: [["O‘yin bekor qilindi. Yana boshlaymizmi?"], ["Партия отменена. Начнём новую?"]],
  draw: [["Durang! Teng kuchli jang bo‘ldi.", "Durang! Ikkalangiz ham zo‘r o‘ynadingiz."], ["Ничья! Это был равный бой.", "Ничья! Вы оба отлично сыграли."]],
  winMate: [["Mot! Shohni qo‘lga tushirding!"], ["Мат! Ты поймал короля!"]],
  lossMate: [["Bu safar mot bo‘ldik. Tahlil qilib, qayerda adashganimizni topamiz!"], ["На этот раз мат. Давай разберём партию и найдём ошибку!"]],
  reviewing: [["O‘yinni ko‘rib chiqyapman..."], ["Разбираю партию..."]],
  reviewGood: [["Juda aniq o‘ynading! Yurishlarni birma-bir ko‘ramiz."], ["Ты играл очень точно! Посмотрим ходы по одному."]],
  reviewOk: [["Yaxshi o‘yin! Xatolarni birga ko‘rib chiqamiz."], ["Хорошая партия! Разберём ошибки вместе."]],
  reviewFail: [["Tahlil ishlamadi. Internetni tekshirib, qayta urinib ko‘r."], ["Анализ не загрузился. Проверь интернет и попробуй ещё раз."]],
} satisfies Record<string, Two>;
export type LineKind = keyof typeof LINES;

export function chessLine(kind: LineKind, locale: string): string {
  const list = LINES[kind][locale === "ru" ? 1 : 0];
  const text = list[Math.floor(Math.random() * list.length)];
  return locale === "uz-cyrl" ? toCyrillic(text) : text;
}
