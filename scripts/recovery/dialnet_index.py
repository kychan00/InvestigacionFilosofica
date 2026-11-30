"""Local checkpointed Dialnet index. Imports explicitly supplied XML pages only.
No network or publication. One database per approved set, full baseline first.
"""
import argparse
import datetime as dt
import json
import sqlite3
from pathlib import Path
from dialnet_oai import parse_records, MAX_BYTES, ProtocolError

SCHEMA = """
CREATE TABLE IF NOT EXISTS settings (key TEXT PRIMARY KEY, value TEXT NOT NULL);
CREATE TABLE IF NOT EXISTS records (id TEXT PRIMARY KEY, stamp TEXT NOT NULL, payload TEXT NOT NULL);
CREATE TABLE IF NOT EXISTS tokens (token TEXT PRIMARY KEY);
"""
MAX_TOKEN = 16384

def stamp(value):
    if not isinstance(value, str):
        raise ValueError("Invalid datestamp")
    for fmt in ("%Y-%m-%d", "%Y-%m-%dT%H:%M:%SZ"):
        try:
            t = dt.datetime.strptime(value, fmt)
            if t.strftime(fmt) == value:
                return t
        except ValueError:
            pass
    raise ValueError("Unsupported datestamp")

def get(db, key):
    row = db.execute("SELECT value FROM settings WHERE key=?", (key,)).fetchone()
    return json.loads(row[0]) if row else None

def put(db, key, value):
    db.execute("INSERT OR REPLACE INTO settings VALUES (?,?)", (key,json.dumps(value)))

def open_index(path, set_spec):
    if not isinstance(set_spec, str) or not set_spec.strip():
        raise ValueError("Explicit approved set required")
    db = sqlite3.connect(path)
    try:
        db.executescript(SCHEMA)
        with db:
            db.execute("BEGIN IMMEDIATE")
            existing = get(db,"set")
            if existing is None:
                put(db,"set",set_spec)
                put(db,"schema",1)
                put(db,"totalPages",0)
                put(db,"untrackedPages",0)
                put(db,"checkpoint",{"complete":False,"next":None,"pages":0,"mode":"baseline"})
            elif existing != set_spec or get(db,"schema") != 1:
                raise ValueError("Set or schema mismatch")
        return db
    except Exception:
        db.close()
        raise

def begin_delta(db, since):
    """Explicit operator-selected date window; retain tombstones and prior baseline."""
    stamp(since)
    with db:
        db.execute("BEGIN IMMEDIATE")
        checkpoint = get(db,"checkpoint")
        if not checkpoint["complete"]:
            raise ValueError("Finish previous batch before starting delta")
        db.execute("DELETE FROM tokens")
        put(db,"checkpoint",{"complete":False,"next":None,"pages":0,"mode":"delta","since":since})

def apply_page(db, payload, expected_token=None, *, evidence=None, expected_pages=None):
    if expected_token is not None and (not isinstance(expected_token,str) or not expected_token or len(expected_token)>MAX_TOKEN):
        raise ValueError("Invalid expected token")
    page = parse_records(payload)
    nxt = page["next_token"]
    if nxt is not None and (len(nxt)>MAX_TOKEN or nxt==expected_token):
        raise ValueError("Invalid or repeated continuation")
    with db:
        db.execute("BEGIN IMMEDIATE")
        cp = get(db,"checkpoint")
        if cp["complete"] or cp["next"] != expected_token or (expected_pages is not None and cp["pages"] != expected_pages):
            raise ValueError("Checkpoint mismatch")
        if nxt is not None and db.execute("SELECT 1 FROM tokens WHERE token=?",(nxt,)).fetchone():
            raise ValueError("Continuation cycle")
        ids = set()
        for record in page["records"]:
            key = record["oai_id"]
            if key in ids:
                raise ValueError("Duplicate ID within page")
            ids.add(key)
            if record["status"]=="active" and get(db,"set") not in record["sets"]:
                raise ValueError("Record outside approved set")
            date = stamp(record["datestamp"])
            if cp["mode"]=="delta" and date < stamp(cp["since"]):
                raise ValueError("Record outside requested delta window")
            data = json.dumps(record, ensure_ascii=False, sort_keys=True, separators=(",",":"))
            old = db.execute("SELECT stamp,payload FROM records WHERE id=?",(key,)).fetchone()
            if old:
                old_date=stamp(old[0])
                if date < old_date:
                    continue
                if date == old_date:
                    if data != old[1]:
                        raise ValueError("Conflicting same-date revision; review required")
                    continue
            db.execute("INSERT OR REPLACE INTO records VALUES (?,?,?)",(key,record["datestamp"],data))
        if nxt is not None:
            db.execute("INSERT INTO tokens VALUES (?)",(nxt,))
        cp.update(complete=nxt is None,next=nxt,pages=cp["pages"]+1)
        total = get(db,"totalPages")
        untracked = get(db,"untrackedPages")
        # Unknown older databases are not retroactively certified.
        if total is not None and untracked is not None:
            put(db,"totalPages",total+1)
            put(db,"untrackedPages",untracked+(evidence is None))
        if evidence is not None:
            db.execute("CREATE TABLE IF NOT EXISTS page_evidence (seq INTEGER PRIMARY KEY, payload TEXT NOT NULL)")
            db.execute("INSERT INTO page_evidence(payload) VALUES (?)", (json.dumps(evidence, sort_keys=True),))
        put(db,"checkpoint",cp)
        return cp

def summary(db):
    return {"schema":get(db,"schema"),"set":get(db,"set"),
            "checkpoint":get(db,"checkpoint"),"stored":db.execute("SELECT count(*) FROM records").fetchone()[0],
            "publication":"disabled"}

def main():
    p=argparse.ArgumentParser(description=__doc__)
    p.add_argument("--db",type=Path,required=True)
    p.add_argument("--set",required=True)
    g=p.add_mutually_exclusive_group(required=True)
    g.add_argument("--page",type=Path)
    g.add_argument("--begin-delta")
    g.add_argument("--status",action="store_true")
    p.add_argument("--expected-token")
    a=p.parse_args()
    try:
        db=open_index(a.db,a.set)
        try:
            if a.page:
                with a.page.open("rb") as f:
                    apply_page(db,f.read(MAX_BYTES+1),a.expected_token)
            elif a.begin_delta:
                begin_delta(db,a.begin_delta)
            print(json.dumps(summary(db),ensure_ascii=False,indent=2))
        finally:
            db.close()
    except (ValueError,ProtocolError,sqlite3.Error,OSError) as exc:
        p.exit(1,"Dialnet index: "+str(exc)+"\n")
if __name__=="__main__":
    main()
