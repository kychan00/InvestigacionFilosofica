import sys
import unittest
from pathlib import Path
from urllib.parse import urlsplit
from unittest.mock import patch

sys.path.insert(0, str(Path(__file__).resolve().parents[1] / "scripts" / "recovery"))
import doi_health as d

DOI = "10.1234/example"

class DoiHealthTest(unittest.TestCase):
    def test_input_and_fixed_host(self):
        self.assertEqual(d.normalize_doi("https://doi.org/" + DOI), DOI)
        for bad in ["https://evil.example/a", "10.1234/../a", "10.1234/a\nb", "", None]:
            self.assertIsNone(d.normalize_doi(bad))
        u = urlsplit(d.request_url("10.1234/a?b#c%"))
        self.assertEqual(u.netloc, "doi.org")
        self.assertEqual(u.path, "/api/handles/10.1234/a%3Fb%23c%25")
        self.assertFalse(u.query or u.fragment)

    def test_matching_handle_required_for_not_found(self):
        self.assertEqual(d.classify(DOI, 404, {"handle": DOI, "responseCode": 100})["state"], "not-found-observed")
        for payload in [None, {}, {"handle": "10.1234/other", "responseCode": 100}, {"handle": DOI, "responseCode": 1}]:
            self.assertEqual(d.classify(DOI, 404, payload)["state"], "unknown")

    def test_registered_not_fulltext(self):
        r = d.classify(DOI, 200, {"handle": DOI.upper(), "responseCode": 1, "values": [{"type": "URL"}]})
        self.assertEqual(r["state"], "registered")
        self.assertEqual(r["publisher_access"], "unchecked")
        self.assertEqual(d.classify(DOI, 200, {"handle": DOI, "responseCode": 200})["state"], "registered-no-values")

    def test_malformed_success(self):
        for payload in [{"handle": DOI, "responseCode": True, "values": []}, {"handle": DOI, "responseCode": 1}, {"handle": DOI, "responseCode": 100}]:
            self.assertEqual(d.classify(DOI, 200, payload)["state"], "unknown")

    def test_outage_and_restrictions(self):
        for status in [None, 408, 425, 429, 500, 503]:
            self.assertEqual(d.classify(DOI, status)["state"], "temporary-failure")
        for status in [401, 403, 451]:
            self.assertEqual(d.classify(DOI, status)["state"], "restricted")
        self.assertEqual(d.classify(DOI, 429, retry_after="120")["retry_after"], "120")
        self.assertEqual(d.classify(DOI, 302)["state"], "unknown")

    def test_publisher_independent(self):
        for status, expected in [(200, "responded-full-text-unknown"), (403, "restricted-or-auth-required"), (402, "restricted-or-auth-required"), (404, "destination-not-found-observed"), (410, "destination-not-found-observed"), (503, "temporary-failure"), (302, "redirect-unchecked")]:
            self.assertEqual(d.publisher_observation(status), expected)

    def test_no_network_for_missing_invalid(self):
        with patch.object(d.urllib.request, "build_opener") as opener:
            self.assertEqual(d.probe(None)["state"], "missing")
            self.assertEqual(d.probe("not a DOI")["state"], "invalid-or-unsupported")
            opener.assert_not_called()

    def test_network_failure_is_not_missing(self):
        with patch.object(d.urllib.request, "build_opener") as opener:
            opener.return_value.open.side_effect = TimeoutError()
            self.assertEqual(d.probe(DOI)["state"], "temporary-failure")
            opener.return_value.open.assert_called_once()

if __name__ == "__main__":
    unittest.main()
