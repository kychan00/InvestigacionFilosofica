"""Opt-in, bounded Dialnet metadata collector. Local storage only; no PDFs.
Use --discover before collecting. Requires explicit operator approval for scope.
"""
import argparse
import datetime as dt
import email.utils
import hashlib
import json
import sqlite3
import time
import urllib.error
import urllib.parse
import urllib.request
import xml.etree.ElementTree as ET
from pathlib import Path

from dialnet_oai import (ENDPOINT, MAX_BYTES, NS, NoRedirect, ProtocolError,
                         parse_records, parse_sets, request_url)
from dialnet_index import apply_page, get, open_index, put, stamp, summary

MIN_INTERVAL = 3
MAX_PAGES = 10
MAX_DISCOVERY_PAGES = 10
MAX_CONFIG_BYTES = 256 * 1024
TERMS = "https://dialnet.unirioja.es/info/derechosOAI"
INSTRUCTIONS = "https://soporte.dialnet.unirioja.es/portal/es/kb/articles/instrucciones-de-acceso-por-oai-pmh"


def utc():
    return dt.datetime.now(dt.timezone.utc).isoformat()


class StopHarvest(RuntimeError):
    def __init__(self, message, retry_after=60):
        super().__init__(message)
        self.retry_after = retry_after


def retry_seconds(value, now=None):
    now = time.time() if now is None else now
    if value:
        try:
            return max(MIN_INTERVAL, int(value))
        except ValueError:
            try:
                date = email.utils.parsedate_to_datetime(value)
                if date.tzinfo is None:
                    date = date.replace(tzinfo=dt.timezone.utc)
                return max(MIN_INTERVAL, int(date.timestamp()-now)+1)
            except (ValueError, TypeError, OverflowError):
                pass
    return 60


def fetch_xml(url):
    # No URL supplied by records or user configuration is followed.
    p = urllib.parse.urlsplit(url)
    if (p.scheme, p.netloc, p.path, p.fragment) != ("https", "dialnet.unirioja.es", "/oai/OAIHandler", ""):
        raise ValueError("Unexpected endpoint")
    req = urllib.request.Request(url, headers={"Accept":"text/xml, application/xml",
        "Accept-Encoding":"identity", "User-Agent":"InvestigacionFilosofica/1.0 (bounded academic metadata harvest)"})
    opener = urllib.request.build_opener(NoRedirect())
    try:
        with opener.open(req, timeout=15) as r:
            if r.headers.get_content_type() not in {"text/xml","application/xml"}:
                raise ProtocolError("Unexpected response content type")
            body = r.read(MAX_BYTES+1)
            if len(body)>MAX_BYTES:
                raise ProtocolError("Oversized response")
            return body
    except urllib.error.HTTPError as exc:
        raise StopHarvest("HTTP {}; stopped without retry".format(exc.code),
                          retry_seconds(exc.headers.get("Retry-After"))) from exc
    except (OSError, urllib.error.URLError) as exc:
        raise StopHarvest("Transport failure; stopped without retry") from exc


def validate_echo(payload, url):
    # Call only after existing parser has rejected DTD/entities and unsafe XML.
    root = ET.fromstring(payload.decode("utf-8-sig"))
    node = root.find("o:request", NS)
    expected = dict(urllib.parse.parse_qsl(urllib.parse.urlsplit(url).query, keep_blank_values=True))
    if node is None or dict(node.attrib) != expected:
        raise ProtocolError("OAI request echo missing or mismatched")
    endpoint = (node.text or "").strip()
    if endpoint not in {ENDPOINT, ENDPOINT.replace("https://","http://",1)}:
        raise ProtocolError("Unexpected OAI request endpoint")


def discover(fetch=fetch_xml, sleep=time.sleep):
    sets, seen = {}, set()
    token = None
    for i in range(MAX_DISCOVERY_PAGES):
        if i:
            sleep(MIN_INTERVAL)
        url = request_url("ListSets", token=token)
        payload = fetch(url)
        page = parse_sets(payload)
        validate_echo(payload,url)
        for row in page["sets"]:
            if row["spec"] in sets and sets[row["spec"]] != row["name"]:
                raise ProtocolError("Conflicting set names")
            sets[row["spec"]] = row["name"]
        token = page["next_token"]
        if token is None:
            return {"provider":"dialnet","endpoint":ENDPOINT,"observedAt":utc(),
                    "complete":True,"sets":[{"spec":k,"name":v} for k,v in sorted(sets.items())]}
        if token in seen or len(token)>16384:
            raise ProtocolError("Repeated or oversized discovery token")
        seen.add(token)
    raise ProtocolError("Discovery incomplete; no allowlist generated")


def load_approval(config, set_spec):
    if not isinstance(config,dict) or config.get("provider")!="dialnet" or config.get("endpoint")!=ENDPOINT:
        raise ValueError("Invalid approval provider")
    if config.get("localMetadataHarvestApproved") is not True or config.get("termsUrl")!=TERMS:
        raise ValueError("Explicit local metadata approval required")
    if not isinstance(config.get("reviewReference"),str) or not config["reviewReference"].strip():
        raise ValueError("Document review of applicable terms")
    discovery=config.get("discovery")
    if not isinstance(discovery,dict) or discovery.get("complete") is not True or discovery.get("endpoint")!=ENDPOINT or discovery.get("provider")!="dialnet":
        raise ValueError("Complete discovery required")
    try:
        observed=dt.datetime.fromisoformat(discovery["observedAt"].replace("Z","+00:00"))
        age=(dt.datetime.now(dt.timezone.utc)-observed).total_seconds()
        if not 0<=age<=30*86400: raise ValueError("Discovery stale or future")
    except (KeyError,TypeError,AttributeError,ValueError) as exc:
        raise ValueError("Invalid discovery timestamp") from exc
    approved=config.get("approvedSets")
    sets=discovery.get("sets")
    if not isinstance(approved,list) or not isinstance(sets,list) or set_spec not in approved or not any(isinstance(s,dict) and s.get("spec")==set_spec for s in sets):
        raise ValueError("Set not discovered and approved")
    return hashlib.sha256(json.dumps(config,sort_keys=True,ensure_ascii=False).encode()).hexdigest()


def page_url(set_spec, cp):
    if cp["next"] is not None:
        return request_url("ListRecords", token=cp["next"])
    url=request_url("ListRecords",set_spec=set_spec)
    if cp["mode"]=="delta":
        stamp(cp["since"])
        url+="&"+urllib.parse.urlencode({"from":cp["since"]})
    return url


def collect(db, config, set_spec, pages=1, fetch=fetch_xml, clock=time.time, sleep=time.sleep):
    approval=load_approval(config,set_spec)
    if type(pages) is not int or not 1<=pages<=MAX_PAGES:
        raise ValueError("Page limit must be 1..10")
    if get(db,"set")!=set_spec:
        raise ValueError("Database set mismatch")
    for i in range(pages):
        cp=get(db,"checkpoint")
        if cp["complete"]:
            break
        with db:
            db.execute("BEGIN IMMEDIATE")
            delay=(get(db,"networkNotBefore") or 0)-clock()
            if delay>0:
                # Long server cooldown is never slept through automatically.
                if delay>MIN_INTERVAL or i==0:
                    raise StopHarvest("Cooldown active", int(delay)+1)
                sleep(delay)
            put(db,"networkNotBefore",clock()+MIN_INTERVAL)
        url=page_url(set_spec,cp)
        try:
            payload=fetch(url)
        except StopHarvest as exc:
            with db:
                db.execute("BEGIN IMMEDIATE")
                put(db,"networkNotBefore",max(get(db,"networkNotBefore") or 0,clock()+exc.retry_after))
            raise
        # Validate both record syntax and server echo before committing.
        parse_records(payload)
        validate_echo(payload,url)
        evidence={"provider":"dialnet","endpoint":ENDPOINT,"set":set_spec,
                  "requestSha256":hashlib.sha256(url.encode()).hexdigest(),
                  "responseSha256":hashlib.sha256(payload).hexdigest(),
                  "observedAt":utc(),"approvalSha256":approval,"mode":cp["mode"],
                  "page":cp["pages"]+1}
        apply_page(db,payload,cp["next"],evidence=evidence,expected_pages=cp["pages"])
    return summary(db)


def read_config(path):
    with path.open("rb") as f:
        raw=f.read(MAX_CONFIG_BYTES+1)
    if len(raw)>MAX_CONFIG_BYTES: raise ValueError("Approval file too large")
    return json.loads(raw)


def main():
    p=argparse.ArgumentParser(description=__doc__)
    p.add_argument("--discover",action="store_true")
    p.add_argument("--db",type=Path)
    p.add_argument("--approval",type=Path)
    p.add_argument("--set")
    p.add_argument("--pages",type=int,default=1)
    a=p.parse_args()
    try:
        if a.discover:
            if a.db or a.approval or a.set: raise ValueError("Discovery is read-only and separate")
            print(json.dumps(discover(),ensure_ascii=False,indent=2))
            return
        if not (a.db and a.approval and a.set): raise ValueError("Explicit --db, --approval and --set required")
        repo=Path(__file__).resolve().parents[2]
        if repo==a.db.resolve() or repo in a.db.resolve().parents:
            raise ValueError("Store harvested data outside repository")
        config=read_config(a.approval)
        load_approval(config,a.set)
        # Local operator lock prevents simultaneous collectors for the same DB.
        import fcntl
        with open(str(a.db.resolve())+".lock","a") as lock:
            fcntl.flock(lock,fcntl.LOCK_EX|fcntl.LOCK_NB)
            db=open_index(a.db,a.set)
            try: print(json.dumps(collect(db,config,a.set,a.pages),ensure_ascii=False,indent=2))
            finally: db.close()
    except (ValueError,ProtocolError,StopHarvest,OSError,sqlite3.Error) as exc:
        p.exit(1,"Dialnet collector: "+str(exc)+"\n")


if __name__=="__main__":
    main()
