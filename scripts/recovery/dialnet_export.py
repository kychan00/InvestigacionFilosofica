"""Build immutable local Dialnet corpus shards; never upload or enable production.
Requires complete, provenance-tracked database and explicit export attestation.
"""
import argparse
import datetime as dt
import hashlib
import json
import os
import re
import shutil
import sqlite3
import tempfile
from pathlib import Path
from dialnet_index import get
from dialnet_oai import ENDPOINT

MAX_SHARD_RECORDS=1000
MAX_SHARD_BYTES=2*1024*1024
MAX_RECORD_BYTES=64*1024
MAX_SHARDS=10000
TERMS="https://dialnet.unirioja.es/info/derechosOAI"
FIELDS=("title","creator","date","source","identifier","relation","language","rights","type")
HEX=re.compile(r"^[0-9a-f]{64}$")


def canonical(value):
    return (json.dumps(value,sort_keys=True,ensure_ascii=False,separators=(",",":"),allow_nan=False)+"\n").encode("utf-8")


def digest(data):
    return hashlib.sha256(data).hexdigest()


def valid_hash(value):
    return isinstance(value,str) and HEX.fullmatch(value) is not None


def validate_approval(approval,set_spec):
    if not isinstance(approval,dict) or approval.get("provider")!="dialnet" or approval.get("termsUrl")!=TERMS:
        raise ValueError("Invalid export attestation")
    if approval.get("localCorpusExportApproved") is not True or approval.get("approvedSet")!=set_spec:
        raise ValueError("Local export scope not approved")
    if not isinstance(approval.get("reviewReference"),str) or not approval["reviewReference"].strip():
        raise ValueError("Document terms review")
    approved=approval.get("harvestApprovalHashes")
    if not isinstance(approved,list) or not approved or not all(valid_hash(x) for x in approved):
        raise ValueError("Harvest approval hashes required")
    return set(approved)


def provenance(db,approved,set_spec):
    cp=get(db,"checkpoint")
    total=get(db,"totalPages")
    if get(db,"schema")!=1 or not isinstance(cp,dict) or cp.get("complete") is not True or cp.get("next") is not None:
        raise ValueError("Incomplete or incompatible source")
    if type(total) is not int or total<1 or get(db,"untrackedPages")!=0:
        raise ValueError("Untracked or legacy page history")
    rows=db.execute("SELECT payload FROM page_evidence ORDER BY seq")
    h=hashlib.sha256()
    count=0
    last=None
    for (raw,) in rows:
        ev=json.loads(raw)
        if ev.get("provider")!="dialnet" or ev.get("endpoint")!=ENDPOINT or ev.get("set")!=set_spec:
            raise ValueError("Unexpected provenance scope")
        if ev.get("approvalSha256") not in approved or not all(valid_hash(ev.get(k)) for k in ("requestSha256","responseSha256")):
            raise ValueError("Unapproved or invalid provenance")
        observed=dt.datetime.fromisoformat(ev["observedAt"].replace("Z","+00:00"))
        if observed.tzinfo is None or observed>dt.datetime.now(dt.timezone.utc):
            raise ValueError("Invalid observation timestamp")
        last=max(last,observed) if last else observed
        h.update(canonical(ev))
        count+=1
    if count!=total:
        raise ValueError("Incomplete provenance ledger")
    return {"pages":count,"ledgerSha256":h.hexdigest(),"observedAt":last.isoformat()}


def project_record(raw,key):
    r=json.loads(raw)
    if r.get("provider")!="dialnet" or r.get("schema_version")!=1 or r.get("oai_id")!=key:
        raise ValueError("Invalid record identity")
    out={k:r[k] for k in ("provider","schema_version","oai_id","datestamp","status")}
    if r["status"]=="deleted":
        return out
    if r["status"]!="active":
        raise ValueError("Invalid record state")
    m=r.get("metadata")
    if not isinstance(m,dict):
        raise ValueError("Missing metadata")
    out["metadata"]={}
    for field in FIELDS:
        values=m.get(field,[])
        if not isinstance(values,list) or not all(isinstance(x,str) for x in values):
            raise ValueError("Malformed bibliographic field")
        out["metadata"][field]=values
    out["record_url"]=r.get("record_url")
    out["record_url_candidates"]=r.get("record_url_candidates",[])
    if not isinstance(out["record_url_candidates"],list) or not all(isinstance(v,str) for v in out["record_url_candidates"]):
        raise ValueError("Invalid URL candidates")
    return out


def export_corpus(db,approval,destination,*,shard_records=MAX_SHARD_RECORDS):
    if type(shard_records) is not int or not 1<=shard_records<=MAX_SHARD_RECORDS:
        raise ValueError("Invalid shard size")
    destination=Path(destination)
    if destination.exists() or destination.is_symlink():
        raise ValueError("Destination already exists; releases are immutable")
    destination.parent.mkdir(parents=True,exist_ok=True)
    stage=Path(tempfile.mkdtemp(prefix=".dialnet-stage-",dir=destination.parent))
    try:
        db.execute("BEGIN")
        try:
            set_spec=get(db,"set")
            approved=validate_approval(approval,set_spec)
            evidence=provenance(db,approved,set_spec)
            shards=[]
            buf=[]
            size=2
            counts={"active":0,"deleted":0}
            def flush():
                nonlocal buf,size
                if not buf:return
                if len(shards)>=MAX_SHARDS:raise ValueError("Shard count limit")
                data=b"["+b",".join(buf)+b"]"
                name="records-%05d.json"%len(shards)
                (stage/name).write_bytes(data)
                shards.append({"file":name,"sha256":digest(data),"bytes":len(data),"records":len(buf)})
                buf=[]
                size=2
            for key,raw in db.execute("SELECT id,payload FROM records ORDER BY id"):
                item=project_record(raw,key)
                b=canonical(item).rstrip(b"\n")
                if len(b)>MAX_RECORD_BYTES:raise ValueError("Oversized record")
                if buf and (len(buf)>=shard_records or size+len(b)+1>MAX_SHARD_BYTES):flush()
                buf.append(b)
                size+=len(b)+1
                counts[item["status"]]+=1
            flush()
            content={"provider":"dialnet","schemaVersion":1,"format":"dialnet-local-corpus-v1",
                     "scope":{"set":set_spec,"completeSubmittedPages":True,"globalCoverage":"unknown"},
                     "provenance":evidence,"counts":counts,"shards":shards,
                     "publication":"disabled","exportApprovalSha256":digest(canonical(approval))}
            content["id"]="dialnet-"+digest(canonical(content))
            (stage/"manifest.json").write_bytes(canonical(content))
        finally:
            db.rollback()
        # Same-filesystem rename; never intentionally replace a prior release.
        if destination.exists() or destination.is_symlink():
            raise ValueError("Destination appeared during export")
        os.rename(stage,destination)
        return content
    finally:
        if stage.exists():shutil.rmtree(stage)


def verify_corpus(directory):
    directory=Path(directory)
    manifest=json.loads((directory/"manifest.json").read_bytes())
    identity=manifest.pop("id",None)
    if identity!="dialnet-"+digest(canonical(manifest)):
        raise ValueError("Manifest identity mismatch")
    if manifest.get("format")!="dialnet-local-corpus-v1" or manifest.get("provider")!="dialnet" or manifest.get("publication")!="disabled":
        raise ValueError("Unexpected manifest")
    shards=manifest["shards"]
    if len(shards)>MAX_SHARDS:raise ValueError("Too many shards")
    counts={"active":0,"deleted":0}
    previous=None
    for i,shard in enumerate(shards):
        expected="records-%05d.json"%i
        if shard.get("file")!=expected:raise ValueError("Unexpected shard path")
        path=directory/expected
        if path.is_symlink():raise ValueError("Symlink not allowed")
        with path.open("rb") as f:data=f.read(MAX_SHARD_BYTES+1)
        if len(data)>MAX_SHARD_BYTES or len(data)!=shard["bytes"] or digest(data)!=shard["sha256"]:
            raise ValueError("Shard integrity mismatch")
        records=json.loads(data)
        if not isinstance(records,list) or len(records)!=shard["records"] or not 1<=len(records)<=MAX_SHARD_RECORDS:
            raise ValueError("Shard cardinality mismatch")
        for record in records:
            key=record["oai_id"]
            if not isinstance(key,str) or (previous is not None and key<=previous):
                raise ValueError("Duplicate or unsorted record identity")
            project_record(json.dumps(record),key)
            counts[record["status"]]+=1
            previous=key
    if counts!=manifest["counts"]:raise ValueError("Record totals mismatch")
    return {"id":identity,"counts":counts,"shards":len(shards),"integrity":"verified","publication":"disabled"}


def main():
    p=argparse.ArgumentParser(description=__doc__)
    p.add_argument("--db",type=Path)
    p.add_argument("--approval",type=Path)
    p.add_argument("--output",type=Path)
    p.add_argument("--verify",type=Path)
    a=p.parse_args()
    try:
        if a.verify:
            if a.db or a.approval or a.output:raise ValueError("Use verification separately")
            result=verify_corpus(a.verify)
        else:
            if not (a.db and a.approval and a.output):raise ValueError("Explicit DB, approval and output required")
            repo=Path(__file__).resolve().parents[2]
            if repo==a.output.resolve() or repo in a.output.resolve().parents:
                raise ValueError("Corpus output must be outside repository")
            with a.approval.open("rb") as f:raw=f.read(256*1024+1)
            if len(raw)>256*1024:raise ValueError("Approval file too large")
            db=sqlite3.connect(a.db.resolve().as_uri()+"?mode=ro",uri=True)
            try:result=export_corpus(db,json.loads(raw),a.output)
            finally:db.close()
        print(json.dumps(result,ensure_ascii=False,indent=2))
    except (ValueError,OSError,sqlite3.Error,KeyError,TypeError) as exc:
        p.exit(1,"Dialnet export: "+str(exc)+"\n")
if __name__=="__main__":
    main()
