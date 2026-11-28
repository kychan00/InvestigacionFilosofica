import unittest
from unittest.mock import patch
from scripts.cucsh import update_protrepsis_31 as u


class ProtrepsisIssueUpdateTest(unittest.TestCase):
    def test_index_excludes_external_and_pdf_links(self):
        p = u.IssueIndex()
        p.feed('<h1>Núm. 31 (2026)</h1><h2>Artículos</h2>'
               '<a href="/index.php/prot/article/view/900">Título</a>'
               '<a href="/index.php/prot/article/view/900/1000">PDF</a>'
               '<a href="https://example.com/index.php/prot/article/view/999">External</a>'
               '<h2>Temperie</h2><a href="/index.php/prot/article/view/901">Texto</a>')
        self.assertEqual(p.articles, {"900": "Artículos", "901": "Temperie"})
        self.assertEqual(p.headings, ["Núm. 31 (2026)"])

    def test_additive_and_idempotent(self):
        p = u.IssueIndex()
        p.headings = ["Núm. 31 (2026)"]
        p.articles = {"900": "Artículos", "901": "Temperie"}
        old = {"id": "old", "journal": "Protrepsis", "sourceId": "oai:example:article/899",
               "urls": {"canonical": u.ISSUE_URL.replace("issue/view/29", "article/view/899")}}
        other = {"id": "other", "journal": "Sincronía"}
        data = {"records": [old, other]}
        rec = {"id": "new", "sourceId": "oai:example:article/900", "journal": "Protrepsis",
               "doi": "10.32870/prot.i31.900", "title": "Example", "year": 2026,
               "authors": [{"name": "Example"}],
               "urls": {"canonical": u.ISSUE_URL.replace("issue/view/29", "article/view/900")}}
        with patch.object(u, "get_record", side_effect=lambda *a: dict(rec)), \
             patch.object(u, "validate_snapshot"), \
             patch.object(u.h, "enrich_protrepsis_editorial_keywords"), \
             patch.object(u.h, "apply_curated_protrepsis_editorial_keywords"):
            updated = u.add_issue(data, p, "endpoint")
            self.assertEqual(updated["records"][0], old)
            self.assertEqual(updated["records"][2], other)
            self.assertEqual(updated["records"][1]["issueNumber"], 31)
            self.assertEqual(u.add_issue(updated, p, "endpoint"), updated)
            with self.assertRaises(RuntimeError):
                u.identifier_prefix([])

    def test_verified_manifest_offline_import(self):
        verified = u.load_verified()
        self.assertEqual(len(verified), 14)
        self.assertEqual(sum(len(r["authors"]) for r in verified.values()), 23)
        self.assertEqual(sum(bool(a.get("orcid")) for r in verified.values() for a in r["authors"]), 20)
        self.assertEqual(sum(len(r["keywords"]) for r in verified.values()), 73)
        self.assertNotIn("581", verified)
        self.assertEqual({aid for aid, r in verified.items() if r["section"] == "Ensayos"}, {"536", "527"})
        index = u.IssueIndex()
        index.headings = ["Núm. 31 (2026)"]
        index.articles = {**{aid: r["section"] for aid, r in verified.items()}, "581": "Editorial"}
        old = {"id": "old", "journal": "Protrepsis", "sourceId": "oai:example:article/899",
               "urls": {"canonical": u.ISSUE_URL.replace("issue/view/29", "article/view/899")}}
        data = {"records": [old]}
        with patch.object(u, "validate_snapshot"), patch.object(u, "get_record") as remote:
            updated = u.add_issue(data, index, None, verified)
            self.assertEqual(updated["records"][0], old)
            self.assertEqual(len(updated["records"]), 15)
            self.assertTrue(all(r["doi"] is None for r in updated["records"][1:]))
            self.assertTrue(all(r["editorialKeywordSource"] == "verified-publication" for r in updated["records"][1:]))
            self.assertEqual(u.add_issue(updated, index, None, verified), updated)
            self.assertEqual(sum(r.get("section") == "Ensayos" for r in updated["records"]), 2)
            remote.assert_not_called()


if __name__ == "__main__":
    unittest.main()
