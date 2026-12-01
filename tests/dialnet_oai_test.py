import sys
import unittest
from pathlib import Path
from urllib.parse import parse_qs, urlsplit

sys.path.insert(0, str(Path(__file__).resolve().parents[1] / "scripts" / "recovery"))
import dialnet_oai as d


def xml(body):
    return (f'<OAI-PMH xmlns="{d.OAI}" xmlns:dc="{d.DC}" xmlns:odc="{d.OAI_DC}">'
            + body + '</OAI-PMH>').encode()


HEADER = "<header><identifier>oai:fixture:1</identifier><datestamp>2026-01-01</datestamp><setSpec>fixture</setSpec></header>"
META = """<metadata><odc:dc>
<dc:title>Ética y razón</dc:title><dc:title>Ethics and reason</dc:title>
<dc:creator>Pérez, Ana</dc:creator><dc:creator>García, Luis</dc:creator>
<dc:date>2020</dc:date><dc:source>Revista de ejemplo</dc:source>
<dc:identifier>10.1234/fixture</dc:identifier>
<dc:identifier>http://dialnet.unirioja.es/servlet/articulo?codigo=123</dc:identifier>
<dc:relation>https://dialnet.unirioja.es.evil.example/servlet/articulo?codigo=999</dc:relation>
<dc:rights>Fixture only</dc:rights>
</odc:dc></metadata>"""


class DialnetTests(unittest.TestCase):
    def test_continuation_exclusive_and_encoded(self):
        query = parse_qs(urlsplit(d.request_url("ListRecords", token="a+b&c")).query)
        self.assertEqual(query, {"verb": ["ListRecords"], "resumptionToken": ["a+b&c"]})
        with self.assertRaises(ValueError):
            d.request_url("ListRecords", token="abc", set_spec="s")
        with self.assertRaises(ValueError):
            d.request_url("ListRecords")

    def test_discovery_preserves_actual_set_id(self):
        result = d.parse_sets(xml("<ListSets><set><setSpec>x:1</setSpec><setName>Filosofía</setName></set><resumptionToken>next</resumptionToken></ListSets>"))
        self.assertEqual(result, {"sets": [{"spec": "x:1", "name": "Filosofía"}], "next_token": "next"})

    def test_metadata_provenance_and_variants(self):
        result = d.parse_records(xml("<ListRecords><record>" + HEADER + META + "</record></ListRecords>"))
        r = result["records"][0]
        self.assertEqual(r["metadata"]["title"], ["Ética y razón", "Ethics and reason"])
        self.assertEqual(r["metadata"]["creator"], ["Pérez, Ana", "García, Luis"])
        self.assertEqual(r["metadata"]["rights"], ["Fixture only"])
        self.assertEqual(r["record_url"], "https://dialnet.unirioja.es/servlet/articulo?codigo=123")
        self.assertEqual(r["match_status"], "unverified")
        self.assertEqual(r["oai_id"], "oai:fixture:1")
        self.assertIsNone(result["next_token"])

    def test_deleted_record(self):
        deleted = HEADER.replace("<header>", '<header status="deleted">')
        r = d.parse_records(xml("<ListRecords><record>" + deleted + "</record></ListRecords>"))["records"][0]
        self.assertEqual(r["status"], "deleted")
        self.assertNotIn("record_url", r)

    def test_no_records_vs_provider_error(self):
        self.assertEqual(d.parse_records(xml('<error code="noRecordsMatch"/>')), {"records": [], "next_token": None})
        with self.assertRaises(d.ProtocolError):
            d.parse_records(xml('<error code="badResumptionToken"/>'))

    def test_reject_unsafe_or_unexpected_xml(self):
        for payload in [b"<html/>", b"<broken", b"<!DOCTYPE x [<!ENTITY a 'b'>]><x/>",
                        b"\x00", b"x" * (d.MAX_BYTES + 1)]:
            with self.subTest(payload=payload[:20]), self.assertRaises(d.ProtocolError):
                d.parse_records(payload)

    def test_official_link_validation(self):
        for url in ["javascript:alert(1)", "https://evil.example/servlet/articulo?codigo=1",
                    "https://dialnet.unirioja.es@evil.example/servlet/articulo?codigo=1",
                    "https://dialnet.unirioja.es/servlet/articulo?codigo=1&codigo=2",
                    "https://dialnet.unirioja.es/descarga/articulo/1.pdf"]:
            self.assertIsNone(d.official_record_url(url))

    def test_conflicting_links_not_promoted(self):
        metadata = META.replace("</odc:dc>", "<dc:relation>https://dialnet.unirioja.es/servlet/articulo?codigo=456</dc:relation></odc:dc>")
        r = d.parse_records(xml("<ListRecords><record>" + HEADER + metadata + "</record></ListRecords>"))["records"][0]
        self.assertIsNone(r["record_url"])
        self.assertEqual(len(r["record_url_candidates"]), 2)

    def test_incomplete_response_fails(self):
        for body in ["<ListRecords/>", "<ListRecords><record/></ListRecords>", "<ListRecords><record>" + HEADER + "</record></ListRecords>"]:
            with self.assertRaises(d.ProtocolError):
                d.parse_records(xml(body))


if __name__ == "__main__":
    unittest.main()
