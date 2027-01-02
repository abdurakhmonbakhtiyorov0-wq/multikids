-- Shaxmat: reyting (Elo), onlayn va robot bilan o‘yinlar. Faqat yangi jadvallar qo‘shiladi; mavjud ma’lumotlar o‘zgarmaydi.
BEGIN;

ALTER TABLE point_ledger DROP CONSTRAINT IF EXISTS point_ledger_reason_check;
ALTER TABLE point_ledger ADD CONSTRAINT point_ledger_reason_check
  CHECK (reason IN ('quiz', 'purchase', 'achievement', 'daily_goal', 'adjustment', 'duel', 'book', 'chess'));

-- Shaxmat reytingi o‘quvchining o‘ziga tegishli (sinf almashsa ham saqlanadi), shuning uchun person_id bo‘yicha.
CREATE TABLE chess_players (
  person_id   UUID PRIMARY KEY,
  parent_id   UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  level       SMALLINT NOT NULL CHECK (level IN (400, 800, 1200, 1600, 2000)),
  rating      INTEGER NOT NULL CHECK (rating BETWEEN 100 AND 3200),
  best_rating INTEGER NOT NULL,
  wins        INTEGER NOT NULL DEFAULT 0,
  losses      INTEGER NOT NULL DEFAULT 0,
  draws       INTEGER NOT NULL DEFAULT 0,
  streak      INTEGER NOT NULL DEFAULT 0,
  best_streak INTEGER NOT NULL DEFAULT 0,
  created_at  TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE TABLE chess_games (
  id           UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  status       TEXT NOT NULL DEFAULT 'waiting' CHECK (status IN ('waiting', 'active', 'finished', 'cancelled')),
  code         TEXT,                                   -- do‘st bilan o‘ynash kodi (ochiq navbatda NULL)
  time_sec     SMALLINT NOT NULL CHECK (time_sec IN (60, 180, 300, 600)),
  bot_elo      SMALLINT,                               -- robot bilan o‘yinda uning kuchi, aks holda NULL
  moves        TEXT[] NOT NULL DEFAULT '{}',           -- UCI: 'e2e4', 'e7e8q'
  white_ms     INTEGER NOT NULL,
  black_ms     INTEGER NOT NULL,
  last_move_at TIMESTAMPTZ,
  turn_seen_at TIMESTAMPTZ,                            -- navbatdagi o‘yinchi raqib yurishini ko‘rgan vaqt: soat shundan yuradi
  draw_offer   TEXT CHECK (draw_offer IN ('w', 'b')),
  assisted     BOOLEAN NOT NULL DEFAULT false,         -- maslahat yoki yurishni qaytarish ishlatilgan: reyting va ball berilmaydi
  winner       TEXT CHECK (winner IN ('w', 'b', 'draw')),
  reason       TEXT,
  redirect_to  UUID,
  created_at   TIMESTAMPTZ NOT NULL DEFAULT now(),
  started_at   TIMESTAMPTZ,
  finished_at  TIMESTAMPTZ
);
CREATE INDEX chess_games_queue_idx ON chess_games (time_sec, created_at) WHERE status = 'waiting' AND code IS NULL;
CREATE UNIQUE INDEX chess_games_code_uq ON chess_games (code) WHERE status = 'waiting' AND code IS NOT NULL;

CREATE TABLE chess_seats (
  game_id      UUID NOT NULL REFERENCES chess_games(id) ON DELETE CASCADE,
  seat         SMALLINT NOT NULL CHECK (seat IN (0, 1)),
  child_id     UUID REFERENCES children(id) ON DELETE CASCADE, -- robotda NULL
  person_id    UUID,
  parent_id    UUID,
  color        TEXT CHECK (color IN ('w', 'b')),
  name         TEXT NOT NULL,
  mascot       TEXT,
  rating       INTEGER NOT NULL,
  rating_delta INTEGER,
  points       INTEGER,
  seen_at      TIMESTAMPTZ NOT NULL DEFAULT now(),
  PRIMARY KEY (game_id, seat)
);
CREATE INDEX chess_seats_person_idx ON chess_seats (person_id, game_id);

ALTER TABLE chess_players ENABLE ROW LEVEL SECURITY;
ALTER TABLE chess_games ENABLE ROW LEVEL SECURITY;
ALTER TABLE chess_seats ENABLE ROW LEVEL SECURITY;

INSERT INTO schema_migrations (version) VALUES ('017_chess');

COMMIT;
