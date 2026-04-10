-- ============================================================
--  AlumniOS  –  Full Database Schema
--  DB: alumni_mentorship
-- ============================================================

-- ── 1. USERS ────────────────────────────────────────────────
-- Covers both students and alumni (role distinguishes them)
CREATE TABLE IF NOT EXISTS users (
    id          SERIAL PRIMARY KEY,
    name        VARCHAR(100)        NOT NULL,
    email       VARCHAR(100) UNIQUE NOT NULL,
    role        VARCHAR(20)         NOT NULL CHECK (role IN ('student','alumni','admin')),
    avatar_url  TEXT,
    bio         TEXT,
    company     VARCHAR(100),           -- for alumni
    graduation_year INT,
    skills      TEXT[],                 -- array of skill tags
    reputation_score NUMERIC(4,2) DEFAULT 50.00,
    is_active   BOOLEAN DEFAULT TRUE,
    created_at  TIMESTAMP DEFAULT NOW(),
    updated_at  TIMESTAMP DEFAULT NOW()
);

-- ── 2. ALUMNI SLOTS ─────────────────────────────────────────
-- Alumni define limited availability windows for specific task types
CREATE TABLE IF NOT EXISTS alumni_slots (
    id              SERIAL PRIMARY KEY,
    alumni_id       INT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    slot_type       VARCHAR(50) NOT NULL CHECK (slot_type IN (
                        'resume_review','mock_interview','referral',
                        'career_advice','project_guidance','networking'
                    )),
    title           VARCHAR(150) NOT NULL,
    description     TEXT,
    max_requests    INT NOT NULL DEFAULT 3,      -- cap on concurrent requests
    current_count   INT NOT NULL DEFAULT 0,      -- active requests filled
    duration_mins   INT DEFAULT 30,              -- session length
    expires_at      TIMESTAMP,                   -- slot auto-closes after this
    is_open         BOOLEAN DEFAULT TRUE,
    created_at      TIMESTAMP DEFAULT NOW(),
    updated_at      TIMESTAMP DEFAULT NOW(),
    CONSTRAINT chk_count CHECK (current_count <= max_requests)
);

-- ── 3. REQUESTS ─────────────────────────────────────────────
-- Student submits a structured request against a slot
CREATE TABLE IF NOT EXISTS requests (
    id              SERIAL PRIMARY KEY,
    student_id      INT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    slot_id         INT NOT NULL REFERENCES alumni_slots(id) ON DELETE CASCADE,
    alumni_id       INT NOT NULL REFERENCES users(id),   -- denormalized for easy queries
    subject         VARCHAR(200) NOT NULL,
    message         TEXT NOT NULL,
    attachments     TEXT[],                              -- URLs (resume, etc.)
    priority_score  NUMERIC(5,2) DEFAULT 0,              -- computed by engine
    status          VARCHAR(30) DEFAULT 'pending' CHECK (status IN (
                        'pending','accepted','rejected',
                        'completed','expired','cancelled'
                    )),
    scheduled_at    TIMESTAMP,
    completed_at    TIMESTAMP,
    expires_at      TIMESTAMP DEFAULT (NOW() + INTERVAL '7 days'),
    created_at      TIMESTAMP DEFAULT NOW(),
    updated_at      TIMESTAMP DEFAULT NOW()
);

-- ── 4. TASKS ────────────────────────────────────────────────
-- Action items that arise from accepted requests
CREATE TABLE IF NOT EXISTS tasks (
    id              SERIAL PRIMARY KEY,
    request_id      INT NOT NULL REFERENCES requests(id) ON DELETE CASCADE,
    assigned_to     INT NOT NULL REFERENCES users(id),
    title           VARCHAR(200) NOT NULL,
    description     TEXT,
    due_date        TIMESTAMP,
    status          VARCHAR(20) DEFAULT 'todo' CHECK (status IN (
                        'todo','in_progress','done','cancelled'
                    )),
    created_at      TIMESTAMP DEFAULT NOW(),
    updated_at      TIMESTAMP DEFAULT NOW()
);

-- ── 5. REVIEWS ──────────────────────────────────────────────
-- Mutual reputation feedback after a completed session
CREATE TABLE IF NOT EXISTS reviews (
    id              SERIAL PRIMARY KEY,
    request_id      INT NOT NULL REFERENCES requests(id) ON DELETE CASCADE,
    reviewer_id     INT NOT NULL REFERENCES users(id),
    reviewee_id     INT NOT NULL REFERENCES users(id),
    rating          INT NOT NULL CHECK (rating BETWEEN 1 AND 5),
    comment         TEXT,
    created_at      TIMESTAMP DEFAULT NOW(),
    UNIQUE (request_id, reviewer_id)   -- one review per person per session
);

-- ── 6. NOTIFICATIONS ────────────────────────────────────────
CREATE TABLE IF NOT EXISTS notifications (
    id              SERIAL PRIMARY KEY,
    user_id         INT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    title           VARCHAR(150) NOT NULL,
    body            TEXT,
    type            VARCHAR(40) DEFAULT 'info' CHECK (type IN (
                        'info','request_received','request_accepted',
                        'request_rejected','task_assigned','review_received','slot_full'
                    )),
    is_read         BOOLEAN DEFAULT FALSE,
    created_at      TIMESTAMP DEFAULT NOW()
);

-- ── INDEXES ─────────────────────────────────────────────────
CREATE INDEX IF NOT EXISTS idx_slots_alumni        ON alumni_slots(alumni_id);
CREATE INDEX IF NOT EXISTS idx_slots_type          ON alumni_slots(slot_type);
CREATE INDEX IF NOT EXISTS idx_slots_open          ON alumni_slots(is_open) WHERE is_open = TRUE;
CREATE INDEX IF NOT EXISTS idx_requests_student    ON requests(student_id);
CREATE INDEX IF NOT EXISTS idx_requests_alumni     ON requests(alumni_id);
CREATE INDEX IF NOT EXISTS idx_requests_status     ON requests(status);
CREATE INDEX IF NOT EXISTS idx_requests_slot       ON requests(slot_id);
CREATE INDEX IF NOT EXISTS idx_tasks_assigned      ON tasks(assigned_to);
CREATE INDEX IF NOT EXISTS idx_notifs_user_unread  ON notifications(user_id, is_read) WHERE is_read = FALSE;

-- ── AUTO-UPDATE updated_at TRIGGER ──────────────────────────
CREATE OR REPLACE FUNCTION update_timestamp()
RETURNS TRIGGER AS $$
BEGIN NEW.updated_at = NOW(); RETURN NEW; END;
$$ LANGUAGE plpgsql;

DO $$ DECLARE t TEXT;
BEGIN FOR t IN SELECT unnest(ARRAY[
    'users','alumni_slots','requests','tasks'
]) LOOP
    EXECUTE format(
        'DROP TRIGGER IF EXISTS trg_updated_%1$s ON %1$s;
         CREATE TRIGGER trg_updated_%1$s
         BEFORE UPDATE ON %1$s FOR EACH ROW EXECUTE FUNCTION update_timestamp();', t);
END LOOP; END $$;

-- ── AUTO-EXPIRE REQUESTS ─────────────────────────────────────
-- Call this periodically (e.g. pg_cron or a Node cron job)
CREATE OR REPLACE FUNCTION expire_stale_requests()
RETURNS void AS $$
BEGIN
    UPDATE requests
    SET    status = 'expired'
    WHERE  status = 'pending'
    AND    expires_at < NOW();
END;
$$ LANGUAGE plpgsql;

-- ── PRIORITY SCORE FUNCTION ──────────────────────────────────
-- Higher reputation student + older request = higher priority
CREATE OR REPLACE FUNCTION compute_priority(p_student_id INT, p_created_at TIMESTAMP)
RETURNS NUMERIC AS $$
DECLARE v_rep NUMERIC;
BEGIN
    SELECT reputation_score INTO v_rep FROM users WHERE id = p_student_id;
    -- score = reputation * recency_weight (older = slightly higher urgency)
    RETURN ROUND(v_rep + EXTRACT(EPOCH FROM (NOW() - p_created_at)) / 3600, 2);
END;
$$ LANGUAGE plpgsql;
