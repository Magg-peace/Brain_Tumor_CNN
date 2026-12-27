"""One-time migration from the local SQLite database to Supabase."""

import json
import os
import sqlite3
import sys
from pathlib import Path

ROOT = Path(__file__).resolve().parent
sys.path.insert(0, str(ROOT))

from store import SupabaseStore, load_env

load_env(ROOT / ".env")

url = os.environ.get("SUPABASE_URL", "").rstrip("/")
key = os.environ.get("SUPABASE_SERVICE_ROLE_KEY", "")
if not url or not key:
    raise SystemExit("Supabase configuration is missing.")

sqlite_path = ROOT / "instance" / "neurovision.sqlite3"
if not sqlite_path.is_file():
    raise SystemExit("Local SQLite database was not found.")

sqlite_db = sqlite3.connect(sqlite_path)
sqlite_db.row_factory = sqlite3.Row
supabase_db = SupabaseStore(url, key)
supabase_db.prepare()

user_map = {}
existing_users = supabase_db._request("GET", "users", "select=id,email")[0]
existing_by_email = {row["email"]: row["id"] for row in existing_users}

for user in sqlite_db.execute("SELECT * FROM users"):
    old_id = user["id"]
    new_id = existing_by_email.get(user["email"])
    if new_id is None:
        rows, _ = supabase_db._request(
            "POST",
            "users",
            body={
                "name": user["name"],
                "email": user["email"],
                "password": user["password"],
                "role": user["role"],
                "created": user["created"],
            },
            prefer="return=representation",
        )
        new_id = rows[0]["id"]
    user_map[old_id] = new_id

for session in sqlite_db.execute("SELECT * FROM sessions"):
    if session["user_id"] in user_map:
        supabase_db._request(
            "POST", "sessions",
            body={"token": session["token"], "user_id": user_map[session["user_id"]], "expires": session["expires"]},
            prefer="return=minimal",
        )

for event in sqlite_db.execute("SELECT * FROM login_events"):
    old_user_id = event["user_id"]
    supabase_db._request(
        "POST", "login_events",
        body={
            "user_id": user_map.get(old_user_id) if old_user_id is not None else None,
            "origin": event["origin"],
            "event": event["event"],
            "created": event["created"],
        },
        prefer="return=minimal",
    )

for reset in sqlite_db.execute("SELECT * FROM password_resets"):
    if reset["user_id"] in user_map:
        supabase_db._request(
            "POST", "password_resets",
            body={"token": reset["token"], "user_id": user_map[reset["user_id"]], "expires": reset["expires"]},
            prefer="return=minimal",
        )

for study in sqlite_db.execute("SELECT * FROM studies"):
    if study["user_id"] in user_map:
        supabase_db._request(
            "POST", "studies",
            body={
                "user_id": user_map[study["user_id"]],
                "title": study["title"],
                "source": study["source"],
                "result": json.loads(study["result"]),
                "created": study["created"],
            },
            prefer="return=minimal",
        )

print("Migrated users:", len(user_map))
print("Migration completed.")
