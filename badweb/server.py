#!/usr/bin/env python3
"""Small same-origin SMASH CLUB server (Python standard library only)."""
from __future__ import annotations

import argparse
import hashlib
import hmac
import json
import os
import re
import secrets
import sqlite3
import sys
import time
import urllib.error
import urllib.request
from datetime import date, datetime, timedelta, timezone
from http import HTTPStatus
from http.cookies import SimpleCookie
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
from pathlib import Path
from typing import Any
from urllib.parse import unquote, urlparse

try:
    import psycopg
except ImportError:
    psycopg = None


ROOT = Path(__file__).resolve().parent
DB_PATH = Path(os.environ.get("SMASH_DB", ROOT / "smashclub.sqlite3"))
DATABASE_URL = os.environ.get("DATABASE_URL")
GOOGLE_APPS_SCRIPT_URL = os.environ.get("GOOGLE_APPS_SCRIPT_URL", "").strip()
ORGANIZER_REQUEST_TOKEN = os.environ.get("ORGANIZER_REQUEST_TOKEN", "")
PASSWORD_ROUNDS = 310_000
SESSION_DAYS = 7
MAX_BODY = 16_384
ALLOWED_FILES = {
    "bad.html", "groups.html", "checkin.html", "create.html",
    "organizer.html", "profile.html", "how.html", "bad.css", "bad.js", "shuttlecock.svg",
}
LEVELS = {"BG", "N", "S-", "S", "S+", "P-", "P+"}
LEVEL_SCORE = {level: score for score, level in enumerate(("BG", "N", "S-", "S", "S+", "P-", "P+"))}
LEGACY_LEVELS = {"มือใหม่": "BG", "ทั่วไป": "S", "จริงจัง": "P-", "NB": "BG"}
WEEKDAYS = ["จันทร์", "อังคาร", "พุธ", "พฤหัสบดี", "ศุกร์", "เสาร์", "อาทิตย์"]
LOGIN_FAILURES: dict[str, list[float]] = {}


class ClosingConnection(sqlite3.Connection):
    def __exit__(self, exc_type, exc_value, traceback):
        try:
            return super().__exit__(exc_type, exc_value, traceback)
        finally:
            self.close()


class PostgresRow(dict):
    def __getitem__(self, key: str | int) -> Any:
        if isinstance(key, int):
            return tuple(self.values())[key]
        return super().__getitem__(key)


class PostgresConnection:
    def __init__(self, connection: Any):
        self._connection = connection

    def __enter__(self) -> PostgresConnection:
        return self

    def __exit__(self, exc_type, exc_value, traceback) -> bool:
        try:
            return self._connection.__exit__(exc_type, exc_value, traceback)
        finally:
            self._connection.close()

    def execute(self, query: str, parameters: tuple = ()):
        query = query.replace("?", "%s")
        query = re.sub(r'(?<!")\bposition\b(?!")', '"position"', query, flags=re.IGNORECASE)
        query = query.replace("BEGIN IMMEDIATE", "BEGIN")
        try:
            return self._connection.execute(query, parameters)
        except psycopg.IntegrityError as exc:
            raise sqlite3.IntegrityError(str(exc)) from exc

    def executescript(self, script: str) -> None:
        for statement in script.split(";"):
            if statement.strip():
                self.execute(statement)

    def commit(self) -> None:
        self._connection.commit()


class APIError(Exception):
    def __init__(self, status: int, message: str):
        self.status = status
        self.message = message


def connect_db() -> sqlite3.Connection | PostgresConnection:
    if DATABASE_URL:
        if psycopg is None:
            raise RuntimeError("DATABASE_URL requires psycopg; install requirements.txt")

        def row_factory(cursor):
            if cursor.description is None:
                return None
            columns = [column.name for column in cursor.description]
            return lambda values: PostgresRow(zip(columns, values))

        return PostgresConnection(psycopg.connect(DATABASE_URL, row_factory=row_factory))
    if os.environ.get("RENDER"):
        raise RuntimeError("DATABASE_URL must be configured on Render to preserve application data")

    DB_PATH.parent.mkdir(parents=True, exist_ok=True)
    db = sqlite3.connect(DB_PATH, timeout=30, factory=ClosingConnection)
    db.row_factory = sqlite3.Row
    db.execute("PRAGMA busy_timeout=30000")
    db.execute("PRAGMA foreign_keys=ON")
    return db


def quarantine_corrupt_database() -> None:
    """Keep a damaged database and its journal files, then allow a fresh DB to be created."""
    if not DB_PATH.exists() or DB_PATH.stat().st_size == 0:
        return

    try:
        check = sqlite3.connect(DB_PATH, timeout=5)
        try:
            result = check.execute("PRAGMA integrity_check").fetchone()
            if result and result[0] == "ok":
                return
        finally:
            check.close()
    except sqlite3.DatabaseError:
        pass

    stamp = datetime.now().strftime("%Y%m%d-%H%M%S")
    backup = DB_PATH.with_name(f"{DB_PATH.name}.corrupt-{stamp}")
    suffix = 1
    while backup.exists():
        backup = DB_PATH.with_name(f"{DB_PATH.name}.corrupt-{stamp}-{suffix}")
        suffix += 1

    # Keep all SQLite files together so an old WAL cannot be applied to a new DB.
    for source in (DB_PATH, Path(f"{DB_PATH}-wal"), Path(f"{DB_PATH}-shm"), Path(f"{DB_PATH}-journal")):
        if source.exists():
            target = backup if source == DB_PATH else Path(f"{backup}{source.name[len(DB_PATH.name):]}")
            source.replace(target)
    print(f"Database was damaged; preserved it at {backup}", file=sys.stderr)


def initialize_db() -> None:
    if DATABASE_URL:
        initialize_postgres_db()
        return

    quarantine_corrupt_database()
    with connect_db() as db:
        db.execute("PRAGMA journal_mode=WAL")
        db.executescript("""
          CREATE TABLE IF NOT EXISTS users (
            id TEXT PRIMARY KEY,
            username TEXT NOT NULL UNIQUE COLLATE NOCASE,
            display_name TEXT NOT NULL UNIQUE COLLATE NOCASE,
            password_salt BLOB NOT NULL,
            password_hash BLOB NOT NULL,
            level TEXT NOT NULL DEFAULT 'BG',
            role TEXT NOT NULL DEFAULT 'player' CHECK(role IN ('player','organizer')),
            created_at TEXT NOT NULL
          );
          CREATE TABLE IF NOT EXISTS organizer_requests (
            user_id TEXT PRIMARY KEY REFERENCES users(id) ON DELETE CASCADE,
            created_at TEXT NOT NULL
          );
          CREATE TABLE IF NOT EXISTS auth_sessions (
            token_hash BLOB PRIMARY KEY,
            csrf_hash BLOB NOT NULL,
            user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
            expires_at INTEGER NOT NULL
          );
          CREATE INDEX IF NOT EXISTS auth_sessions_expiry ON auth_sessions(expires_at);
          CREATE TABLE IF NOT EXISTS events (
            id TEXT PRIMARY KEY,
            title TEXT NOT NULL,
            venue TEXT NOT NULL,
            level TEXT NOT NULL,
            event_date TEXT NOT NULL,
            event_days TEXT NOT NULL DEFAULT '[]',
            event_time TEXT NOT NULL,
            fee INTEGER NOT NULL,
            capacity INTEGER NOT NULL,
            owner_id TEXT NOT NULL REFERENCES users(id),
            next_queue_no INTEGER NOT NULL DEFAULT 1,
            games_finished INTEGER NOT NULL DEFAULT 0,
            created_at TEXT NOT NULL
          );
          CREATE TABLE IF NOT EXISTS courts (
            id TEXT PRIMARY KEY,
            event_id TEXT NOT NULL REFERENCES events(id) ON DELETE CASCADE,
            name TEXT NOT NULL COLLATE NOCASE,
            position INTEGER NOT NULL,
            UNIQUE(event_id, name)
          );
          CREATE TABLE IF NOT EXISTS attendees (
            event_id TEXT NOT NULL REFERENCES events(id) ON DELETE CASCADE,
            user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
            checked_in INTEGER NOT NULL DEFAULT 0,
            status TEXT NOT NULL DEFAULT 'waiting' CHECK(status IN ('waiting','assigned','playing')),
            queue_no INTEGER NOT NULL,
            court_id TEXT REFERENCES courts(id) ON DELETE SET NULL,
            team_side TEXT CHECK(team_side IN ('A','B') OR team_side IS NULL),
            event_level TEXT CHECK(event_level IN ('BG','N','S-','S','S+','P-','P+') OR event_level IS NULL),
            games_played INTEGER NOT NULL DEFAULT 0,
            PRIMARY KEY(event_id, user_id)
          );
          CREATE INDEX IF NOT EXISTS attendees_queue ON attendees(event_id, status, checked_in, queue_no);
          CREATE TABLE IF NOT EXISTS guest_attendees (
            id TEXT PRIMARY KEY,
            event_id TEXT NOT NULL REFERENCES events(id) ON DELETE CASCADE,
            display_name TEXT NOT NULL COLLATE NOCASE,
            level TEXT NOT NULL DEFAULT 'BG',
            checked_in INTEGER NOT NULL DEFAULT 1,
            status TEXT NOT NULL DEFAULT 'waiting' CHECK(status IN ('waiting','assigned','playing')),
            queue_no INTEGER NOT NULL,
            court_id TEXT REFERENCES courts(id) ON DELETE SET NULL,
            team_side TEXT CHECK(team_side IN ('A','B') OR team_side IS NULL),
            games_played INTEGER NOT NULL DEFAULT 0,
            created_by TEXT NOT NULL REFERENCES users(id),
            UNIQUE(event_id,display_name)
          );
          CREATE INDEX IF NOT EXISTS guests_queue ON guest_attendees(event_id,status,checked_in,queue_no);
        """)
        event_columns = {row["name"] for row in db.execute("PRAGMA table_info(events)").fetchall()}
        if "event_days" not in event_columns:
            db.execute("ALTER TABLE events ADD COLUMN event_days TEXT NOT NULL DEFAULT '[]'")
        attendee_columns = {row["name"] for row in db.execute("PRAGMA table_info(attendees)").fetchall()}
        if "team_side" not in attendee_columns:
            db.execute("ALTER TABLE attendees ADD COLUMN team_side TEXT CHECK(team_side IN ('A','B') OR team_side IS NULL)")
        if "event_level" not in attendee_columns:
            db.execute("ALTER TABLE attendees ADD COLUMN event_level TEXT CHECK(event_level IN ('BG','N','S-','S','S+','P-','P+') OR event_level IS NULL)")
        for old_level, new_level in LEGACY_LEVELS.items():
            db.execute("UPDATE users SET level=? WHERE level=?", (new_level, old_level))
            db.execute("UPDATE events SET level=? WHERE level=?", (new_level, old_level))
        active_courts = db.execute("""
          SELECT DISTINCT event_id,court_id FROM attendees
          WHERE status='playing' AND court_id IS NOT NULL AND team_side IS NULL
        """).fetchall()
        for court in active_courts:
            balance_court_teams(db, court["event_id"], court["court_id"])


def initialize_postgres_db() -> None:
    with connect_db() as db:
        db.executescript("""
          CREATE TABLE IF NOT EXISTS users (
            id TEXT PRIMARY KEY,
            username TEXT NOT NULL,
            display_name TEXT NOT NULL,
            password_salt BYTEA NOT NULL,
            password_hash BYTEA NOT NULL,
            level TEXT NOT NULL DEFAULT 'BG',
            role TEXT NOT NULL DEFAULT 'player' CHECK(role IN ('player','organizer')),
            created_at TEXT NOT NULL
          );
          CREATE TABLE IF NOT EXISTS organizer_requests (
            user_id TEXT PRIMARY KEY REFERENCES users(id) ON DELETE CASCADE,
            created_at TEXT NOT NULL
          );
          CREATE UNIQUE INDEX IF NOT EXISTS users_username_lower ON users(lower(username));
          CREATE UNIQUE INDEX IF NOT EXISTS users_display_name_lower ON users(lower(display_name));
          CREATE TABLE IF NOT EXISTS auth_sessions (
            token_hash BYTEA PRIMARY KEY,
            csrf_hash BYTEA NOT NULL,
            user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
            expires_at BIGINT NOT NULL
          );
          CREATE INDEX IF NOT EXISTS auth_sessions_expiry ON auth_sessions(expires_at);
          CREATE TABLE IF NOT EXISTS events (
            id TEXT PRIMARY KEY,
            title TEXT NOT NULL,
            venue TEXT NOT NULL,
            level TEXT NOT NULL,
            event_date TEXT NOT NULL,
            event_days TEXT NOT NULL DEFAULT '[]',
            event_time TEXT NOT NULL,
            fee INTEGER NOT NULL,
            capacity INTEGER NOT NULL,
            owner_id TEXT NOT NULL REFERENCES users(id),
            next_queue_no INTEGER NOT NULL DEFAULT 1,
            games_finished INTEGER NOT NULL DEFAULT 0,
            created_at TEXT NOT NULL
          );
          CREATE TABLE IF NOT EXISTS courts (
            id TEXT PRIMARY KEY,
            event_id TEXT NOT NULL REFERENCES events(id) ON DELETE CASCADE,
            name TEXT NOT NULL,
            "position" INTEGER NOT NULL,
            UNIQUE(event_id, name)
          );
          CREATE UNIQUE INDEX IF NOT EXISTS courts_event_name_lower ON courts(event_id,lower(name));
          CREATE TABLE IF NOT EXISTS attendees (
            event_id TEXT NOT NULL REFERENCES events(id) ON DELETE CASCADE,
            user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
            checked_in INTEGER NOT NULL DEFAULT 0,
            status TEXT NOT NULL DEFAULT 'waiting' CHECK(status IN ('waiting','assigned','playing')),
            queue_no INTEGER NOT NULL,
            court_id TEXT REFERENCES courts(id) ON DELETE SET NULL,
            team_side TEXT CHECK(team_side IN ('A','B') OR team_side IS NULL),
            event_level TEXT CHECK(event_level IN ('BG','N','S-','S','S+','P-','P+') OR event_level IS NULL),
            games_played INTEGER NOT NULL DEFAULT 0,
            PRIMARY KEY(event_id, user_id)
          );
          CREATE INDEX IF NOT EXISTS attendees_queue ON attendees(event_id, status, checked_in, queue_no);
          CREATE TABLE IF NOT EXISTS guest_attendees (
            id TEXT PRIMARY KEY,
            event_id TEXT NOT NULL REFERENCES events(id) ON DELETE CASCADE,
            display_name TEXT NOT NULL,
            level TEXT NOT NULL DEFAULT 'BG',
            checked_in INTEGER NOT NULL DEFAULT 1,
            status TEXT NOT NULL DEFAULT 'waiting' CHECK(status IN ('waiting','assigned','playing')),
            queue_no INTEGER NOT NULL,
            court_id TEXT REFERENCES courts(id) ON DELETE SET NULL,
            team_side TEXT CHECK(team_side IN ('A','B') OR team_side IS NULL),
            games_played INTEGER NOT NULL DEFAULT 0,
            created_by TEXT NOT NULL REFERENCES users(id)
          );
          CREATE UNIQUE INDEX IF NOT EXISTS guests_event_name_lower
            ON guest_attendees(event_id,lower(display_name));
          CREATE INDEX IF NOT EXISTS guests_queue ON guest_attendees(event_id,status,checked_in,queue_no);
        """)
        event_columns = {
            row["column_name"] for row in db.execute(
                "SELECT column_name FROM information_schema.columns "
                "WHERE table_schema=current_schema() AND table_name='events'"
            ).fetchall()
        }
        if "event_days" not in event_columns:
            db.execute("ALTER TABLE events ADD COLUMN event_days TEXT NOT NULL DEFAULT '[]'")
        attendee_columns = {
            row["column_name"] for row in db.execute(
                "SELECT column_name FROM information_schema.columns "
                "WHERE table_schema=current_schema() AND table_name='attendees'"
            ).fetchall()
        }
        if "team_side" not in attendee_columns:
            db.execute("ALTER TABLE attendees ADD COLUMN team_side TEXT CHECK(team_side IN ('A','B') OR team_side IS NULL)")
        if "event_level" not in attendee_columns:
            db.execute("ALTER TABLE attendees ADD COLUMN event_level TEXT CHECK(event_level IN ('BG','N','S-','S','S+','P-','P+') OR event_level IS NULL)")
        for old_level, new_level in LEGACY_LEVELS.items():
            db.execute("UPDATE users SET level=? WHERE level=?", (new_level, old_level))
            db.execute("UPDATE events SET level=? WHERE level=?", (new_level, old_level))
        active_courts = db.execute("""
          SELECT DISTINCT event_id,court_id FROM attendees
          WHERE status='playing' AND court_id IS NOT NULL AND team_side IS NULL
        """).fetchall()
        for court in active_courts:
            balance_court_teams(db, court["event_id"], court["court_id"])


def now_iso() -> str:
    return datetime.now(timezone.utc).isoformat(timespec="seconds")


def event_player_count(db: sqlite3.Connection, event_id: str) -> int:
    accounts = db.execute("SELECT COUNT(*) FROM attendees WHERE event_id=?", (event_id,)).fetchone()[0]
    guests = db.execute("SELECT COUNT(*) FROM guest_attendees WHERE event_id=?", (event_id,)).fetchone()[0]
    return accounts + guests


def safe_text(value: object, limit: int) -> str:
    if not isinstance(value, str):
        return ""
    return "".join(ch for ch in value if ch >= " " and ch != "\x7f").strip()[:limit]


def password_digest(password: str, salt: bytes) -> bytes:
    return hashlib.pbkdf2_hmac("sha256", password.encode("utf-8"), salt, PASSWORD_ROUNDS)


def public_user(db: sqlite3.Connection, row: sqlite3.Row) -> dict:
    stats = db.execute("""
      SELECT COUNT(*) AS joined,
             COALESCE(SUM(checked_in),0) AS checked,
             COALESCE(SUM(games_played),0) AS games
      FROM attendees WHERE user_id=?
    """, (row["id"],)).fetchone()
    return {
        "id": row["id"], "username": row["username"],
        "displayName": row["display_name"], "level": row["level"],
        "role": row["role"],
        "stats": {"joinedGroups": stats["joined"], "checkedIns": stats["checked"], "gamesPlayed": stats["games"]},
    }


def balance_court_teams(db: sqlite3.Connection, event_id: str, court_id: str) -> None:
    players = db.execute("""
      SELECT a.user_id AS player_id,a.queue_no,COALESCE(a.event_level,u.level) AS level,0 AS is_guest FROM attendees a
      JOIN users u ON u.id=a.user_id
      WHERE a.event_id=? AND a.court_id=? AND a.status='playing'
      UNION ALL
      SELECT 'guest:'||g.id AS player_id,g.queue_no,g.level,1 AS is_guest FROM guest_attendees g
      WHERE g.event_id=? AND g.court_id=? AND g.status='playing'
      ORDER BY queue_no,player_id
    """, (event_id, court_id, event_id, court_id)).fetchall()
    if len(players) != 4:
        return
    pairings = [((0, 1), (2, 3)), ((0, 2), (1, 3)), ((0, 3), (1, 2))]
    def score(team: tuple[int, int]) -> int:
        return sum(LEVEL_SCORE.get(players[index]["level"], 0) for index in team)
    team_a, team_b = min(pairings, key=lambda teams: (abs(score(teams[0]) - score(teams[1])), teams[0]))
    for side, indexes in (("A", team_a), ("B", team_b)):
        for index in indexes:
            player = players[index]
            if player["is_guest"]:
                db.execute("UPDATE guest_attendees SET team_side=? WHERE event_id=? AND id=?", (side, event_id, player["player_id"][6:]))
            else:
                db.execute("UPDATE attendees SET team_side=? WHERE event_id=? AND user_id=?", (side, event_id, player["player_id"]))


class Handler(BaseHTTPRequestHandler):
    server_version = "SMASHClub/1.0"

    def log_message(self, fmt: str, *args: object) -> None:
        # Avoid logging request bodies, credentials, or cookies.
        super().log_message(fmt, *args)

    def end_headers(self) -> None:
        self.send_header("X-Content-Type-Options", "nosniff")
        self.send_header("X-Frame-Options", "DENY")
        self.send_header("Referrer-Policy", "no-referrer")
        self.send_header("Permissions-Policy", "camera=(), microphone=(), geolocation=()")
        self.send_header("Content-Security-Policy", "default-src 'self'; script-src 'self'; style-src 'self' https://fonts.googleapis.com; font-src 'self' https://fonts.gstatic.com; img-src 'self' data:; connect-src 'self'; object-src 'none'; base-uri 'self'; frame-ancestors 'none'; form-action 'self'")
        super().end_headers()

    def json_response(self, status: int, payload: dict, headers: dict[str, str] | list[tuple[str, str]] | None = None) -> None:
        body = json.dumps(payload, ensure_ascii=False, separators=(",", ":")).encode("utf-8")
        self.send_response(status)
        self.send_header("Content-Type", "application/json; charset=utf-8")
        self.send_header("Content-Length", str(len(body)))
        self.send_header("Cache-Control", "no-store")
        if headers:
            items = headers.items() if isinstance(headers, dict) else headers
            for name, value in items:
                self.send_header(name, value)
        self.end_headers()
        self.wfile.write(body)

    def read_json(self) -> dict:
        try:
            size = int(self.headers.get("Content-Length", "0"))
        except ValueError:
            raise APIError(400, "คำขอไม่ถูกต้อง")
        if size < 1 or size > MAX_BODY:
            raise APIError(413, "ข้อมูลคำขอใหญ่เกินกำหนด")
        try:
            value = json.loads(self.rfile.read(size).decode("utf-8"))
        except (UnicodeDecodeError, json.JSONDecodeError):
            raise APIError(400, "รูปแบบข้อมูลไม่ถูกต้อง")
        if not isinstance(value, dict):
            raise APIError(400, "รูปแบบข้อมูลไม่ถูกต้อง")
        return value

    def cookies(self) -> SimpleCookie:
        jar = SimpleCookie()
        try:
            jar.load(self.headers.get("Cookie", ""))
        except Exception:
            pass
        return jar

    def secure_request(self) -> bool:
        return self.headers.get("X-Forwarded-Proto", "").lower() == "https"

    def set_auth_cookies(self, token: str, csrf: str) -> list[tuple[str, str]]:
        secure = "; Secure" if self.secure_request() else ""
        expires = datetime.now(timezone.utc) + timedelta(days=SESSION_DAYS)
        common = f"Path=/; SameSite=Strict; Expires={expires.strftime('%a, %d %b %Y %H:%M:%S GMT')}{secure}"
        return [
            ("Set-Cookie", f"smash_session={token}; HttpOnly; {common}"),
            ("Set-Cookie", f"smash_csrf={csrf}; {common}"),
        ]

    def clear_auth_cookies(self) -> None:
        secure = "; Secure" if self.secure_request() else ""
        self.send_header("Set-Cookie", f"smash_session=; Path=/; Max-Age=0; HttpOnly; SameSite=Strict{secure}")
        self.send_header("Set-Cookie", f"smash_csrf=; Path=/; Max-Age=0; SameSite=Strict{secure}")

    def check_origin(self) -> None:
        origin = self.headers.get("Origin")
        host = self.headers.get("Host", "")
        expected_scheme = "https" if self.secure_request() else "http"
        if not origin or origin != f"{expected_scheme}://{host}":
            raise APIError(403, "คำขอมาจากแหล่งที่ไม่อนุญาต")

    def current_user(self, db: sqlite3.Connection, require_csrf: bool = False) -> sqlite3.Row:
        jar = self.cookies()
        token = jar.get("smash_session").value if jar.get("smash_session") else ""
        if not token or len(token) > 200:
            raise APIError(401, "กรุณาเข้าสู่ระบบ")
        row = db.execute("""
          SELECT u.*, s.csrf_hash, s.expires_at FROM auth_sessions s
          JOIN users u ON u.id=s.user_id WHERE s.token_hash=?
        """, (hashlib.sha256(token.encode()).digest(),)).fetchone()
        if not row or row["expires_at"] < int(time.time()):
            raise APIError(401, "เซสชันหมดอายุ กรุณาเข้าสู่ระบบใหม่")
        if require_csrf:
            csrf_cookie = jar.get("smash_csrf").value if jar.get("smash_csrf") else ""
            csrf_header = self.headers.get("X-CSRF-Token", "")
            if not csrf_cookie or not csrf_header or not hmac.compare_digest(csrf_cookie, csrf_header):
                raise APIError(403, "โทเคนความปลอดภัยไม่ถูกต้อง")
            expected = hashlib.sha256(csrf_cookie.encode()).digest()
            if not hmac.compare_digest(row["csrf_hash"], expected):
                raise APIError(403, "โทเคนความปลอดภัยไม่ถูกต้อง")
        return row

    def create_session(self, db: sqlite3.Connection, user_id: str) -> tuple[str, str]:
        token, csrf = secrets.token_urlsafe(32), secrets.token_urlsafe(24)
        db.execute("DELETE FROM auth_sessions WHERE expires_at < ?", (int(time.time()),))
        db.execute("INSERT INTO auth_sessions(token_hash,csrf_hash,user_id,expires_at) VALUES(?,?,?,?)", (
            hashlib.sha256(token.encode()).digest(), hashlib.sha256(csrf.encode()).digest(),
            user_id, int(time.time()) + SESSION_DAYS * 86400,
        ))
        return token, csrf

    def get_event(self, db: sqlite3.Connection, event_id: str) -> sqlite3.Row:
        row = db.execute("SELECT * FROM events WHERE id=?", (event_id,)).fetchone()
        if not row:
            raise APIError(404, "ไม่พบก๊วนนี้")
        return row

    def can_manage(self, db: sqlite3.Connection, event: sqlite3.Row, user: sqlite3.Row) -> bool:
        return user["role"] == "organizer" or event["owner_id"] == user["id"]

    def event_json(self, db: sqlite3.Connection, event: sqlite3.Row, include_skill: bool = False) -> dict:
        courts = db.execute("SELECT id,name FROM courts WHERE event_id=? ORDER BY position", (event["id"],)).fetchall()
        attendees = db.execute("""
          SELECT a.user_id,a.checked_in,a.status,a.queue_no,a.court_id,a.team_side,u.display_name,COALESCE(a.event_level,u.level) AS level
          FROM attendees a JOIN users u ON u.id=a.user_id
          WHERE a.event_id=? ORDER BY a.queue_no
        """, (event["id"],)).fetchall()
        guests = db.execute("""SELECT id,display_name,level,checked_in,status,queue_no,court_id,team_side
          FROM guest_attendees WHERE event_id=? ORDER BY queue_no""", (event["id"],)).fetchall()
        players = [{
            "id": row["user_id"], "name": row["display_name"],
            "status": row["status"], "queueNo": row["queue_no"],
            "courtId": row["court_id"], "checkedIn": bool(row["checked_in"]),
            "teamSide": row["team_side"],
            **({"level": row["level"]} if include_skill else {}),
        } for row in attendees]
        players.extend({
            "id": "guest:" + row["id"], "name": row["display_name"], "status": row["status"],
            "queueNo": row["queue_no"], "courtId": row["court_id"], "checkedIn": bool(row["checked_in"]),
            "teamSide": row["team_side"], "isGuest": True,
            **({"level": row["level"]} if include_skill else {}),
        } for row in guests)
        players.sort(key=lambda item: item["queueNo"])
        court_data = []
        for court in courts:
            player_ids = [row["id"] for row in players if row["courtId"] == court["id"]]
            court_data.append({"id": court["id"], "name": court["name"], "playerIds": player_ids})
        try:
            days = json.loads(event["event_days"] or "[]")
        except (KeyError, TypeError, json.JSONDecodeError):
            days = []
        if not days:
            try:
                days = [WEEKDAYS[date.fromisoformat(event["event_date"]).weekday()]]
            except (TypeError, ValueError):
                days = []
        return {
            "id": event["id"], "title": event["title"], "venue": event["venue"],
            "level": event["level"], "days": days, "time": event["event_time"],
            "fee": event["fee"], "capacity": event["capacity"], "ownerId": event["owner_id"],
            "courts": court_data, "players": players,
            "nextQueueNo": event["next_queue_no"], "gamesFinished": event["games_finished"],
        }

    def do_GET(self) -> None:
        path = urlparse(self.path).path
        try:
            if path.startswith("/api/"):
                with connect_db() as db:
                    user = self.current_user(db)
                    if path == "/api/organizer-request":
                        request = db.execute(
                            "SELECT created_at FROM organizer_requests WHERE user_id=?",
                            (user["id"],),
                        ).fetchone()
                        status = "approved" if user["role"] == "organizer" else "pending" if request else "none"
                        return self.json_response(200, {"status": status})
                    if path == "/api/me":
                        return self.json_response(200, {"user": public_user(db, user)})
                    if path == "/api/events":
                        rows = db.execute("SELECT * FROM events ORDER BY event_time,created_at").fetchall()
                        events = []
                        for row in rows:
                            event = self.event_json(db, row, include_skill=self.can_manage(db, row, user))
                            events.append(event)
                        return self.json_response(200, {"events": events})
                    raise APIError(404, "ไม่พบข้อมูลนี้")
            self.serve_static(path)
        except APIError as exc:
            self.json_response(exc.status, {"error": exc.message})
        except Exception:
            self.log_error("Unhandled GET error")
            self.json_response(500, {"error": "เกิดข้อผิดพลาดในเซิร์ฟเวอร์"})

    def do_POST(self) -> None:
        path = urlparse(self.path).path
        try:
            self.check_origin()
            data = self.read_json()
            with connect_db() as db:
                if path == "/api/register":
                    return self.register(db, data)
                if path == "/api/login":
                    return self.login(db, data)
                user = self.current_user(db, require_csrf=True)
                db.execute("BEGIN IMMEDIATE")
                if path == "/api/logout":
                    jar = self.cookies()
                    token = jar.get("smash_session").value if jar.get("smash_session") else ""
                    db.execute("DELETE FROM auth_sessions WHERE token_hash=?", (hashlib.sha256(token.encode()).digest(),))
                    db.commit()
                    self.send_response(HTTPStatus.OK)
                    self.clear_auth_cookies()
                    body = b'{"ok":true}'
                    self.send_header("Content-Type", "application/json; charset=utf-8")
                    self.send_header("Content-Length", str(len(body)))
                    self.send_header("Cache-Control", "no-store")
                    self.end_headers()
                    self.wfile.write(body)
                    return
                if path == "/api/organizer-request":
                    return self.submit_organizer_request(db, user)
                if path == "/api/profile":
                    return self.update_profile(db, user, data)
                if path == "/api/events":
                    return self.create_event(db, user, data)
                parts = [unquote(part) for part in path.strip("/").split("/") if part]
                if len(parts) >= 4 and parts[0:2] == ["api", "events"]:
                    event_id = parts[2]
                    action = parts[3:]
                    event = self.get_event(db, event_id)
                    if action == ["delete"]:
                        self.require_manager(db, event, user)
                        return self.delete_event(db, event)
                    if action == ["join"]:
                        return self.join_event(db, user, event)
                    if action == ["checkin"]:
                        return self.checkin_event(db, user, event)
                    if action == ["checkin-player"]:
                        self.require_manager(db, event, user)
                        return self.checkin_player(db, event, data)
                    if action == ["player-level"]:
                        self.require_manager(db, event, user)
                        return self.update_player_level(db, event, data)
                    if action in (["guests"], ["guest"], ["add-guest"]):
                        is_manager = self.can_manage(db, event, user)
                        is_member = db.execute("SELECT 1 FROM attendees WHERE event_id=? AND user_id=?", (event["id"], user["id"])).fetchone()
                        if not is_manager and not is_member:
                            raise APIError(403, "ต้องเข้าร่วมก๊วนก่อนจึงจะเพิ่มชื่อเพื่อนได้")
                        check_in_guest = data.get("checkIn") is True
                        if check_in_guest and not is_manager:
                            raise APIError(403, "มีเพียงผู้จัดที่เช็คอินให้ผู้เล่นได้")
                        return self.add_guest(db, user, event, data, checked_in=check_in_guest)
                    if action == ["courts"]:
                        self.require_manager(db, event, user)
                        return self.add_court(db, event, data)
                    if action == ["assign"]:
                        self.require_manager(db, event, user)
                        return self.assign_player(db, event, data)
                    if action == ["unassign"]:
                        self.require_manager(db, event, user)
                        return self.unassign_player(db, event, data)
                    if action == ["assign-next"]:
                        self.require_manager(db, event, user)
                        return self.assign_next(db, event, data)
                    if action == ["finish"]:
                        self.require_manager(db, event, user)
                        return self.finish_game(db, event, data)
                raise APIError(404, "ไม่พบคำสั่งนี้")
        except APIError as exc:
            self.json_response(exc.status, {"error": exc.message})
        except sqlite3.IntegrityError:
            self.json_response(409, {"error": "ข้อมูลซ้ำหรือเปลี่ยนแปลงแล้ว กรุณาลองใหม่"})
        except Exception:
            self.log_error("Unhandled POST error")
            self.json_response(500, {"error": "เกิดข้อผิดพลาดในเซิร์ฟเวอร์"})

    def register(self, db: sqlite3.Connection, data: dict) -> None:
        username = safe_text(data.get("username"), 24).lower()
        display_name = safe_text(data.get("displayName"), 24)
        password = data.get("password")
        level = data.get("level", "BG")
        if not re.fullmatch(r"[a-z0-9_]{4,24}", username):
            raise APIError(400, "ชื่อบัญชีต้องยาว 4–24 ตัว ใช้ a-z, 0-9 หรือ _")
        if len(display_name) < 2:
            raise APIError(400, "ชื่อที่แสดงต้องมีอย่างน้อย 2 ตัวอักษร")
        if not isinstance(password, str) or not 10 <= len(password) <= 128:
            raise APIError(400, "รหัสผ่านต้องยาว 10–128 ตัวอักษร")
        if not isinstance(level, str) or level not in LEVELS:
            raise APIError(400, "เลือกระดับฝีมือไม่ถูกต้อง")
        salt = secrets.token_bytes(16)
        user_id = secrets.token_urlsafe(18)
        try:
            db.execute("""INSERT INTO users(id,username,display_name,password_salt,password_hash,level,role,created_at)
              VALUES(?,?,?,?,?,?, 'player', ?)""", (user_id, username, display_name, salt, password_digest(password, salt), level, now_iso()))
        except sqlite3.IntegrityError:
            raise APIError(409, "ชื่อบัญชีหรือชื่อที่แสดงนี้ถูกใช้แล้ว")
        token, csrf = self.create_session(db, user_id)
        db.commit()
        user = db.execute("SELECT * FROM users WHERE id=?", (user_id,)).fetchone()
        self.json_response(201, {"user": public_user(db, user)}, self.set_auth_cookies(token, csrf))

    def submit_organizer_request(self, db: sqlite3.Connection, user: sqlite3.Row) -> None:
        if user["role"] != "player":
            raise APIError(409, "บัญชีนี้ได้รับสิทธิ์ผู้จัดแล้ว")
        result = db.execute(
            "INSERT INTO organizer_requests(user_id,created_at) VALUES(?,?) "
            "ON CONFLICT(user_id) DO NOTHING",
            (user["id"], datetime.now(timezone.utc).isoformat(timespec="microseconds")),
        )
        db.commit()
        request = db.execute(
            "SELECT created_at FROM organizer_requests WHERE user_id=?",
            (user["id"],),
        ).fetchone()
        self.notify_organizer_request(user, request["created_at"])
        self.json_response(201 if result.rowcount else 200, {
            "status": "pending",
            "created": bool(result.rowcount),
        })

    def notify_organizer_request(self, user: sqlite3.Row, created_at: str) -> None:
        if not GOOGLE_APPS_SCRIPT_URL or not ORGANIZER_REQUEST_TOKEN:
            raise APIError(
                503,
                "บันทึกคำขอแล้ว แต่ยังไม่ได้ตั้งค่า Google Sheet บนเซิร์ฟเวอร์ กรุณาแจ้งผู้ดูแลระบบ",
            )
        script_url = urlparse(GOOGLE_APPS_SCRIPT_URL)
        if script_url.scheme != "https" or not script_url.netloc:
            raise APIError(503, "บันทึกคำขอแล้ว แต่ URL ของ Google Sheet ต้องใช้ HTTPS")

        payload = json.dumps({
            "token": ORGANIZER_REQUEST_TOKEN,
            "requestId": f"{user['id']}:{created_at}",
            "requestedAt": created_at,
            "username": user["username"],
            "displayName": user["display_name"],
        }).encode("utf-8")
        request = urllib.request.Request(
            GOOGLE_APPS_SCRIPT_URL,
            data=payload,
            headers={"Content-Type": "application/json"},
            method="POST",
        )
        try:
            with urllib.request.urlopen(request, timeout=10) as response:
                result = json.loads(response.read(16_384))
        except (urllib.error.URLError, TimeoutError, OSError, json.JSONDecodeError):
            self.log_error("Google Sheets organizer request notification failed")
            raise APIError(
                502,
                "บันทึกคำขอแล้ว แต่ส่งแจ้งเตือน Google Sheet ไม่สำเร็จ กรุณากดปุ่มเพื่อลองอีกครั้ง",
            )
        if not isinstance(result, dict) or result.get("ok") is not True:
            self.log_error("Google Sheets organizer request notification was rejected")
            raise APIError(
                502,
                "บันทึกคำขอแล้ว แต่ส่งแจ้งเตือน Google Sheet ไม่สำเร็จ กรุณากดปุ่มเพื่อลองอีกครั้ง",
            )

    def login(self, db: sqlite3.Connection, data: dict) -> None:
        username = safe_text(data.get("username"), 24).lower()
        password = data.get("password")
        requested_role = data.get("role", "player")
        if not isinstance(password, str) or requested_role not in ("player", "organizer"):
            raise APIError(400, "กรอกชื่อบัญชีและรหัสผ่านให้ครบ")
        key = f"{self.client_address[0]}:{username}"
        now = time.time()
        attempts = [stamp for stamp in LOGIN_FAILURES.get(key, []) if now - stamp < 900]
        if len(attempts) >= 5:
            raise APIError(429, "ลองเข้าสู่ระบบหลายครั้งเกินไป กรุณารอ 15 นาที")
        user = db.execute("SELECT * FROM users WHERE username=?", (username,)).fetchone()
        valid = False
        if user:
            candidate = password_digest(password[:128], user["password_salt"])
            valid = hmac.compare_digest(candidate, user["password_hash"])
        if not valid or user["role"] != requested_role:
            attempts.append(now)
            LOGIN_FAILURES[key] = attempts
            raise APIError(401, "ชื่อบัญชีหรือรหัสผ่านไม่ถูกต้อง")
        LOGIN_FAILURES.pop(key, None)
        token, csrf = self.create_session(db, user["id"])
        db.commit()
        self.json_response(200, {"user": public_user(db, user)}, self.set_auth_cookies(token, csrf))

    def update_profile(self, db: sqlite3.Connection, user: sqlite3.Row, data: dict) -> None:
        display_name = safe_text(data.get("displayName"), 24)
        level = data.get("level")
        if len(display_name) < 2 or level not in LEVELS:
            raise APIError(400, "ตรวจชื่อที่แสดงและระดับฝีมืออีกครั้ง")
        try:
            db.execute("UPDATE users SET display_name=?,level=? WHERE id=?", (display_name, level, user["id"]))
        except sqlite3.IntegrityError:
            raise APIError(409, "ชื่อนี้มีบัญชีใช้อยู่แล้ว ลองเลือกชื่ออื่น")
        db.commit()
        updated = db.execute("SELECT * FROM users WHERE id=?", (user["id"],)).fetchone()
        self.json_response(200, {"user": public_user(db, updated)})

    def require_manager(self, db: sqlite3.Connection, event: sqlite3.Row, user: sqlite3.Row) -> None:
        if not self.can_manage(db, event, user):
            raise APIError(403, "คำสั่งนี้ใช้ได้เฉพาะผู้จัดก๊วน")

    def create_event(self, db: sqlite3.Connection, user: sqlite3.Row, data: dict) -> None:
        if user["role"] != "organizer":
            raise APIError(403, "เฉพาะบัญชีผู้จัดเท่านั้นที่สร้างก๊วนได้")
        title = safe_text(data.get("title"), 60)
        venue = safe_text(data.get("venue"), 70)
        level, days, event_time = data.get("level"), data.get("days"), data.get("time")
        try:
            fee, capacity = int(data.get("fee")), int(data.get("capacity"))
            datetime.strptime(event_time, "%H:%M")
        except (TypeError, ValueError):
            raise APIError(400, "ตรวจเวลาและตัวเลขอีกครั้ง")
        if not isinstance(days, list) or not days or any(not isinstance(day, str) for day in days) or len(days) != len(set(days)) or any(day not in WEEKDAYS for day in days):
            raise APIError(400, "เลือกวันเล่นอย่างน้อย 1 วัน")
        days = [day for day in WEEKDAYS if day in days]
        if len(title) < 3 or len(venue) < 3 or level not in LEVELS or fee < 0 or fee > 100000 or not 2 <= capacity <= 100:
            raise APIError(400, "ข้อมูลก๊วนไม่อยู่ในช่วงที่กำหนด")
        event_id = secrets.token_urlsafe(12)
        db.execute("""INSERT INTO events(id,title,venue,level,event_date,event_days,event_time,fee,capacity,owner_id,next_queue_no,games_finished,created_at)
          VALUES(?,?,?,?,?,?,?,?,?,?,2,0,?)""", (event_id,title,venue,level,"",json.dumps(days, ensure_ascii=False),event_time,fee,capacity,user["id"],now_iso()))
        db.execute("INSERT INTO attendees(event_id,user_id,queue_no) VALUES(?,?,1)", (event_id,user["id"]))
        db.commit()
        event = self.get_event(db, event_id)
        self.json_response(201, {"event": self.event_json(db,event,include_skill=True)})

    def join_event(self, db: sqlite3.Connection, user: sqlite3.Row, event: sqlite3.Row) -> None:
        if db.execute("SELECT 1 FROM attendees WHERE event_id=? AND user_id=?", (event["id"],user["id"])).fetchone():
            raise APIError(409, "บัญชีนี้ลงชื่อในก๊วนแล้ว")
        if event_player_count(db, event["id"]) >= event["capacity"]:
            raise APIError(409, "ก๊วนเต็มแล้ว")
        queue_no = event["next_queue_no"]
        db.execute("INSERT INTO attendees(event_id,user_id,queue_no) VALUES(?,?,?)", (event["id"],user["id"],queue_no))
        db.execute("UPDATE events SET next_queue_no=next_queue_no+1 WHERE id=?", (event["id"],))
        db.commit()
        self.json_response(200, {"ok": True})

    def delete_event(self, db: sqlite3.Connection, event: sqlite3.Row) -> None:
        db.execute("DELETE FROM events WHERE id=?", (event["id"],))
        db.commit()
        self.json_response(200, {"ok": True})

    def checkin_event(self, db: sqlite3.Connection, user: sqlite3.Row, event: sqlite3.Row) -> None:
        cur = db.execute("UPDATE attendees SET checked_in=1 WHERE event_id=? AND user_id=?", (event["id"],user["id"]))
        if not cur.rowcount:
            raise APIError(403, "ต้องลงชื่อเข้าก๊วนก่อนเช็คอิน")
        db.commit()
        self.json_response(200, {"ok": True})

    def checkin_player(self, db: sqlite3.Connection, event: sqlite3.Row, data: dict) -> None:
        player_id = data.get("playerId")
        if not isinstance(player_id, str) or not player_id:
            raise APIError(400, "เลือกผู้เล่นให้ถูกต้อง")
        if player_id.startswith("guest:"):
            cur = db.execute("UPDATE guest_attendees SET checked_in=1 WHERE event_id=? AND id=?", (event["id"], player_id[6:]))
        else:
            cur = db.execute("UPDATE attendees SET checked_in=1 WHERE event_id=? AND user_id=?", (event["id"], player_id))
        if not cur.rowcount:
            raise APIError(404, "ไม่พบผู้เล่นที่ลงชื่อในก๊วนนี้")
        db.commit()
        self.json_response(200, {"ok": True})

    def add_guest(self, db: sqlite3.Connection, user: sqlite3.Row, event: sqlite3.Row, data: dict, checked_in: bool = False) -> None:
        name = safe_text(data.get("name"), 24)
        level = data.get("level", "BG")
        if len(name) < 2:
            raise APIError(400, "ชื่อเพื่อนต้องมีอย่างน้อย 2 ตัวอักษร")
        if level not in LEVELS:
            raise APIError(400, "เลือกระดับฝีมือไม่ถูกต้อง")
        if event_player_count(db, event["id"]) >= event["capacity"]:
            raise APIError(409, "ก๊วนเต็มแล้ว")
        if db.execute("SELECT 1 FROM users WHERE lower(display_name)=lower(?)", (name,)).fetchone():
            raise APIError(409, "ชื่อนี้เป็นบัญชีผู้ใช้แล้ว กรุณาให้เจ้าของบัญชีลงชื่อเอง")
        if db.execute("SELECT 1 FROM guest_attendees WHERE event_id=? AND lower(display_name)=lower(?)", (event["id"], name)).fetchone():
            raise APIError(409, "ชื่อนี้อยู่ในก๊วนแล้ว")
        guest_id = secrets.token_urlsafe(18)
        queue_no = event["next_queue_no"]
        db.execute("""INSERT INTO guest_attendees(id,event_id,display_name,level,checked_in,queue_no,created_by)
          VALUES(?,?,?,?,?,?,?)""", (guest_id,event["id"],name,level,int(checked_in),queue_no,user["id"]))
        db.execute("UPDATE events SET next_queue_no=next_queue_no+1 WHERE id=?", (event["id"],))
        db.commit()
        self.json_response(201, {"ok": True, "queueNo": queue_no})

    def update_player_level(self, db: sqlite3.Connection, event: sqlite3.Row, data: dict) -> None:
        player_id, level = data.get("playerId"), data.get("level")
        if not isinstance(player_id, str) or not player_id or not isinstance(level, str) or level not in LEVELS:
            raise APIError(400, "เลือกระดับมือและผู้เล่นให้ถูกต้อง")
        if player_id.startswith("guest:"):
            player_key = player_id[6:]
            row = db.execute("SELECT court_id,status FROM guest_attendees WHERE event_id=? AND id=?", (event["id"],player_key)).fetchone()
            if not row:
                raise APIError(404, "ไม่พบผู้เล่นที่ลงชื่อในก๊วนนี้")
            db.execute("UPDATE guest_attendees SET level=? WHERE event_id=? AND id=?", (level,event["id"],player_key))
        else:
            row = db.execute("SELECT court_id,status FROM attendees WHERE event_id=? AND user_id=?", (event["id"],player_id)).fetchone()
            if not row:
                raise APIError(404, "ไม่พบผู้เล่นที่ลงชื่อในก๊วนนี้")
            db.execute("UPDATE attendees SET event_level=? WHERE event_id=? AND user_id=?", (level,event["id"],player_id))
        if row["status"] == "playing" and row["court_id"]:
            balance_court_teams(db, event["id"], row["court_id"])
        db.commit()
        self.json_response(200, {"ok": True})

    def add_court(self, db: sqlite3.Connection, event: sqlite3.Row, data: dict) -> None:
        name = safe_text(data.get("name"), 30)
        if len(name) < 2:
            raise APIError(400, "ชื่อสนามต้องมีอย่างน้อย 2 ตัวอักษร")
        count = db.execute("SELECT COUNT(*) AS n FROM courts WHERE event_id=?", (event["id"],)).fetchone()["n"]
        if count >= 12:
            raise APIError(400, "ก๊วนหนึ่งเพิ่มได้สูงสุด 12 สนาม")
        court_id = secrets.token_urlsafe(12)
        db.execute("INSERT INTO courts(id,event_id,name,position) VALUES(?,?,?,?)", (court_id,event["id"],name,count))
        db.commit()
        self.json_response(201, {"ok": True})

    def assign_player(self, db: sqlite3.Connection, event: sqlite3.Row, data: dict) -> None:
        court_id, user_id = data.get("courtId"), data.get("playerId")
        if not isinstance(court_id, str) or not court_id or not isinstance(user_id, str) or not user_id:
            raise APIError(400, "เลือกผู้เล่นและสนามให้ถูกต้อง")
        court = db.execute("SELECT * FROM courts WHERE id=? AND event_id=?", (court_id,event["id"])).fetchone()
        is_guest = user_id.startswith("guest:")
        player_key = user_id[6:] if is_guest else user_id
        player = db.execute(("SELECT * FROM guest_attendees WHERE event_id=? AND id=?" if is_guest else "SELECT * FROM attendees WHERE event_id=? AND user_id=?"), (event["id"],player_key)).fetchone()
        if not court or not player or player["status"] != "waiting" or not player["checked_in"]:
            raise APIError(409, "ผู้เล่นหรือสนามเปลี่ยนแล้ว กรุณาโหลดข้อมูลใหม่")
        n = db.execute("SELECT (SELECT COUNT(*) FROM attendees WHERE court_id=? AND status IN ('assigned','playing'))+(SELECT COUNT(*) FROM guest_attendees WHERE court_id=? AND status IN ('assigned','playing'))", (court_id,court_id)).fetchone()[0]
        if n >= 4:
            raise APIError(409, "สนามนี้มีผู้เล่นครบแล้ว")
        if is_guest:
            db.execute("UPDATE guest_attendees SET court_id=?,status='assigned',team_side=NULL WHERE event_id=? AND id=?", (court_id,event["id"],player_key))
        else:
            db.execute("UPDATE attendees SET court_id=?,status='assigned',team_side=NULL WHERE event_id=? AND user_id=?", (court_id,event["id"],player_key))
        if n == 3:
            db.execute("UPDATE attendees SET status='playing' WHERE court_id=? AND status='assigned'", (court_id,))
            db.execute("UPDATE guest_attendees SET status='playing' WHERE court_id=? AND status='assigned'", (court_id,))
            balance_court_teams(db, event["id"], court_id)
        db.commit()
        self.json_response(200, {"ok": True})

    def unassign_player(self, db: sqlite3.Connection, event: sqlite3.Row, data: dict) -> None:
        user_id = data.get("playerId")
        if not isinstance(user_id, str) or not user_id:
            raise APIError(400, "เลือกผู้เล่นให้ถูกต้อง")
        is_guest = user_id.startswith("guest:")
        player_key = user_id[6:] if is_guest else user_id
        player = db.execute(("SELECT status,court_id FROM guest_attendees WHERE event_id=? AND id=?" if is_guest else "SELECT status,court_id FROM attendees WHERE event_id=? AND user_id=?"), (event["id"], player_key)).fetchone()
        if not player or player["status"] not in ("assigned", "playing") or not player["court_id"]:
            raise APIError(409, "ผู้เล่นคนนี้ไม่ได้อยู่ในสนามแล้ว กรุณาโหลดข้อมูลใหม่")
        queue_no = event["next_queue_no"]
        table, key = ("guest_attendees", "id") if is_guest else ("attendees", "user_id")
        db.execute(f"UPDATE {table} SET status='waiting',court_id=NULL,team_side=NULL,queue_no=? WHERE event_id=? AND {key}=?", (queue_no, event["id"], player_key))
        db.execute("UPDATE events SET next_queue_no=next_queue_no+1 WHERE id=?", (event["id"],))
        db.commit()
        self.json_response(200, {"ok": True, "queueNo": queue_no})

    def assign_next(self, db: sqlite3.Connection, event: sqlite3.Row, data: dict) -> None:
        court_id = data.get("courtId")
        if not isinstance(court_id, str) or not court_id:
            raise APIError(400, "เลือกสนามให้ถูกต้อง")
        court = db.execute("SELECT * FROM courts WHERE id=? AND event_id=?", (court_id,event["id"])).fetchone()
        if not court:
            raise APIError(404, "ไม่พบสนามนี้")
        n = db.execute("SELECT (SELECT COUNT(*) FROM attendees WHERE court_id=? AND status IN ('assigned','playing'))+(SELECT COUNT(*) FROM guest_attendees WHERE court_id=? AND status IN ('assigned','playing'))", (court_id,court_id)).fetchone()[0]
        needed = 4 - n
        players = db.execute("""SELECT 'user:'||user_id AS id,queue_no FROM attendees WHERE event_id=? AND checked_in=1 AND status='waiting'
          UNION ALL SELECT 'guest:'||id AS id,queue_no FROM guest_attendees WHERE event_id=? AND checked_in=1 AND status='waiting'
          ORDER BY queue_no,id LIMIT ?""", (event["id"],event["id"],needed)).fetchall()
        if len(players) != needed:
            raise APIError(409, f"ต้องมีผู้เล่นเช็คอินรออีก {needed-len(players)} คน")
        for player in players:
            if player["id"].startswith("guest:"):
                db.execute("UPDATE guest_attendees SET court_id=?,status='assigned',team_side=NULL WHERE event_id=? AND id=?", (court_id,event["id"],player["id"][6:]))
            else:
                db.execute("UPDATE attendees SET court_id=?,status='assigned',team_side=NULL WHERE event_id=? AND user_id=?", (court_id,event["id"],player["id"][5:]))
        db.execute("UPDATE attendees SET status='playing' WHERE court_id=? AND status='assigned'", (court_id,))
        db.execute("UPDATE guest_attendees SET status='playing' WHERE court_id=? AND status='assigned'", (court_id,))
        balance_court_teams(db, event["id"], court_id)
        db.commit()
        self.json_response(200, {"ok": True})

    def finish_game(self, db: sqlite3.Connection, event: sqlite3.Row, data: dict) -> None:
        court_id = data.get("courtId")
        if not isinstance(court_id, str) or not court_id:
            raise APIError(400, "เลือกสนามให้ถูกต้อง")
        court = db.execute("SELECT * FROM courts WHERE id=? AND event_id=?", (court_id,event["id"])).fetchone()
        if not court:
            raise APIError(404, "ไม่พบสนามนี้")
        players = db.execute("SELECT 'user:'||user_id AS id FROM attendees WHERE court_id=? AND status='playing' UNION ALL SELECT 'guest:'||id AS id FROM guest_attendees WHERE court_id=? AND status='playing'", (court_id,court_id)).fetchall()
        if len(players) != 4:
            raise APIError(409, "สนามต้องมีผู้เล่นครบ 4 คนก่อนจบเกม")
        queue_no = event["next_queue_no"]
        for player in players:
            if player["id"].startswith("guest:"):
                db.execute("UPDATE guest_attendees SET status='waiting',court_id=NULL,team_side=NULL,queue_no=?,games_played=games_played+1 WHERE event_id=? AND id=?", (queue_no,event["id"],player["id"][6:]))
            else:
                db.execute("UPDATE attendees SET status='waiting',court_id=NULL,team_side=NULL,queue_no=?,games_played=games_played+1 WHERE event_id=? AND user_id=?", (queue_no,event["id"],player["id"][5:]))
            queue_no += 1
        db.execute("UPDATE events SET games_finished=games_finished+1,next_queue_no=? WHERE id=?", (queue_no,event["id"]))
        db.commit()
        self.json_response(200, {"ok": True})

    def serve_static(self, path: str) -> None:
        relative = unquote(path).lstrip("/") or "bad.html"
        if relative not in ALLOWED_FILES:
            self.send_error(HTTPStatus.NOT_FOUND)
            return
        file_path = ROOT / relative
        content = file_path.read_bytes()
        content_type = (
            "text/html; charset=utf-8" if relative.endswith(".html") else
            "text/css; charset=utf-8" if relative.endswith(".css") else
            "image/svg+xml; charset=utf-8" if relative.endswith(".svg") else
            "text/javascript; charset=utf-8"
        )
        self.send_response(HTTPStatus.OK)
        self.send_header("Content-Type", content_type)
        self.send_header("Content-Length", str(len(content)))
        self.send_header("Cache-Control", "no-cache")
        self.end_headers()
        self.wfile.write(content)


def promote(username: str) -> int:
    with connect_db() as db:
        cur = db.execute("UPDATE users SET role='organizer' WHERE lower(username)=lower(?)", (username,))
        if not cur.rowcount:
            print("ไม่พบบัญชีนี้")
            return 1
        print(f"ตั้ง {username} เป็นผู้จัดแล้ว")
        return 0


def configure_console() -> None:
    for stream in (sys.stdout, sys.stderr):
        if hasattr(stream, "reconfigure"):
            stream.reconfigure(encoding="utf-8", errors="backslashreplace")


def main() -> int:
    configure_console()
    parser = argparse.ArgumentParser(description="SMASH CLUB local account and event server")
    parser.add_argument("--host", default="127.0.0.1", help="ค่าเริ่มต้นเปิดเฉพาะเครื่องนี้")
    parser.add_argument("--port", type=int, default=int(os.environ.get("PORT", "8000")))
    parser.add_argument("command", nargs="?")
    parser.add_argument("argument", nargs="?")
    args = parser.parse_args()
    initialize_db()
    if args.command == "promote":
        if not args.argument:
            parser.error("ระบุชื่อบัญชี: server.py promote <username>")
        return promote(args.argument)
    if args.command:
        parser.error("คำสั่งที่รองรับ: promote <username>")
    server = ThreadingHTTPServer((args.host, args.port), Handler)
    print(f"SMASH CLUB: http://{args.host}:{args.port}/bad.html")
    print("กด Ctrl+C เพื่อหยุด")
    try:
        server.serve_forever()
    except KeyboardInterrupt:
        pass
    finally:
        server.server_close()
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
