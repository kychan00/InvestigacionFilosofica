"""Dialnet OAI-PMH adapter. Offline by default; network probe is bounded.

No full-text downloads, no browser traffic, no publication of harvested metadata.
"""
import argparse
import json
import re
import urllib.error
import urllib.parse
import urllib.request
import xml.etree.ElementTree as ET
from pathlib import Path

ENDPOINT = "https://dialnet.unirioja.es/oai/OAIHandler"
OAI = "http://www.openarchives.org/OAI/2.0/"
DC = "http://purl.org/dc/elements/1.1/"
OAI_DC = "http://www.openarchives.org/OAI/2.0/oai_dc/"
MAX_BYTES = 8 * 1024 * 1024
NS = {"o": OAI, "dc": DC, "odc": OAI_DC}


class ProtocolError(ValueError):
    pass


def request_url(verb, *, set_spec=None, token=None, identifier=None):
    if verb not in {"Identify", "ListSets", "ListRecords", "GetRecord"}:
        raise ValueError("Unsupported verb")
    params = {"verb": verb}
    if token is not None:
        if verb not in {"ListSets", "ListRecords"} or not token or set_spec is not None or identifier is not None:
            raise ValueError("Invalid continuation")
        params["resumptionToken"] = token
    elif verb == "ListRecords":
        if not set_spec or identifier is not None:
            raise ValueError("An explicit set is required")
        params.update(metadataPrefix="oai_dc", set=set_spec)
    elif verb == "GetRecord":
        if not identifier or set_spec is not None:
            raise ValueError("An explicit identifier is required")
        params.update(metadataPrefix="oai_dc", identifier=identifier)
    elif set_spec is not None or identifier is not None:
        raise ValueError("Unexpected parameters")
    return ENDPOINT + "?" + urllib.parse.urlencode(params)


def parse_envelope(payload, verb):
    if len(payload) > MAX_BYTES:
        raise ProtocolError("Oversized XML")
    try:
        xml = payload.decode("utf-8-sig", errors="strict")
        if "\x00" in xml or re.search(r"<!\s*(DOCTYPE|ENTITY)\b", xml, re.I):
            raise ProtocolError("DTD/entities or invalid encoding rejected")
        root = ET.fromstring(xml)
    except (UnicodeError, ET.ParseError) as exc:
        raise ProtocolError("Invalid XML") from exc
    if root.tag != "{" + OAI + "}OAI-PMH":
        raise ProtocolError("Unexpected OAI envelope")
    errors = root.findall("o:error", NS)
    if errors:
        codes = [e.get("code", "unknown") for e in errors]
        if codes == ["noRecordsMatch"] and verb == "ListRecords":
            return None
        raise ProtocolError("OAI error: " + ", ".join(codes))
    body = root.find("o:" + verb, NS)
    if body is None:
        raise ProtocolError("Missing " + verb)
    return body


def values(node, name):
    if node is None:
        return []
    return list(dict.fromkeys(
        " ".join("".join(e.itertext()).split())
        for e in node.findall("dc:" + name, NS)
        if "".join(e.itertext()).strip()
    ))


def continuation(body):
    node = body.find("o:resumptionToken", NS)
    return (node.text or "").strip() or None if node is not None else None


def parse_sets(payload):
    body = parse_envelope(payload, "ListSets")
    sets = []
    for entry in body.findall("o:set", NS):
        spec = (entry.findtext("o:setSpec", "", NS)).strip()
        name = (entry.findtext("o:setName", "", NS)).strip()
        if not spec or not name:
            raise ProtocolError("Incomplete set")
        sets.append({"spec": spec, "name": name})
    return {"sets": sets, "next_token": continuation(body)}


def official_record_url(identifier):
    try:
        parts = urllib.parse.urlsplit(identifier)
        if (parts.scheme not in {"https", "http"} or parts.netloc.lower() != "dialnet.unirioja.es"
                or parts.path != "/servlet/articulo" or parts.fragment):
            return None
        query = urllib.parse.parse_qs(parts.query)
        codes = query.get("codigo", [])
        if len(codes) == 1 and re.fullmatch(r"[0-9]{1,20}", codes[0]):
            return "https://dialnet.unirioja.es/servlet/articulo?codigo=" + codes[0]
    except ValueError:
        pass
    return None


def normalize_record(record):
    header = record.find("o:header", NS)
    if header is None:
        raise ProtocolError("Missing record header")
    identifier = header.findtext("o:identifier", "", NS).strip()
    datestamp = header.findtext("o:datestamp", "", NS).strip()
    if not identifier or not datestamp:
        raise ProtocolError("Incomplete record identity")
    result = {"schema_version": 1, "provider": "dialnet", "oai_id": identifier,
              "datestamp": datestamp, "sets": [e.text for e in header.findall("o:setSpec", NS) if e.text]}
    if header.get("status") == "deleted":
        return dict(result, status="deleted")
    metadata = record.find("o:metadata/odc:dc", NS)
    if metadata is None:
        raise ProtocolError("Missing Dublin Core metadata")
    fields = {k: values(metadata, k) for k in (
        "title", "creator", "date", "source", "identifier", "relation", "language", "rights", "type"
    )}
    urls = list(dict.fromkeys(
        url for value in fields["identifier"] + fields["relation"]
        if (url := official_record_url(value))
    ))
    return dict(result, status="active", metadata=fields,
                record_url=urls[0] if len(urls) == 1 else None,
                record_url_candidates=urls, match_status="unverified")


def parse_records(payload, verb="ListRecords"):
    if verb not in {"ListRecords", "GetRecord"}:
        raise ValueError("Invalid record verb")
    body = parse_envelope(payload, verb)
    if body is None:
        return {"records": [], "next_token": None}
    records = [normalize_record(e) for e in body.findall("o:record", NS)]
    if not records:
        raise ProtocolError("Unexpected empty record response")
    if verb == "GetRecord" and len(records) != 1:
        raise ProtocolError("Unexpected GetRecord cardinality")
    return {"records": records, "next_token": continuation(body)}


class NoRedirect(urllib.request.HTTPRedirectHandler):
    def redirect_request(self, req, fp, code, msg, headers, newurl):
        return None


def probe(verb, timeout=15):
    """One read-only request, no retry, no redirects, no bulk harvesting."""
    if verb not in {"Identify", "ListSets"}:
        raise ValueError("Probe supports discovery only")
    req = urllib.request.Request(request_url(verb), headers={
        "User-Agent": "InvestigacionFilosofica/1.0 (OAI-PMH metadata discovery)",
        "Accept": "application/xml, text/xml",
        "Accept-Encoding": "identity",
    })
    opener = urllib.request.build_opener(NoRedirect())
    try:
        with opener.open(req, timeout=timeout) as response:
            if response.headers.get_content_type() not in {"application/xml", "text/xml"}:
                raise ProtocolError("Unexpected response content type")
            payload = response.read(MAX_BYTES + 1)
    except urllib.error.HTTPError as exc:
        raise ProtocolError("HTTP {} (Retry-After: {}); stopped".format(
            exc.code, exc.headers.get("Retry-After", "not supplied"))) from exc
    except (OSError, urllib.error.URLError) as exc:
        raise ProtocolError("Provider unavailable; stopped") from exc
    return payload


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    group = parser.add_mutually_exclusive_group(required=True)
    group.add_argument("--probe", choices=["Identify", "ListSets"])
    group.add_argument("--xml", type=Path)
    parser.add_argument("--verb", choices=["Identify", "ListSets", "ListRecords", "GetRecord"], default="ListRecords")
    args = parser.parse_args()
    try:
        verb = args.probe or args.verb
        if args.probe:
            payload = probe(verb)
        else:
            with args.xml.open("rb") as f:
                payload = f.read(MAX_BYTES + 1)
        if verb == "ListSets":
            result = parse_sets(payload)
        elif verb == "Identify":
            body = parse_envelope(payload, verb)
            result = {key: body.findtext("o:" + key, "", NS)
                      for key in ("repositoryName", "baseURL", "protocolVersion", "deletedRecord", "granularity")}
        else:
            result = parse_records(payload, verb)
        print(json.dumps(result, ensure_ascii=False, indent=2))
    except (ProtocolError, OSError) as exc:
        parser.exit(1, "Dialnet: " + str(exc) + "\n")


if __name__ == "__main__":
    main()
