-- Tout DATETIME yo an UTC.
CREATE TABLE IF NOT EXISTS users (
  id              BIGINT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
  name            VARCHAR(80)  NOT NULL,
  phone           VARCHAR(20)  NULL UNIQUE,
  password_hash   VARCHAR(255) NOT NULL,
  role            ENUM('player','editor','admin') NOT NULL DEFAULT 'player',
  prize_ineligible BOOLEAN NOT NULL DEFAULT FALSE,
  phone_verified_at DATETIME(3) NULL,
  rules_accepted_at DATETIME(3) NOT NULL,
  publish_consent BOOLEAN NOT NULL DEFAULT FALSE,
  blocked         BOOLEAN NOT NULL DEFAULT FALSE,
  flagged_reason  VARCHAR(255) NULL,
  deleted_at      DATETIME(3) NULL,
  created_at      DATETIME(3) NOT NULL
) ENGINE=InnoDB;

-- Kòd verifikasyon yo ale pa imèl. `phone_verified_at` = lè kont lan verifye.
ALTER TABLE users ADD COLUMN IF NOT EXISTS email VARCHAR(190) NULL AFTER phone;
ALTER TABLE users ADD UNIQUE KEY IF NOT EXISTS uniq_email (email);

CREATE TABLE IF NOT EXISTS sessions (
  token_hash CHAR(64) PRIMARY KEY,
  user_id    BIGINT UNSIGNED NOT NULL,
  expires_at DATETIME(3) NOT NULL,
  FOREIGN KEY (user_id) REFERENCES users(id)
) ENGINE=InnoDB;

CREATE TABLE IF NOT EXISTS otp_codes (
  user_id    BIGINT UNSIGNED NOT NULL,
  purpose    ENUM('verify','reset','login','payout') NOT NULL,
  code_hash  CHAR(64) NOT NULL,
  expires_at DATETIME(3) NOT NULL,
  sent_at    DATETIME(3) NOT NULL,
  tries      INT NOT NULL DEFAULT 0,
  PRIMARY KEY (user_id, purpose),
  FOREIGN KEY (user_id) REFERENCES users(id)
) ENGINE=InnoDB;

ALTER TABLE otp_codes MODIFY purpose ENUM('verify','reset','login','payout') NOT NULL;
-- Ansyen verifikasyon TOTP a retire: estaf yo resevwa kòd la pa imèl
ALTER TABLE users DROP COLUMN IF EXISTS totp_secret, DROP COLUMN IF EXISTS totp_enabled,
  DROP COLUMN IF EXISTS totp_last_step;

CREATE TABLE IF NOT EXISTS questions (
  id            BIGINT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
  body          VARCHAR(500) NOT NULL,
  option_a      VARCHAR(200) NOT NULL,
  option_b      VARCHAR(200) NOT NULL,
  option_c      VARCHAR(200) NOT NULL,
  option_d      VARCHAR(200) NOT NULL,
  correct_index TINYINT NOT NULL CHECK (correct_index BETWEEN 0 AND 3),
  difficulty    ENUM('easy','medium','hard') NOT NULL,
  category      VARCHAR(60) NULL,
  active        BOOLEAN NOT NULL DEFAULT TRUE,
  created_at    DATETIME(3) NOT NULL,
  updated_at    DATETIME(3) NOT NULL,
  KEY (active, difficulty)
) ENGINE=InnoDB;

CREATE TABLE IF NOT EXISTS payments (
  id              BIGINT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
  user_id         BIGINT UNSIGNED NOT NULL,
  provider        VARCHAR(20) NOT NULL,
  order_id        VARCHAR(64) NOT NULL UNIQUE,
  provider_txn_id VARCHAR(80) NULL,
  payer           VARCHAR(30) NULL,
  amount_htg      INT UNSIGNED NOT NULL,
  status          ENUM('pending','confirmed','failed','refunded') NOT NULL DEFAULT 'pending',
  created_at      DATETIME(3) NOT NULL,
  confirmed_at    DATETIME(3) NULL,
  UNIQUE KEY (provider, provider_txn_id),
  KEY (user_id, status),
  FOREIGN KEY (user_id) REFERENCES users(id)
) ENGINE=InnoDB;

CREATE TABLE IF NOT EXISTS attempts (
  id          BIGINT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
  user_id     BIGINT UNSIGNED NOT NULL,
  payment_id  BIGINT UNSIGNED NOT NULL UNIQUE,
  status      ENUM('in_progress','finished','void') NOT NULL DEFAULT 'in_progress',
  score       INT UNSIGNED NOT NULL DEFAULT 0,
  started_at  DATETIME(3) NOT NULL,
  expires_at  DATETIME(3) NOT NULL,
  finished_at DATETIME(3) NULL,
  duration_ms INT UNSIGNED NULL,
  month_key   CHAR(7) NULL,
  KEY (month_key, status),
  KEY (user_id, status),
  FOREIGN KEY (user_id) REFERENCES users(id),
  FOREIGN KEY (payment_id) REFERENCES payments(id)
) ENGINE=InnoDB;

CREATE TABLE IF NOT EXISTS attempt_questions (
  attempt_id   BIGINT UNSIGNED NOT NULL,
  position     TINYINT UNSIGNED NOT NULL,
  question_id  BIGINT UNSIGNED NOT NULL,
  option_order CHAR(4) NOT NULL,
  -- kopi nan moman tès la, pou yon koreksyon pita pa chanje ansyen nòt
  body         VARCHAR(500) NOT NULL,
  options      JSON NOT NULL,
  correct_index TINYINT NOT NULL,
  points       TINYINT UNSIGNED NOT NULL,
  served_at    DATETIME(3) NULL,
  answered_at  DATETIME(3) NULL,
  chosen_index TINYINT NULL,
  awarded      TINYINT UNSIGNED NOT NULL DEFAULT 0,
  PRIMARY KEY (attempt_id, position),
  FOREIGN KEY (attempt_id) REFERENCES attempts(id),
  FOREIGN KEY (question_id) REFERENCES questions(id)
) ENGINE=InnoDB;

CREATE TABLE IF NOT EXISTS month_closures (
  month_key CHAR(7) PRIMARY KEY,
  closed_at DATETIME(3) NOT NULL
) ENGINE=InnoDB;

CREATE TABLE IF NOT EXISTS rankings (
  month_key   CHAR(7) NOT NULL,
  rank_no     INT UNSIGNED NOT NULL,
  user_id     BIGINT UNSIGNED NOT NULL,
  attempt_id  BIGINT UNSIGNED NOT NULL,
  score       INT UNSIGNED NOT NULL,
  duration_ms INT UNSIGNED NOT NULL,
  PRIMARY KEY (month_key, rank_no),
  FOREIGN KEY (user_id) REFERENCES users(id)
) ENGINE=InnoDB;

CREATE TABLE IF NOT EXISTS winners (
  id          BIGINT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
  month_key   CHAR(7) NOT NULL,
  user_id     BIGINT UNSIGNED NOT NULL,
  rank_no     INT UNSIGNED NOT NULL,
  prize_htg   INT UNSIGNED NOT NULL,
  status      ENUM('pending','paid','disqualified') NOT NULL DEFAULT 'pending',
  payment_proof VARCHAR(255) NULL,
  reason      VARCHAR(255) NULL,
  updated_at  DATETIME(3) NOT NULL,
  UNIQUE KEY (month_key, user_id),
  FOREIGN KEY (user_id) REFERENCES users(id)
) ENGINE=InnoDB;

-- Peman gayan an pa API retrait
ALTER TABLE winners ADD COLUMN IF NOT EXISTS payout_reference VARCHAR(64) NULL;
ALTER TABLE winners ADD COLUMN IF NOT EXISTS payout_status ENUM('pending','success','failed') NULL;

CREATE TABLE IF NOT EXISTS audit_log (
  id         BIGINT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
  actor_id   BIGINT UNSIGNED NULL,
  action     VARCHAR(60) NOT NULL,
  entity     VARCHAR(40) NOT NULL,
  entity_id  VARCHAR(40) NOT NULL,
  details    JSON NULL,
  created_at DATETIME(3) NOT NULL
) ENGINE=InnoDB;

-- Tès an kreyòl oswa an franse
ALTER TABLE questions ADD COLUMN IF NOT EXISTS body_fr VARCHAR(500) NULL;
ALTER TABLE questions ADD COLUMN IF NOT EXISTS option_a_fr VARCHAR(200) NULL;
ALTER TABLE questions ADD COLUMN IF NOT EXISTS option_b_fr VARCHAR(200) NULL;
ALTER TABLE questions ADD COLUMN IF NOT EXISTS option_c_fr VARCHAR(200) NULL;
ALTER TABLE questions ADD COLUMN IF NOT EXISTS option_d_fr VARCHAR(200) NULL;
ALTER TABLE attempts ADD COLUMN IF NOT EXISTS lang CHAR(2) NOT NULL DEFAULT 'ht';

-- Lè travay otomatik la te verifye peman an pou dènye fwa (pou tout peman pase chak yon)
ALTER TABLE payments ADD COLUMN IF NOT EXISTS checked_at DATETIME(3) NULL;

-- Repase yon tès pou mwatye pri a: konekte peman an ak tès plen pri ki bay dwa a
ALTER TABLE payments ADD COLUMN IF NOT EXISTS retry_of_attempt_id BIGINT UNSIGNED NULL;
ALTER TABLE payments ADD KEY IF NOT EXISTS retry_of_attempt_id (retry_of_attempt_id);

-- Matyè tès yo: admin ka ajoute/chanje non/dezaktive/efase yo (F10)
CREATE TABLE IF NOT EXISTS subjects (
  name       VARCHAR(60) PRIMARY KEY,
  active     BOOLEAN NOT NULL DEFAULT TRUE,
  created_at DATETIME(3) NOT NULL,
  updated_at DATETIME(3) NOT NULL
) ENGINE=InnoDB;

-- Simen 8 matyè orijinal yo si tab la vid (premye fwa sèlman)
INSERT IGNORE INTO subjects (name, active, created_at, updated_at) VALUES
  ('Biyoloji', TRUE, UTC_TIMESTAMP(3), UTC_TIMESTAMP(3)),
  ('Enfòmatik', TRUE, UTC_TIMESTAMP(3), UTC_TIMESTAMP(3)),
  ('Matematik', TRUE, UTC_TIMESTAMP(3), UTC_TIMESTAMP(3)),
  ('Jeyoloji', TRUE, UTC_TIMESTAMP(3), UTC_TIMESTAMP(3)),
  ('Istwa Ayiti', TRUE, UTC_TIMESTAMP(3), UTC_TIMESTAMP(3)),
  ('Syans sosyal', TRUE, UTC_TIMESTAMP(3), UTC_TIMESTAMP(3)),
  ('Fizik', TRUE, UTC_TIMESTAMP(3), UTC_TIMESTAMP(3)),
  ('Chimi', TRUE, UTC_TIMESTAMP(3), UTC_TIMESTAMP(3));
