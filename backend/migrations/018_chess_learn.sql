-- Shaxmat: kunlik masala va darslar. Faqat yangi jadvallar qo‘shiladi; mavjud ma’lumotlar o‘zgarmaydi.
BEGIN;

ALTER TABLE point_ledger DROP CONSTRAINT IF EXISTS point_ledger_reason_check;
ALTER TABLE point_ledger ADD CONSTRAINT point_ledger_reason_check
  CHECK (reason IN ('quiz', 'purchase', 'achievement', 'daily_goal', 'adjustment', 'duel', 'book', 'chess', 'chess_puzzle', 'chess_lesson'));

-- Kunning masalasi birinchi ochilganda yozib qo‘yiladi: kun davomida reyting o‘zgarsa ham masala almashmaydi.
CREATE TABLE chess_puzzles (
  person_id  UUID NOT NULL,
  parent_id  UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  day        DATE NOT NULL,
  level      SMALLINT NOT NULL CHECK (level IN (400, 800, 1200, 1600, 2000)),
  puzzle     TEXT NOT NULL,
  progress   SMALLINT NOT NULL DEFAULT 0,          -- o‘quvchi topgan yurishlar soni
  mistakes   INTEGER NOT NULL DEFAULT 0,
  hints      INTEGER NOT NULL DEFAULT 0,
  final_move TEXT,                                 -- yechimdagidan boshqa mot bilan tugatgan bo‘lsa
  status     TEXT NOT NULL DEFAULT 'open' CHECK (status IN ('open', 'solved', 'revealed')),
  points     INTEGER NOT NULL DEFAULT 0,
  done_at    TIMESTAMPTZ,
  PRIMARY KEY (person_id, day)
);
CREATE INDEX chess_puzzles_day_idx ON chess_puzzles (day, puzzle) WHERE status = 'solved';

CREATE TABLE chess_lessons (
  person_id UUID NOT NULL,
  parent_id UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  lesson    TEXT NOT NULL,
  stars     SMALLINT NOT NULL CHECK (stars BETWEEN 1 AND 3),
  done_at   TIMESTAMPTZ NOT NULL DEFAULT now(),
  PRIMARY KEY (person_id, lesson)
);

-- Jonli o‘yinlar ro‘yxati uchun
CREATE INDEX chess_games_active_idx ON chess_games (started_at) WHERE status = 'active';

ALTER TABLE chess_puzzles ENABLE ROW LEVEL SECURITY;
ALTER TABLE chess_lessons ENABLE ROW LEVEL SECURITY;

INSERT INTO schema_migrations (version) VALUES ('018_chess_learn');

COMMIT;
