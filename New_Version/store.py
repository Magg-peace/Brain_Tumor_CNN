"""Account and report storage. Supabase when configured, otherwise local SQLite."""
import json
import os
import sqlite3
import urllib.error
import urllib.request
from pathlib import Path
from urllib.parse import quote


class AccountExists(Exception):
    pass


class StoreError(Exception):
    pass


def load_env(path):
    file = Path(path)
    if not file.is_file():
        return
    for line in file.read_text(encoding="utf-8").splitlines():
        line = line.strip()
        if not line or line.startswith("#") or "=" not in line:
            continue
        key, value = line.split("=", 1)
        os.environ.setdefault(key.strip(), value.strip().strip('"').strip("'"))


def open_store(data_dir):
    url = os.environ.get("SUPABASE_URL", "").rstrip("/")
    key = os.environ.get("SUPABASE_SERVICE_ROLE_KEY", "")
    if url and key:
        return SupabaseStore(url, key)
    return SqliteStore(Path(data_dir) / "neurovision.sqlite3")


def _result(value):
    if isinstance(value, str):
        return json.loads(value)
    return value


def _study_columns(title, result):
    data = _result(result) or {}
    agreement = data.get("agreement") or {}
    input_info = data.get("input") or {}
    score = data.get("score")
    return {
        "image_name": data.get("image_name") or title,
        "predicted_tumor": data.get("label"),
        "confidence": round(float(score) * 100, 1) if isinstance(score, (int, float)) else None,
        "modality": input_info.get("modality"),
        "agreement_dice": agreement.get("dice"),
        "agreement_iou": agreement.get("iou"),
    }


STUDY_EXTRA_COLUMNS = (
    ("image_name", "TEXT"),
    ("predicted_tumor", "TEXT"),
    ("confidence", "REAL"),
    ("modality", "TEXT"),
    ("agreement_dice", "REAL"),
    ("agreement_iou", "REAL"),
)


class SqliteStore:
    def __init__(self, path):
        self.conn = sqlite3.connect(path, timeout=10)
        self.conn.row_factory = sqlite3.Row
        self.conn.execute("PRAGMA foreign_keys = ON")

    def prepare(self):
        self.conn.executescript("""
            PRAGMA journal_mode = WAL;
            CREATE TABLE IF NOT EXISTS users (
                id INTEGER PRIMARY KEY, name TEXT NOT NULL, email TEXT NOT NULL UNIQUE,
                password TEXT NOT NULL, role TEXT NOT NULL, created INTEGER NOT NULL
            );
            CREATE TABLE IF NOT EXISTS sessions (
                token TEXT PRIMARY KEY, user_id INTEGER NOT NULL REFERENCES users(id),
                expires INTEGER NOT NULL
            );
            CREATE TABLE IF NOT EXISTS login_events (
                id INTEGER PRIMARY KEY, user_id INTEGER REFERENCES users(id),
                origin TEXT NOT NULL, event TEXT NOT NULL, created INTEGER NOT NULL
            );
            CREATE INDEX IF NOT EXISTS login_origin ON login_events(origin, created);
            CREATE INDEX IF NOT EXISTS login_user ON login_events(user_id, created);
            CREATE TABLE IF NOT EXISTS password_resets (
                token TEXT PRIMARY KEY, user_id INTEGER NOT NULL REFERENCES users(id),
                expires INTEGER NOT NULL
            );
            CREATE TABLE IF NOT EXISTS studies (
                id INTEGER PRIMARY KEY, user_id INTEGER NOT NULL REFERENCES users(id),
                title TEXT NOT NULL, source TEXT NOT NULL,
                image_name TEXT, predicted_tumor TEXT, confidence REAL,
                modality TEXT, agreement_dice REAL, agreement_iou REAL,
                result TEXT NOT NULL, created INTEGER NOT NULL
            );
            CREATE INDEX IF NOT EXISTS studies_user ON studies(user_id, id);
        """)
        existing = {row[1] for row in self.conn.execute("PRAGMA table_info(studies)")}
        for name, col_type in STUDY_EXTRA_COLUMNS:
            if name not in existing:
                self.conn.execute(f"ALTER TABLE studies ADD COLUMN {name} {col_type}")
        self.conn.commit()

    def close(self):
        self.conn.close()

    def commit(self):
        self.conn.commit()

    def rollback(self):
        self.conn.rollback()

    def _one(self, sql, params=()):
        row = self.conn.execute(sql, params).fetchone()
        return dict(row) if row else None

    def user_by_email(self, email):
        return self._one("SELECT * FROM users WHERE email = ?", (email,))

    def user_by_id(self, user_id):
        return self._one("SELECT * FROM users WHERE id = ?", (user_id,))

    def insert_user(self, name, email, password_hash, role, created):
        try:
            cursor = self.conn.execute(
                "INSERT INTO users (name, email, password, role, created) VALUES (?, ?, ?, ?, ?)",
                (name, email, password_hash, role, created),
            )
        except sqlite3.IntegrityError as exc:
            raise AccountExists() from exc
        return self.user_by_id(cursor.lastrowid)

    def update_role(self, user_id, role):
        self.conn.execute("UPDATE users SET role = ? WHERE id = ?", (role, user_id))

    def update_password(self, user_id, password_hash):
        self.conn.execute("UPDATE users SET password = ? WHERE id = ?", (password_hash, user_id))

    def user_for_session(self, token, current):
        return self._one(
            "SELECT users.* FROM users JOIN sessions ON sessions.user_id = users.id "
            "WHERE sessions.token = ? AND sessions.expires > ?",
            (token, current),
        )

    def delete_sessions(self, current, token):
        self.conn.execute("DELETE FROM sessions WHERE expires <= ? OR token = ?", (current, token))

    def delete_session(self, token):
        self.conn.execute("DELETE FROM sessions WHERE token = ?", (token,))

    def delete_user_sessions(self, user_id):
        self.conn.execute("DELETE FROM sessions WHERE user_id = ?", (user_id,))

    def insert_session(self, token, user_id, expires):
        self.conn.execute("INSERT INTO sessions VALUES (?, ?, ?)", (token, user_id, expires))

    def record_event(self, user_id, origin, event, created):
        self.conn.execute(
            "INSERT INTO login_events (user_id, origin, event, created) VALUES (?, ?, ?, ?)",
            (user_id, origin, event, created),
        )

    def count_events(self, origin, since, events):
        marks = ",".join("?" for _ in events)
        return self.conn.execute(
            f"SELECT COUNT(*) FROM login_events WHERE origin = ? AND created > ? AND event IN ({marks})",
            (origin, since, *events),
        ).fetchone()[0]

    def clear_resets(self, user_id, current):
        self.conn.execute(
            "DELETE FROM password_resets WHERE expires <= ? OR user_id = ?", (current, user_id)
        )

    def insert_reset(self, token, user_id, expires):
        self.conn.execute("INSERT INTO password_resets VALUES (?, ?, ?)", (token, user_id, expires))

    def consume_reset(self, token, current):
        row = self.conn.execute(
            "DELETE FROM password_resets WHERE token = ? AND expires > ? RETURNING user_id",
            (token, current),
        ).fetchone()
        return row["user_id"] if row else None

    def delete_reset(self, token):
        self.conn.execute("DELETE FROM password_resets WHERE token = ?", (token,))

    def insert_study(self, user_id, title, source, result, created):
        cols = _study_columns(title, result)
        cursor = self.conn.execute(
            "INSERT INTO studies (user_id, title, source, image_name, predicted_tumor, confidence, "
            "modality, agreement_dice, agreement_iou, result, created) "
            "VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)",
            (
                user_id, title, source,
                cols["image_name"], cols["predicted_tumor"], cols["confidence"],
                cols["modality"], cols["agreement_dice"], cols["agreement_iou"],
                json.dumps(result), created,
            ),
        )
        return {
            "id": cursor.lastrowid, "title": title, "source": source,
            **cols, "result": result, "created": created,
        }

    def list_studies(self, user_id):
        rows = self.conn.execute(
            "SELECT id, title, source, result, created FROM studies WHERE user_id = ? ORDER BY id DESC",
            (user_id,),
        ).fetchall()
        return [{**dict(row), "result": _result(row["result"])} for row in rows]

    def get_study(self, study_id, user_id):
        row = self._one(
            "SELECT id, title, source, result, created FROM studies WHERE id = ? AND user_id = ?",
            (study_id, user_id),
        )
        if row:
            row["result"] = _result(row["result"])
        return row

    def list_activity(self, user_id):
        rows = self.conn.execute(
            "SELECT event, created FROM login_events WHERE user_id = ? ORDER BY id DESC LIMIT 50",
            (user_id,),
        ).fetchall()
        return [dict(row) for row in rows]


def _quoted(value):
    return quote(str(value), safe="")


class SupabaseStore:
    """PostgREST client. The service-role key stays on the server and bypasses row-level security."""

    def __init__(self, url, key):
        self.url = url
        self.key = key

    def prepare(self):
        self._request("GET", "users", "select=id&limit=1")

    def close(self):
        return None

    def commit(self):
        return None

    def rollback(self):
        return None

    def _request(self, method, table, query="", body=None, prefer=None, headers=None):
        url = f"{self.url}/rest/v1/{table}"
        if query:
            url = f"{url}?{query}"
        data = None if body is None else json.dumps(body).encode()
        request_headers = {
            "apikey": self.key,
            "Authorization": f"Bearer {self.key}",
            "Content-Type": "application/json",
        }
        if prefer:
            request_headers["Prefer"] = prefer
        if headers:
            request_headers.update(headers)
        req = urllib.request.Request(url, data=data, headers=request_headers, method=method)
        try:
            with urllib.request.urlopen(req, timeout=20) as response:
                raw = response.read()
                payload = json.loads(raw) if raw else None
                return payload, response.headers
        except urllib.error.HTTPError as exc:
            raw = exc.read()
            try:
                payload = json.loads(raw) if raw else {}
            except json.JSONDecodeError:
                payload = {"message": raw.decode("utf-8", errors="replace")}
            error = StoreError(payload.get("message") or f"Supabase request failed ({exc.code})")
            error.status = exc.code
            error.code = payload.get("code")
            raise error from exc
        except urllib.error.URLError as exc:
            raise StoreError("Could not reach Supabase.") from exc

    def _first(self, rows):
        return rows[0] if rows else None

    def user_by_email(self, email):
        rows, _ = self._request("GET", "users", f"select=*&email=eq.{_quoted(email)}&limit=1")
        return self._first(rows)

    def user_by_id(self, user_id):
        rows, _ = self._request("GET", "users", f"select=*&id=eq.{int(user_id)}&limit=1")
        return self._first(rows)

    def insert_user(self, name, email, password_hash, role, created):
        try:
            rows, _ = self._request(
                "POST", "users",
                body={"name": name, "email": email, "password": password_hash, "role": role, "created": created},
                prefer="return=representation",
            )
        except StoreError as exc:
            if getattr(exc, "status", None) == 409 or getattr(exc, "code", None) == "23505":
                raise AccountExists() from exc
            raise
        return rows[0]

    def update_role(self, user_id, role):
        self._request("PATCH", "users", f"id=eq.{int(user_id)}", {"role": role})

    def update_password(self, user_id, password_hash):
        self._request("PATCH", "users", f"id=eq.{int(user_id)}", {"password": password_hash})

    def user_for_session(self, token, current):
        rows, _ = self._request(
            "GET", "sessions",
            f"select=user_id&token=eq.{_quoted(token)}&expires=gt.{int(current)}&limit=1",
        )
        session = self._first(rows)
        return self.user_by_id(session["user_id"]) if session else None

    def delete_sessions(self, current, token):
        self._request(
            "DELETE", "sessions",
            f"or=(expires.lte.{int(current)},token.eq.{_quoted(token)})",
        )

    def delete_session(self, token):
        self._request("DELETE", "sessions", f"token=eq.{_quoted(token)}")

    def delete_user_sessions(self, user_id):
        self._request("DELETE", "sessions", f"user_id=eq.{int(user_id)}")

    def insert_session(self, token, user_id, expires):
        self._request(
            "POST", "sessions",
            body={"token": token, "user_id": user_id, "expires": expires},
            prefer="return=minimal",
        )

    def record_event(self, user_id, origin, event, created):
        self._request(
            "POST", "login_events",
            body={"user_id": user_id, "origin": origin, "event": event, "created": created},
            prefer="return=minimal",
        )

    def count_events(self, origin, since, events):
        listed = ",".join(f"%22{_quoted(event)}%22" for event in events)
        _, headers = self._request(
            "GET", "login_events",
            f"select=id&origin=eq.{_quoted(origin)}&created=gt.{int(since)}&event=in.({listed})",
            prefer="count=exact",
            headers={"Range": "0-0"},
        )
        total = (headers.get("Content-Range") or "").rsplit("/", 1)[-1]
        return int(total) if total.isdigit() else 0

    def clear_resets(self, user_id, current):
        self._request(
            "DELETE", "password_resets",
            f"or=(expires.lte.{int(current)},user_id.eq.{int(user_id)})",
        )

    def insert_reset(self, token, user_id, expires):
        self._request(
            "POST", "password_resets",
            body={"token": token, "user_id": user_id, "expires": expires},
            prefer="return=minimal",
        )

    def consume_reset(self, token, current):
        rows, _ = self._request(
            "DELETE", "password_resets",
            f"token=eq.{_quoted(token)}&expires=gt.{int(current)}",
            prefer="return=representation",
        )
        row = self._first(rows)
        return row["user_id"] if row else None

    def delete_reset(self, token):
        self._request("DELETE", "password_resets", f"token=eq.{_quoted(token)}")

    def insert_study(self, user_id, title, source, result, created):
        base = {
            "user_id": user_id, "title": title, "source": source,
            "result": result, "created": created,
        }
        cols = _study_columns(title, result)
        try:
            rows, _ = self._request(
                "POST", "studies",
                body={**base, **cols},
                prefer="return=representation",
            )
        except StoreError as exc:
            if getattr(exc, "code", None) in {"PGRST204", "42703"}:
                rows, _ = self._request(
                    "POST", "studies",
                    body=base,
                    prefer="return=representation",
                )
            else:
                raise
        row = rows[0]
        row["result"] = _result(row["result"])
        return {key: row[key] for key in ("id", "title", "source", "result", "created")}

    def list_studies(self, user_id):
        rows, _ = self._request(
            "GET", "studies",
            f"select=id,title,source,result,created&user_id=eq.{int(user_id)}&order=id.desc",
        )
        return [{**row, "result": _result(row["result"])} for row in rows]

    def get_study(self, study_id, user_id):
        rows, _ = self._request(
            "GET", "studies",
            "select=id,title,source,result,created"
            f"&id=eq.{int(study_id)}&user_id=eq.{int(user_id)}&limit=1",
        )
        row = self._first(rows)
        if row:
            row["result"] = _result(row["result"])
        return row

    def list_activity(self, user_id):
        rows, _ = self._request(
            "GET", "login_events",
            f"select=event,created&user_id=eq.{int(user_id)}&order=id.desc&limit=50",
        )
        return rows
