CREATE EXTENSION IF NOT EXISTS pgcrypto;

CREATE TABLE IF NOT EXISTS users (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    email TEXT NOT NULL UNIQUE,
    password_hash TEXT NOT NULL,
    full_name TEXT NOT NULL,
    department TEXT NOT NULL,
    created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS owners (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    full_name TEXT NOT NULL,
    phone TEXT,
    cnic TEXT,
    email TEXT
);

CREATE TABLE IF NOT EXISTS plots (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    plot_code TEXT NOT NULL UNIQUE,
    block TEXT NOT NULL,
    size_marla NUMERIC(8, 2) NOT NULL,
    total_price_pkr NUMERIC(14, 2) NOT NULL DEFAULT 0,
    status TEXT NOT NULL,
    owner_id UUID REFERENCES owners(id)
);

CREATE TABLE IF NOT EXISTS dealers (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    agency_name TEXT NOT NULL,
    agent_name TEXT NOT NULL,
    phone TEXT,
    status TEXT NOT NULL DEFAULT 'ACTIVE',
    commission_pct NUMERIC(5, 2) NOT NULL DEFAULT 0
);

CREATE TABLE IF NOT EXISTS installment_dues (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    plot_id UUID NOT NULL REFERENCES plots(id),
    installment_no INTEGER NOT NULL,
    due_date DATE NOT NULL,
    amount_due_pkr NUMERIC(14, 2) NOT NULL DEFAULT 0,
    amount_paid_pkr NUMERIC(14, 2) NOT NULL DEFAULT 0,
    late_fee_pkr NUMERIC(14, 2) NOT NULL DEFAULT 0,
    paid_date DATE,
    status TEXT NOT NULL,
    UNIQUE (plot_id, installment_no)
);

CREATE TABLE IF NOT EXISTS inbox_messages (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    conversation_id TEXT,
    channel TEXT NOT NULL,
    sender_label TEXT,
    input_type TEXT NOT NULL,
    raw_text TEXT,
    media_path TEXT,
    extracted_text TEXT NOT NULL DEFAULT '',
    injection_flagged BOOLEAN NOT NULL DEFAULT FALSE,
    injection_reason TEXT,
    is_eval BOOLEAN NOT NULL DEFAULT FALSE,
    created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS draft_records (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    message_id UUID NOT NULL REFERENCES inbox_messages(id),
    department TEXT NOT NULL,
    status TEXT NOT NULL,
    confidence NUMERIC(4, 2) NOT NULL DEFAULT 0,
    summary TEXT NOT NULL,
    payload_json JSONB NOT NULL DEFAULT '{}'::jsonb,
    missing_fields JSONB NOT NULL DEFAULT '[]'::jsonb,
    followup_question TEXT,
    tool_trace_json JSONB NOT NULL DEFAULT '[]'::jsonb,
    is_eval BOOLEAN NOT NULL DEFAULT FALSE,
    reviewed_by UUID REFERENCES users(id),
    reviewed_at TIMESTAMPTZ,
    created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS approved_records (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    draft_id UUID NOT NULL UNIQUE REFERENCES draft_records(id),
    department TEXT NOT NULL,
    plot_code TEXT,
    record_json JSONB NOT NULL,
    approved_by UUID REFERENCES users(id),
    created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS audit_events (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    entity_type TEXT NOT NULL,
    entity_id UUID NOT NULL,
    actor_id UUID REFERENCES users(id),
    action TEXT NOT NULL,
    before_json JSONB,
    after_json JSONB,
    created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS chat_turns (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    conversation_id TEXT NOT NULL,
    role TEXT NOT NULL CHECK (role IN ('user', 'assistant')),
    content TEXT NOT NULL,
    channel TEXT,
    created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_draft_records_status_department ON draft_records (status, department);
CREATE INDEX IF NOT EXISTS idx_draft_records_created_at ON draft_records (created_at DESC);
CREATE INDEX IF NOT EXISTS idx_chat_turns_conv ON chat_turns (conversation_id, created_at);
CREATE INDEX IF NOT EXISTS idx_inbox_conv ON inbox_messages (conversation_id);

INSERT INTO owners (id, full_name, phone, cnic, email) VALUES
    ('10000000-0000-4000-8000-000000000001', 'Usman Tariq', '0321-4455667', '35202-1234567-1', 'usman@example.test'),
    ('10000000-0000-4000-8000-000000000002', 'Zubair Ahmed', '0301-1112233', '35202-2345678-1', 'zubair@example.test'),
    ('10000000-0000-4000-8000-000000000003', 'Ayesha Kamran', '0300-7766554', '35202-3456789-1', 'ayesha@example.test')
ON CONFLICT (id) DO NOTHING;

INSERT INTO plots (id, plot_code, block, size_marla, total_price_pkr, status, owner_id) VALUES
    ('20000000-0000-4000-8000-000000000001', 'A-118', 'A', 5, 4400000, 'AVAILABLE', NULL),
    ('20000000-0000-4000-8000-000000000002', 'A-133', 'A', 5, 4200000, 'ALLOCATED', '10000000-0000-4000-8000-000000000001'),
    ('20000000-0000-4000-8000-000000000003', 'B-117', 'B', 10, 8000000, 'ALLOCATED', '10000000-0000-4000-8000-000000000002'),
    ('20000000-0000-4000-8000-000000000004', 'D-302', 'D', 10, 7800000, 'ALLOCATED', '10000000-0000-4000-8000-000000000003')
ON CONFLICT (plot_code) DO NOTHING;

INSERT INTO dealers (id, agency_name, agent_name, phone, status, commission_pct) VALUES
    ('30000000-0000-4000-8000-000000000001', 'Rehmat Estate', 'Imran', '0300-1234567', 'ACTIVE', 2.5)
ON CONFLICT (id) DO NOTHING;

INSERT INTO installment_dues (plot_id, installment_no, due_date, amount_due_pkr, amount_paid_pkr, late_fee_pkr, paid_date, status)
SELECT p.id, d.installment_no, d.due_date, d.amount_due_pkr, d.amount_paid_pkr, d.late_fee_pkr, d.paid_date, d.status
FROM plots p
CROSS JOIN (VALUES
    (1, DATE '2026-10-01', 100000::numeric, 0::numeric, 5000::numeric, NULL::date, 'OVERDUE'),
    (2, DATE '2026-11-01', 100000::numeric, 0::numeric, 3000::numeric, NULL::date, 'OVERDUE'),
    (3, DATE '2026-12-01', 100000::numeric, 0::numeric, 0::numeric, NULL::date, 'OVERDUE')
) AS d(installment_no, due_date, amount_due_pkr, amount_paid_pkr, late_fee_pkr, paid_date, status)
WHERE p.plot_code = 'B-117'
ON CONFLICT (plot_id, installment_no) DO NOTHING;

INSERT INTO installment_dues (plot_id, installment_no, due_date, amount_due_pkr, amount_paid_pkr, late_fee_pkr, paid_date, status)
SELECT p.id, 1, DATE '2026-12-05', 85000, 85000, 5000, DATE '2026-12-05', 'DISPUTED'
FROM plots p
WHERE p.plot_code = 'A-133'
ON CONFLICT (plot_id, installment_no) DO NOTHING;
