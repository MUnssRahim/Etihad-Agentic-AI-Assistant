from __future__ import annotations

import datetime
import decimal
import json
import os
import re
import uuid
from typing import Any, Dict, List, Optional

import bcrypt
import jwt
from dotenv import load_dotenv
from sqlalchemy import create_engine, text
from sqlalchemy.pool import NullPool

load_dotenv()

DEPARTMENTS = (
    "SALES",
    "FINANCE",
    "RECOVERY",
    "CUSTOMER_SERVICE",
    "MARKETING_LEADS",
    "FILE_TRANSFER_POSSESSION",
)

DEMO_USERS = (
    ("admin@etihad.demo", "Demo@1234", "Etihad Admin", "ALL"),
    ("sales@etihad.demo", "Demo@1234", "Sales Officer", "SALES"),
    ("finance@etihad.demo", "Demo@1234", "Finance Officer", "FINANCE"),
    ("recovery@etihad.demo", "Demo@1234", "Recovery Officer", "RECOVERY"),
    ("cs@etihad.demo", "Demo@1234", "Customer Service", "CUSTOMER_SERVICE"),
    ("marketing@etihad.demo", "Demo@1234", "Marketing Officer", "MARKETING_LEADS"),
    ("transfer@etihad.demo", "Demo@1234", "Transfer Officer", "FILE_TRANSFER_POSSESSION"),
)

_ENGINE = None


def normalize_database_url(raw_url: str) -> str:
    url = raw_url.strip()
    if url.startswith("postgres://"):
        url = "postgresql+psycopg2://" + url[len("postgres://"):]
    elif url.startswith("postgresql://"):
        url = "postgresql+psycopg2://" + url[len("postgresql://"):]
    if "supabase.com" in url and "sslmode=" not in url:
        sep = "&" if "?" in url else "?"
        url = f"{url}{sep}sslmode=require"
    return url


def get_engine():
    global _ENGINE
    if _ENGINE is None:
        raw_url = os.getenv("DATABASE_URL", "")
        if not raw_url:
            raise RuntimeError("DATABASE_URL is not set in .env")
        _ENGINE = create_engine(
            normalize_database_url(raw_url),
            poolclass=NullPool,
            future=True,
        )
    return _ENGINE


def serialize_value(val: Any) -> Any:
    if isinstance(val, (datetime.datetime, datetime.date)):
        return val.isoformat()
    if isinstance(val, decimal.Decimal):
        return float(val)
    if isinstance(val, uuid.UUID):
        return str(val)
    if isinstance(val, list):
        return [serialize_value(x) for x in val]
    if isinstance(val, dict):
        return {k: serialize_value(v) for k, v in val.items()}
    return val


def row_to_dict(mapping: Any) -> Dict[str, Any]:
    return {k: serialize_value(v) for k, v in dict(mapping).items()}


def normalize_plot_code(raw: str) -> str:
    cleaned = re.sub(r"\bplot\b", "", raw.strip(), flags=re.IGNORECASE).strip()
    cleaned = cleaned.replace("_", "-").replace(" ", "")
    match = re.match(r"^([A-Za-z])-?(\d+)$", cleaned)
    if match:
        return f"{match.group(1).upper()}-{match.group(2)}"
    return cleaned.upper()


def normalize_phone(raw: str) -> str:
    digits = re.sub(r"\D", "", raw)
    if digits.startswith("92") and len(digits) == 12:
        digits = "0" + digits[2:]
    return digits


def ensure_schema_updates() -> None:
    statements = (
        "ALTER TABLE inbox_messages ADD COLUMN IF NOT EXISTS conversation_id TEXT",
        """
        CREATE TABLE IF NOT EXISTS chat_turns (
            id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
            conversation_id TEXT NOT NULL,
            role TEXT NOT NULL CHECK (role IN ('user', 'assistant')),
            content TEXT NOT NULL,
            channel TEXT,
            created_at TIMESTAMPTZ NOT NULL DEFAULT now()
        )
        """,
        "CREATE INDEX IF NOT EXISTS idx_chat_turns_conv ON chat_turns (conversation_id, created_at)",
        "CREATE INDEX IF NOT EXISTS idx_inbox_conv ON inbox_messages (conversation_id)",
    )
    with get_engine().begin() as conn:
        for stmt in statements:
            conn.execute(text(stmt))


def ensure_demo_users() -> None:
    ensure_schema_updates()
    sql = text(
        """
        INSERT INTO users (email, password_hash, full_name, department)
        VALUES (:email, :password_hash, :full_name, :department)
        ON CONFLICT (email) DO NOTHING
        """
    )
    with get_engine().begin() as conn:
        for email, password, full_name, dept in DEMO_USERS:
            hashed = bcrypt.hashpw(password.encode("utf-8"), bcrypt.gensalt()).decode("utf-8")
            conn.execute(
                sql,
                {
                    "email": email,
                    "password_hash": hashed,
                    "full_name": full_name,
                    "department": dept,
                },
            )


def lookup_plot(plot_code: str) -> Dict[str, Any]:
    code = normalize_plot_code(plot_code)
    sql = text(
        """
        SELECT p.id, p.plot_code, p.block, p.size_marla, p.total_price_pkr,
               p.status, p.owner_id, o.full_name AS owner_name, o.phone AS owner_phone
        FROM plots p
        LEFT JOIN owners o ON o.id = p.owner_id
        WHERE UPPER(p.plot_code) = :code
        LIMIT 1
        """
    )
    with get_engine().connect() as conn:
        row = conn.execute(sql, {"code": code}).mappings().first()
    if not row:
        return {"found": False, "plot_code": code, "summary": f"Plot {code} not found"}
    data = row_to_dict(row)
    owner_text = data["owner_name"] or "No owner"
    return {
        "found": True,
        "record": data,
        "summary": f"{data['plot_code']} ({data['size_marla']} marla, Block {data['block']}, {data['status']}, {data['total_price_pkr']} PKR, Owner: {owner_text})",
    }


def lookup_owner(query: str) -> Dict[str, Any]:
    q = query.strip()
    digits = normalize_phone(q)
    sql = text(
        """
        SELECT o.id, o.full_name, o.phone, o.cnic, o.email,
               COALESCE(array_agg(p.plot_code) FILTER (WHERE p.plot_code IS NOT NULL), '{}') AS plots
        FROM owners o
        LEFT JOIN plots p ON p.owner_id = o.id
        WHERE LOWER(o.full_name) LIKE LOWER(:like_q)
           OR (:digits <> '' AND regexp_replace(COALESCE(o.phone, ''), '\\D', '', 'g') LIKE :like_digits)
           OR (:digits <> '' AND regexp_replace(COALESCE(o.cnic, ''), '\\D', '', 'g') = :digits)
        GROUP BY o.id
        LIMIT 5
        """
    )
    with get_engine().connect() as conn:
        rows = conn.execute(
            sql,
            {
                "like_q": f"%{q}%",
                "digits": digits,
                "like_digits": f"%{digits}%" if digits else "%",
            },
        ).mappings().all()
    if not rows:
        return {"found": False, "query": q, "records": [], "summary": f"No owner matched '{q}'"}
    records = [row_to_dict(r) for r in rows]
    return {
        "found": True,
        "records": records,
        "summary": f"Found {len(records)} owner(s): " + ", ".join(r["full_name"] for r in records),
    }


def lookup_dealer(query: str) -> Dict[str, Any]:
    q = query.strip()
    digits = normalize_phone(q)
    sql = text(
        """
        SELECT id, agency_name, agent_name, phone, status, commission_pct
        FROM dealers
        WHERE LOWER(agency_name) LIKE LOWER(:like_q)
           OR LOWER(agent_name) LIKE LOWER(:like_q)
           OR (:digits <> '' AND regexp_replace(COALESCE(phone, ''), '\\D', '', 'g') LIKE :like_digits)
        LIMIT 5
        """
    )
    with get_engine().connect() as conn:
        rows = conn.execute(
            sql,
            {
                "like_q": f"%{q}%",
                "digits": digits,
                "like_digits": f"%{digits}%" if digits else "%",
            },
        ).mappings().all()
    if not rows:
        return {"found": False, "query": q, "records": [], "summary": f"No dealer matched '{q}'"}
    records = [row_to_dict(r) for r in rows]
    return {
        "found": True,
        "records": records,
        "summary": f"Found {len(records)} dealer(s): " + ", ".join(f"{r['agency_name']} ({r['agent_name']})" for r in records),
    }


def lookup_dues(plot_code: str) -> Dict[str, Any]:
    code = normalize_plot_code(plot_code)
    sql = text(
        """
        SELECT d.installment_no, d.due_date, d.amount_due_pkr, d.amount_paid_pkr,
               d.late_fee_pkr, d.paid_date, d.status
        FROM installment_dues d
        JOIN plots p ON p.id = d.plot_id
        WHERE UPPER(p.plot_code) = :code
        ORDER BY d.installment_no ASC
        """
    )
    with get_engine().connect() as conn:
        rows = conn.execute(sql, {"code": code}).mappings().all()
    if not rows:
        return {"found": False, "plot_code": code, "records": [], "overdue_count": 0, "summary": f"No dues found for {code}"}
    records = [row_to_dict(r) for r in rows]
    overdue = [r for r in records if r["status"] == "OVERDUE"]
    disputed = [r for r in records if r["status"] == "DISPUTED"]
    total_balance = sum(
        max(0, r["amount_due_pkr"] - r["amount_paid_pkr"]) + r["late_fee_pkr"]
        for r in records
        if r["status"] != "PAID"
    )
    return {
        "found": True,
        "plot_code": code,
        "overdue_count": len(overdue),
        "disputed_count": len(disputed),
        "total_pending_pkr": total_balance,
        "records": records,
        "summary": f"{code}: {len(overdue)} overdue, {len(disputed)} disputed, pending {total_balance} PKR",
    }


def authenticate_user(email: str, password: str) -> Optional[Dict[str, Any]]:
    sql = text(
        """
        SELECT id, email, password_hash, full_name, department
        FROM users
        WHERE LOWER(email) = LOWER(:email)
        LIMIT 1
        """
    )
    with get_engine().connect() as conn:
        row = conn.execute(sql, {"email": email.strip()}).mappings().first()
    if not row:
        return None
    if not bcrypt.checkpw(password.encode("utf-8"), row["password_hash"].encode("utf-8")):
        return None
    return {
        "id": str(row["id"]),
        "email": row["email"],
        "full_name": row["full_name"],
        "department": row["department"],
    }


def create_access_token(user: Dict[str, Any]) -> str:
    secret = os.getenv("JWT_SECRET", "dev_secret_change_me")
    now = datetime.datetime.now(datetime.timezone.utc)
    payload = {
        "sub": user["id"],
        "email": user["email"],
        "full_name": user["full_name"],
        "department": user["department"],
        "iat": int(now.timestamp()),
        "exp": int((now + datetime.timedelta(hours=12)).timestamp()),
    }
    return jwt.encode(payload, secret, algorithm="HS256")


def decode_access_token(token: str) -> Dict[str, Any]:
    secret = os.getenv("JWT_SECRET", "dev_secret_change_me")
    return jwt.decode(token, secret, algorithms=["HS256"])


def get_conversation_turns(conversation_id: str, limit: int = 10) -> List[Dict[str, Any]]:
    sql = text(
        """
        SELECT role, content, channel, created_at
        FROM chat_turns
        WHERE conversation_id = :cid
        ORDER BY created_at DESC
        LIMIT :limit
        """
    )
    with get_engine().connect() as conn:
        rows = conn.execute(sql, {"cid": conversation_id, "limit": limit}).mappings().all()
    turns = [row_to_dict(r) for r in rows]
    turns.reverse()
    return turns


def save_chat_turn(
    conversation_id: str,
    role: str,
    content: str,
    channel: Optional[str] = None,
) -> None:
    sql = text(
        """
        INSERT INTO chat_turns (conversation_id, role, content, channel)
        VALUES (:cid, :role, :content, :channel)
        """
    )
    with get_engine().begin() as conn:
        conn.execute(
            sql,
            {"cid": conversation_id, "role": role, "content": content, "channel": channel},
        )


def get_open_clarification_drafts(conversation_id: str) -> List[Dict[str, Any]]:
    sql = text(
        """
        SELECT d.id, d.department, d.status, d.summary, d.payload_json,
               d.missing_fields, d.followup_question
        FROM draft_records d
        JOIN inbox_messages m ON m.id = d.message_id
        WHERE m.conversation_id = :cid
          AND m.is_eval = FALSE
          AND d.is_eval = FALSE
          AND d.status = 'NEEDS_CLARIFICATION'
        ORDER BY d.created_at ASC
        """
    )
    with get_engine().connect() as conn:
        rows = conn.execute(sql, {"cid": conversation_id}).mappings().all()
    return [row_to_dict(r) for r in rows]


def upsert_inbox_and_drafts(
    conversation_id: str,
    channel: str,
    sender_label: Optional[str],
    input_type: str,
    raw_text: Optional[str],
    media_path: Optional[str],
    extracted_text: str,
    injection_flagged: bool,
    injection_reason: Optional[str],
    records: List[Dict[str, Any]],
    tool_trace: List[Dict[str, Any]],
    open_draft_ids: Optional[List[str]] = None,
    is_eval: bool = False,
) -> Dict[str, Any]:
    insert_msg = text(
        """
        INSERT INTO inbox_messages (
            conversation_id, channel, sender_label, input_type, raw_text, media_path,
            extracted_text, injection_flagged, injection_reason, is_eval
        )
        VALUES (
            :conversation_id, :channel, :sender_label, :input_type, :raw_text, :media_path,
            :extracted_text, :injection_flagged, :injection_reason, :is_eval
        )
        RETURNING id
        """
    )
    insert_draft = text(
        """
        INSERT INTO draft_records (
            message_id, department, status, confidence, summary,
            payload_json, missing_fields, followup_question, tool_trace_json, is_eval
        )
        VALUES (
            :message_id, :department, :status, :confidence, :summary,
            CAST(:payload_json AS jsonb), CAST(:missing_fields AS jsonb),
            :followup_question, CAST(:tool_trace_json AS jsonb), :is_eval
        )
        RETURNING id
        """
    )
    update_draft = text(
        """
        UPDATE draft_records
        SET message_id = :message_id,
            department = :department,
            status = :status,
            confidence = :confidence,
            summary = :summary,
            payload_json = CAST(:payload_json AS jsonb),
            missing_fields = CAST(:missing_fields AS jsonb),
            followup_question = :followup_question,
            tool_trace_json = CAST(:tool_trace_json AS jsonb)
        WHERE id = :draft_id AND status = 'NEEDS_CLARIFICATION'
        RETURNING id
        """
    )
    insert_audit = text(
        """
        INSERT INTO audit_events (entity_type, entity_id, actor_id, action, before_json, after_json)
        VALUES ('draft_record', :entity_id, NULL, :action, CAST(:before_json AS jsonb), CAST(:after_json AS jsonb))
        """
    )
    reusable_ids = list(open_draft_ids or [])
    draft_ids: List[str] = []
    updated_count = 0
    created_count = 0

    with get_engine().begin() as conn:
        message_id = conn.execute(
            insert_msg,
            {
                "conversation_id": conversation_id,
                "channel": channel,
                "sender_label": sender_label,
                "input_type": input_type,
                "raw_text": raw_text,
                "media_path": media_path,
                "extracted_text": extracted_text,
                "injection_flagged": injection_flagged,
                "injection_reason": injection_reason,
                "is_eval": is_eval,
            },
        ).scalar_one()

        for idx, rec in enumerate(records):
            target_id = reusable_ids[idx] if idx < len(reusable_ids) else None
            if target_id:
                existing = conn.execute(
                    text("SELECT payload_json FROM draft_records WHERE id = :id AND status = 'NEEDS_CLARIFICATION' FOR UPDATE"),
                    {"id": target_id},
                ).mappings().first()
                if existing:
                    updated_id = conn.execute(
                        update_draft,
                        {
                            "draft_id": target_id,
                            "message_id": message_id,
                            "department": rec["department"],
                            "status": rec["status"],
                            "confidence": rec["confidence"],
                            "summary": rec["summary"],
                            "payload_json": json.dumps(rec["payload"]),
                            "missing_fields": json.dumps(rec["missing_fields"]),
                            "followup_question": rec["followup_question"],
                            "tool_trace_json": json.dumps(tool_trace),
                        },
                    ).scalar_one()
                    draft_ids.append(str(updated_id))
                    updated_count += 1
                    conn.execute(
                        insert_audit,
                        {
                            "entity_id": updated_id,
                            "action": "DRAFT_UPDATED_FROM_CHAT",
                            "before_json": json.dumps(serialize_value(existing["payload_json"])),
                            "after_json": json.dumps(rec),
                        },
                    )
                    continue

            new_draft_id = conn.execute(
                insert_draft,
                {
                    "message_id": message_id,
                    "department": rec["department"],
                    "status": rec["status"],
                    "confidence": rec["confidence"],
                    "summary": rec["summary"],
                    "payload_json": json.dumps(rec["payload"]),
                    "missing_fields": json.dumps(rec["missing_fields"]),
                    "followup_question": rec["followup_question"],
                    "tool_trace_json": json.dumps(tool_trace),
                    "is_eval": is_eval,
                },
            ).scalar_one()
            draft_ids.append(str(new_draft_id))
            created_count += 1
            conn.execute(
                insert_audit,
                {
                    "entity_id": new_draft_id,
                    "action": "DRAFT_CREATED",
                    "before_json": json.dumps(None),
                    "after_json": json.dumps(rec),
                },
            )

    action_label = "none"
    if updated_count and not created_count:
        action_label = "updated"
    elif created_count and not updated_count:
        action_label = "created"
    elif updated_count and created_count:
        action_label = "updated_and_created"
    elif injection_flagged:
        action_label = "flagged_only"

    return {
        "message_id": str(message_id),
        "draft_ids": draft_ids,
        "draft_action": action_label,
    }


def list_drafts(
    department: Optional[str] = None,
    status: Optional[str] = None,
    include_eval: bool = False,
) -> List[Dict[str, Any]]:
    conditions = ["1=1"]
    params: Dict[str, Any] = {}
    if not include_eval:
        conditions.append("d.is_eval = FALSE")
    if department and department != "ALL":
        conditions.append("d.department = :department")
        params["department"] = department
    if status:
        conditions.append("d.status = :status")
        params["status"] = status
    where_sql = " AND ".join(conditions)
    sql = text(
        f"""
        SELECT d.id, d.message_id, d.department, d.status, d.confidence, d.summary,
               d.payload_json, d.missing_fields, d.followup_question, d.tool_trace_json,
               d.reviewed_by, d.reviewed_at, d.created_at,
               m.conversation_id, m.channel, m.sender_label, m.input_type, m.raw_text,
               m.media_path, m.extracted_text, m.injection_flagged, m.injection_reason
        FROM draft_records d
        JOIN inbox_messages m ON m.id = d.message_id
        WHERE {where_sql}
        ORDER BY d.created_at DESC
        LIMIT 100
        """
    )
    with get_engine().connect() as conn:
        rows = conn.execute(sql, params).mappings().all()
    return [row_to_dict(r) for r in rows]


def get_draft_detail(draft_id: str) -> Optional[Dict[str, Any]]:
    sql = text(
        """
        SELECT d.id, d.message_id, d.department, d.status, d.confidence, d.summary,
               d.payload_json, d.missing_fields, d.followup_question, d.tool_trace_json,
               d.reviewed_by, d.reviewed_at, d.created_at,
               m.conversation_id, m.channel, m.sender_label, m.input_type, m.raw_text,
               m.media_path, m.extracted_text, m.injection_flagged, m.injection_reason
        FROM draft_records d
        JOIN inbox_messages m ON m.id = d.message_id
        WHERE d.id = :draft_id
        LIMIT 1
        """
    )
    with get_engine().connect() as conn:
        row = conn.execute(sql, {"draft_id": draft_id}).mappings().first()
    return row_to_dict(row) if row else None


def update_draft_payload(
    draft_id: str,
    new_payload: Dict[str, Any],
    actor_id: str,
    actor_dept: str,
) -> Dict[str, Any]:
    with get_engine().begin() as conn:
        current = conn.execute(
            text("SELECT id, department, status, payload_json FROM draft_records WHERE id = :id FOR UPDATE"),
            {"id": draft_id},
        ).mappings().first()
        if not current:
            raise ValueError("NOT_FOUND")
        if actor_dept != "ALL" and current["department"] != actor_dept:
            raise ValueError("FORBIDDEN")
        if current["status"] in ("APPROVED", "REJECTED"):
            raise ValueError("LOCKED")
        conn.execute(
            text("UPDATE draft_records SET payload_json = CAST(:payload AS jsonb) WHERE id = :id"),
            {"payload": json.dumps(new_payload), "id": draft_id},
        )
        conn.execute(
            text(
                """
                INSERT INTO audit_events (entity_type, entity_id, actor_id, action, before_json, after_json)
                VALUES ('draft_record', :id, :actor_id, 'DRAFT_EDITED', CAST(:before AS jsonb), CAST(:after AS jsonb))
                """
            ),
            {
                "id": draft_id,
                "actor_id": actor_id,
                "before": json.dumps(serialize_value(current["payload_json"])),
                "after": json.dumps(new_payload),
            },
        )
    return get_draft_detail(draft_id)


def approve_draft_transaction(
    draft_id: str,
    edited_payload: Optional[Dict[str, Any]],
    actor_id: str,
    actor_dept: str,
) -> Dict[str, Any]:
    with get_engine().begin() as conn:
        current = conn.execute(
            text("SELECT id, department, status, payload_json FROM draft_records WHERE id = :id FOR UPDATE"),
            {"id": draft_id},
        ).mappings().first()
        if not current:
            raise ValueError("NOT_FOUND")
        if actor_dept != "ALL" and current["department"] != actor_dept:
            raise ValueError("FORBIDDEN")
        if current["status"] == "APPROVED":
            raise ValueError("CONFLICT")
        if current["status"] == "REJECTED":
            raise ValueError("LOCKED")
        final_payload = edited_payload if edited_payload is not None else serialize_value(current["payload_json"])
        plot_code = final_payload.get("plot_code")
        if isinstance(plot_code, str) and plot_code.strip():
            plot_code = normalize_plot_code(plot_code)
            final_payload["plot_code"] = plot_code
        else:
            plot_code = None
        conn.execute(
            text(
                """
                UPDATE draft_records
                SET status = 'APPROVED',
                    payload_json = CAST(:payload AS jsonb),
                    reviewed_by = :actor_id,
                    reviewed_at = now()
                WHERE id = :id
                """
            ),
            {"id": draft_id, "payload": json.dumps(final_payload), "actor_id": actor_id},
        )
        approved_id = conn.execute(
            text(
                """
                INSERT INTO approved_records (draft_id, department, plot_code, record_json, approved_by)
                VALUES (:draft_id, :department, :plot_code, CAST(:record_json AS jsonb), :approved_by)
                RETURNING id
                """
            ),
            {
                "draft_id": draft_id,
                "department": current["department"],
                "plot_code": plot_code,
                "record_json": json.dumps(final_payload),
                "approved_by": actor_id,
            },
        ).scalar_one()
        conn.execute(
            text(
                """
                INSERT INTO audit_events (entity_type, entity_id, actor_id, action, before_json, after_json)
                VALUES ('draft_record', :id, :actor_id, 'DRAFT_APPROVED', CAST(:before AS jsonb), CAST(:after AS jsonb))
                """
            ),
            {
                "id": draft_id,
                "actor_id": actor_id,
                "before": json.dumps(serialize_value(current["payload_json"])),
                "after": json.dumps(final_payload),
            },
        )
    return {
        "approved_record_id": str(approved_id),
        "draft_id": draft_id,
        "department": current["department"],
        "status": "APPROVED",
        "record_json": final_payload,
    }


def reject_draft_transaction(
    draft_id: str,
    reason: str,
    actor_id: str,
    actor_dept: str,
) -> Dict[str, Any]:
    with get_engine().begin() as conn:
        current = conn.execute(
            text("SELECT id, department, status, payload_json FROM draft_records WHERE id = :id FOR UPDATE"),
            {"id": draft_id},
        ).mappings().first()
        if not current:
            raise ValueError("NOT_FOUND")
        if actor_dept != "ALL" and current["department"] != actor_dept:
            raise ValueError("FORBIDDEN")
        if current["status"] in ("APPROVED", "REJECTED"):
            raise ValueError("LOCKED")
        conn.execute(
            text(
                """
                UPDATE draft_records
                SET status = 'REJECTED', reviewed_by = :actor_id, reviewed_at = now()
                WHERE id = :id
                """
            ),
            {"id": draft_id, "actor_id": actor_id},
        )
        conn.execute(
            text(
                """
                INSERT INTO audit_events (entity_type, entity_id, actor_id, action, before_json, after_json)
                VALUES ('draft_record', :id, :actor_id, 'DRAFT_REJECTED', CAST(:before AS jsonb), CAST(:after AS jsonb))
                """
            ),
            {
                "id": draft_id,
                "actor_id": actor_id,
                "before": json.dumps(serialize_value(current["payload_json"])),
                "after": json.dumps({"reason": reason}),
            },
        )
    return {"draft_id": draft_id, "status": "REJECTED", "reason": reason}


def count_approved_records() -> int:
    with get_engine().connect() as conn:
        return int(conn.execute(text("SELECT COUNT(*) FROM approved_records")).scalar_one())


def get_dashboard_stats() -> Dict[str, Any]:
    with get_engine().connect() as conn:
        by_status = conn.execute(
            text("SELECT status, COUNT(*) AS cnt FROM draft_records WHERE is_eval = FALSE GROUP BY status")
        ).mappings().all()
        by_dept = conn.execute(
            text("SELECT department, COUNT(*) AS cnt FROM draft_records WHERE is_eval = FALSE GROUP BY department")
        ).mappings().all()
        approved_total = int(conn.execute(text("SELECT COUNT(*) FROM approved_records")).scalar_one())
        messages_total = int(conn.execute(text("SELECT COUNT(*) FROM inbox_messages WHERE is_eval = FALSE")).scalar_one())
        flagged_total = int(
            conn.execute(
                text("SELECT COUNT(*) FROM inbox_messages WHERE is_eval = FALSE AND injection_flagged = TRUE")
            ).scalar_one()
        )
    return {
        "messages_total": messages_total,
        "approved_records_total": approved_total,
        "injection_flagged_total": flagged_total,
        "by_status": {r["status"]: int(r["cnt"]) for r in by_status},
        "by_department": {r["department"]: int(r["cnt"]) for r in by_dept},
    }