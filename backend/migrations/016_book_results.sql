-- Darslik mashqlari natijasi: har bir mashq va javob saqlanadi — ball, yulduzlar va ota-ona hisoboti shundan olinadi.
-- Faqat yangi jadvallar va ustun qo‘shiladi; mavjud ma’lumotlar o‘zgarmaydi.
-- Darslik savollari koddagi fayllarda turadi, shuning uchun question_id va topic_id ga FK yo‘q.
BEGIN;

ALTER TABLE point_ledger DROP CONSTRAINT IF EXISTS point_ledger_reason_check;
ALTER TABLE point_ledger ADD CONSTRAINT point_ledger_reason_check
  CHECK (reason IN ('quiz', 'purchase', 'achievement', 'daily_goal', 'adjustment', 'duel', 'book'));

CREATE TABLE book_sessions (
  id           UUID PRIMARY KEY,                       -- mijozdagi quizId
  child_id     UUID NOT NULL REFERENCES children(id) ON DELETE CASCADE,
  book_id      TEXT NOT NULL,
  topic_id     TEXT NOT NULL,
  subject      TEXT NOT NULL,
  grade        SMALLINT NOT NULL,
  focused      BOOLEAN NOT NULL DEFAULT false,         -- qidirilgan so‘z bo‘yicha qisman mashq: darsni "tugatilgan" qilmaydi
  question_ids TEXT[] NOT NULL,
  total        SMALLINT NOT NULL,
  correct      SMALLINT,
  accuracy     SMALLINT,
  stars        SMALLINT CHECK (stars BETWEEN 0 AND 3),
  points       INTEGER,
  duration_sec INTEGER,
  started_at   TIMESTAMPTZ NOT NULL DEFAULT now(),
  finished_at  TIMESTAMPTZ                             -- NULL — hali tugamagan
);
CREATE INDEX book_sessions_child_idx ON book_sessions (child_id, finished_at DESC);

CREATE TABLE book_answers (
  session_id   UUID NOT NULL REFERENCES book_sessions(id) ON DELETE CASCADE,
  question_id  TEXT NOT NULL,
  child_id     UUID NOT NULL REFERENCES children(id) ON DELETE CASCADE,
  chosen_index SMALLINT NOT NULL,
  is_correct   BOOLEAN NOT NULL,
  answered_at  TIMESTAMPTZ NOT NULL DEFAULT now(),
  PRIMARY KEY (session_id, question_id)
);
CREATE INDEX book_answers_child_idx ON book_answers (child_id, question_id) WHERE is_correct;

ALTER TABLE daily_activity ADD COLUMN lessons SMALLINT NOT NULL DEFAULT 0; -- shu kuni tugatilgan darslik mashqlari

ALTER TABLE book_sessions ENABLE ROW LEVEL SECURITY;
ALTER TABLE book_answers ENABLE ROW LEVEL SECURITY;

INSERT INTO schema_migrations (version) VALUES ('016_book_results');

COMMIT;
