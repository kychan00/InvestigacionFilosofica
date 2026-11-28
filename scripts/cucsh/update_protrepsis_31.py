#!/usr/bin/env python3
"""Append the officially indexed Protrepsis issue without refreshing other journals."""
import argparse
import json
import re
import urllib.parse
import xml.etree.ElementTree as ET
from html.parser import HTMLParser
from pathlib import Path

from scripts.cucsh import harvest as h
from scripts.cucsh.validate_update import validate_snapshot

ISSUE_PATH = "/index.php/prot/issue/view/29"
HOST = "protrepsis.cucsh.udg.mx"
ISSUE_URL = "https://" + HOST + ISSUE_PATH
SOURCE = next(s for s in h.SOURCES if s["id"] == "protrepsis")
EXPECTED_ISSUE = 31
VERIFIED_PATH = h.ROOT / "src/data/protrepsis-31-verified.json"
EDITORIAL_IDS = {"581"}
ISSUE_RE = re.compile(r"\b(?:n[úu]m(?:ero)?\.?|issue|no\.?)\s*[:#.]?\s*(\d+)\b", re.I)
DOI_RE = re.compile(r"^10\.32870/prot\.i(\d+)\.(\d+)$", re.I)


class IssueIndex(HTMLParser):
    def __init__(self):
        super().__init__(convert_charrefs=True)
        self.articles = {}
        self.headings = []
        self.section = ""
        self.capture = None
        self.parts = []

    def handle_starttag(self, tag, attrs):
        if tag in ("h1", "h2", "title"):
            self.capture = tag
            self.parts = []
        if tag != "a":
            return
        href = dict(attrs).get("href", "")
        url = urllib.parse.urlsplit(urllib.parse.urljoin(ISSUE_URL, href))
        if url.hostname not in (HOST, "www." + HOST):
            return
        m = re.fullmatch(r"/index\.php/prot/article/view/(\d+)/?", url.path)
        if m:
            self.articles.setdefault(m.group(1), self.section)

    def handle_data(self, data):
        if self.capture:
            self.parts.append(data)

    def handle_endtag(self, tag):
        if tag == self.capture:
            value = " ".join(" ".join(self.parts).split())
            if tag == "h2":
                self.section = value
            else:
                self.headings.append(value)
            self.capture = None


def fetch_index():
    failures = []
    for scheme in ("https", "http"):
        try:
            parser = IssueIndex()
            parser.feed(h.request_bytes(scheme + "://" + HOST + ISSUE_PATH, timeout=35).decode("utf-8", errors="replace"))
            numbers = {int(m.group(1)) for heading in parser.headings for m in ISSUE_RE.finditer(heading)}
            if numbers != {EXPECTED_ISSUE} or not parser.articles:
                raise RuntimeError(f"Unexpected issue heading or empty index: {parser.headings}")
            return parser
        except Exception as exc:
            failures.append(str(exc))
    raise RuntimeError(f"Official issue not verified: {failures}")


def identifier_prefix(records):
    prefixes = set()
    for record in records:
        if record.get("journal") != "Protrepsis":
            continue
        source_id = record.get("sourceId") or ""
        article = h.article_id_from_url((record.get("urls") or {}).get("canonical"))
        if article and source_id.startswith("oai:") and source_id.endswith("/" + article):
            prefixes.add(source_id[:-len(article)])
    if len(prefixes) != 1:
        raise RuntimeError(f"Expected a unique OAI identifier prefix, found {prefixes}")
    return next(iter(prefixes))


def get_record(endpoint, identifier):
    url = endpoint + "?" + urllib.parse.urlencode({
        "verb": "GetRecord", "metadataPrefix": "oai_dc", "identifier": identifier,
    })
    root = ET.fromstring(h.request_bytes(url, timeout=35))
    error = root.find(f"{{{h.OAI}}}error")
    if error is not None:
        raise RuntimeError(f"OAI error for {identifier}: {error.get('code')} {error.text}")
    element = root.find(f".//{{{h.OAI}}}record")
    if element is None:
        raise RuntimeError(f"Missing OAI record: {identifier}")
    record = h.parse_oai_record(element, SOURCE)
    if not record or record.get("sourceId") != identifier:
        raise RuntimeError(f"Missing or mismatched metadata: {identifier}")
    return record


def load_verified():
    data = json.loads(VERIFIED_PATH.read_text(encoding="utf-8"))
    if data["issue"] != EXPECTED_ISSUE or data["coverage"] != "partial-verified-publication":
        raise RuntimeError("Invalid verified publication manifest")
    records = {r["articleId"]: r for r in data["articles"]}
    if len(records) != len(data["articles"]) or set(records) & EDITORIAL_IDS:
        raise RuntimeError("Duplicate or editorial IDs in verified manifest")
    return records


def apply_verified(record, evidence):
    title = evidence["title"]
    record["titleVariants"] = h.unique_strings([title, *(record.get("titleVariants") or [])])
    record["title"] = title
    record["authors"] = evidence["authors"]
    abstract = evidence["abstract"]
    record["abstract"] = abstract
    record["abstractVariants"] = h.unique_strings([abstract, *(record.get("abstractVariants") or [])])
    record["editorialKeywords"] = evidence["keywords"]
    record["editorialKeywordSource"] = "verified-publication"
    record["editorialKeywordEvidence"] = evidence["evidence"]
    record["subjects"] = h.unique_strings([*(record.get("subjects") or []), *evidence["keywords"]])
    record["bibliographicSources"] = h.unique_strings([
        f"Protrepsis; Núm. 31 (2026): Noviembre 2026 - Abril 2027; {evidence['pages']}",
        "2007-9273",
        *(record.get("bibliographicSources") or []),
    ])
    record["publicationEvidence"] = evidence["evidence"]
    if evidence.get("licenseUrl"):
        record["rights"] = h.unique_strings([*(record.get("rights") or []), evidence["licenseUrl"]])
    record["urls"]["relations"] = h.unique_strings([evidence["evidence"], *(record["urls"].get("relations") or [])])
    return record


def verified_record(prefix, evidence):
    aid = evidence["articleId"]
    source_id = prefix + aid
    # Match existing stable OJS identifiers. No OAI datestamp or DOI is asserted.
    return apply_verified({
        "id": "cucsh:protrepsis:" + source_id,
        "sourceId": source_id,
        "oaiDatestamp": None,
        "sourceIdEvidence": "inferred-from-existing-ojs-identifier-convention",
        "journal": "Protrepsis",
        "title": evidence["title"],
        "year": 2026,
        "date": None,
        "type": "journal-article",
        "language": "es",
        "languages": ["es"],
        "doi": None,
        "publisher": "Universidad de Guadalajara",
        "rights": [],
        "urls": {"canonical": "http://" + HOST + "/index.php/prot/article/view/" + aid,
                 "doi": None, "relations": []},
        "metadataSource": "verified-publication",
    }, evidence)


def add_issue(dataset, index, endpoint, verified=None):
    verified = verified or {}
    old = dataset["records"]
    prefix = identifier_prefix(old)
    ids = {r["id"] for r in old}
    dois = {str(r.get("doi") or "").lower() for r in old if r.get("doi")}
    article_ids = {h.article_id_from_url((r.get("urls") or {}).get("canonical"))
                   for r in old if r.get("journal") == "Protrepsis"}
    additions = []
    excluded = []
    existing = []
    for article_id, section in index.articles.items():
        if article_id in EDITORIAL_IDS or "editorial" in section.casefold() or "temperie" in section.casefold():
            excluded.append((article_id, "Editorial" if article_id in EDITORIAL_IDS or "editorial" in section.casefold() else "Temperie"))
            continue
        record = (get_record(endpoint, prefix + article_id) if endpoint else verified_record(prefix, verified[article_id]))
        if record.get("_excluded") or h.is_temperie_record(record):
            excluded.append((article_id, record.get("reason", "Temperie")))
            continue
        if h.article_id_from_url((record.get("urls") or {}).get("canonical")) != article_id:
            raise RuntimeError(f"OAI canonical URL mismatch: {article_id}")
        doi = str(record.get("doi") or "").lower()
        match = DOI_RE.fullmatch(doi)
        if doi and (not match or int(match.group(1)) != EXPECTED_ISSUE or match.group(2) != article_id):
            raise RuntimeError(f"DOI does not match issue/index: {doi}")
        if not record.get("authors") or not record.get("title") or record.get("year") != 2026:
            raise RuntimeError(f"Missing author/title or unexpected year: {article_id}")
        if record["id"] in ids or article_id in article_ids or (doi and doi in dois):
            prior = [r for r in old if r.get("id") == record["id"] or
                     (doi and str(r.get("doi") or "").lower() == doi)]
            if len(prior) != 1 or prior[0].get("journal") != "Protrepsis" or h.article_id_from_url((prior[0].get("urls") or {}).get("canonical")) != article_id:
                raise RuntimeError(f"Conflicting existing record: {article_id}")
            existing.append(article_id)
            continue
        if article_id in verified:
            record = apply_verified(record, verified[article_id])
        record.update(issue=str(EXPECTED_ISSUE), issueLabel=str(EXPECTED_ISSUE),
                      issueNumber=EXPECTED_ISSUE, issueNumbers=[EXPECTED_ISSUE],
                      issueTitle=" | ".join(index.headings), section=(verified.get(article_id, {}).get("section") or section or None))
        ids.add(record["id"])
        article_ids.add(article_id)
        if doi:
            dois.add(doi)
        additions.append(record)
    if not additions and not existing:
        raise RuntimeError("No eligible articles in official issue")
    if endpoint:
        h.enrich_protrepsis_editorial_keywords(additions)
        h.apply_curated_protrepsis_editorial_keywords(additions)
    # Preserve every existing record and its order, including historical curation.
    pos = max(i for i, r in enumerate(old) if r.get("journal") == "Protrepsis") + 1
    result = {**dataset, "records": old[:pos] + additions + old[pos:]}
    validate_snapshot(result, "Protrepsis issue update")
    assert [r for r in result["records"] if r["id"] not in {a["id"] for a in additions}] == old
    print(json.dumps({"official_index": ISSUE_URL, "issue": EXPECTED_ISSUE,
                      "coverage": "official-index" if endpoint else "partial-verified-publication",
                      "indexed": len(index.articles), "added": len(additions),
                      "existing": existing, "excluded": excluded,
                      "with_editorial_keywords": sum(bool(r.get("editorialKeywords")) for r in additions),
                      "articles": [{"title": r["title"], "doi": r.get("doi"),
                                    "id": r["id"]} for r in additions]}, ensure_ascii=False, indent=2))
    return result


def main():
    p = argparse.ArgumentParser()
    p.add_argument("--output", type=Path, default=h.DEFAULT_OUTPUT)
    p.add_argument("--offline", action="store_true", help="Import only evidence-backed publication metadata; no network calls.")
    args = p.parse_args()
    data = json.loads(args.output.read_text(encoding="utf-8"))
    validate_snapshot(data, "Previous snapshot")
    verified = load_verified()
    try:
        if args.offline:
            raise RuntimeError("Offline import explicitly selected")
        index = fetch_index()
        if not set(verified).issubset(index.articles):
            raise RuntimeError("Official index missing known publication IDs")
        endpoint, _ = h.choose_endpoint(SOURCE)
        updated = add_issue(data, index, endpoint, verified)
    except (OSError, RuntimeError, ET.ParseError) as exc:
        print(f"WARNING: live issue ingestion unavailable: {exc}")
        print("PARTIAL COVERAGE: using verified publication metadata only; no DOI inferred.")
        index = IssueIndex()
        index.headings = ["Núm. 31 (2026): Noviembre 2026 - Abril 2027"]
        index.articles = {aid: r.get("section", "") for aid, r in verified.items()}
        updated = add_issue(data, index, None, verified)
    # Verify every supplied publication, including any already present in the snapshot.
    by_article = {h.article_id_from_url((r.get("urls") or {}).get("canonical")): r
                  for r in updated["records"] if r.get("journal") == "Protrepsis"}
    for aid, evidence in verified.items():
        r = by_article.get(aid)
        if not r or r.get("issueNumber") != EXPECTED_ISSUE or r.get("editorialKeywords") != evidence["keywords"] or r.get("section") != evidence["section"]:
            raise RuntimeError(f"Verified publication missing or mismatched: {aid}")
    if updated != data:
        args.output.write_text(h.serialize_dataset(updated), encoding="utf-8")


if __name__ == "__main__":
    main()
