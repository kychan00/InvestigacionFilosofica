"""Bounded DOI resolver diagnostics; no automatic publisher requests or corpus mutations."""
import argparse
import datetime as dt
import json
import re
import urllib.error
import urllib.parse
import urllib.request

POLICY = "doi-health-v1"
API = "https://doi.org/api/handles/"
MAX_BYTES = 256 * 1024


def normalize_doi(value):
    if not isinstance(value, str):
        return None
    value = re.sub(r"^(?:https?://(?:dx\.)?doi\.org/|doi:\s*)", "", value.strip(), flags=re.I)
    if not re.fullmatch(r"10\.[0-9]{4,9}/[^\s\x00-\x1f\x7f]+", value) or len(value) > 2048:
        return None
    # Reject path traversal segments before URL construction, without guessing corrections.
    if any(segment in {".", ".."} for segment in value.split("/")):
        return None
    return value


def request_url(doi):
    normalized = normalize_doi(doi)
    if not normalized:
        raise ValueError("Invalid or unsupported DOI")
    return API + urllib.parse.quote(normalized, safe="/")


def observation(doi, state, reason, http_status=None, handle_code=None, retry_after=None):
    return {
        "policy": POLICY, "provider": "doi.org", "doi": doi,
        "state": state, "reason": reason, "http_status": http_status,
        "handle_code": handle_code, "retry_after": retry_after,
        "publisher_access": "unchecked",
        "observed_at": dt.datetime.now(dt.timezone.utc).isoformat(),
    }


def classify(doi, status, payload=None, retry_after=None):
    """A response is a dated observation, never a permanent broken-link verdict."""
    n = normalize_doi(doi)
    if not n:
        return observation(None, "invalid-or-unsupported", "invalid-input")
    if status in {401, 403, 451}:
        return observation(n, "restricted", "resolver-access-restricted", status)
    if status == 429 or status == 408 or status == 425 or (isinstance(status, int) and 500 <= status <= 599):
        return observation(n, "temporary-failure", "resolver-unavailable-or-throttled", status, retry_after=retry_after)
    if status is None:
        return observation(n, "temporary-failure", "transport-failure")
    if status not in {200, 404}:
        return observation(n, "unknown", "unexpected-http-status", status)
    if not isinstance(payload, dict) or normalize_doi(payload.get("handle")) is None:
        return observation(n, "unknown", "unrecognized-response", status)
    if normalize_doi(payload["handle"]).lower() != n.lower():
        return observation(n, "unknown", "handle-mismatch", status)
    code = payload.get("responseCode")
    if type(code) is not int:
        return observation(n, "unknown", "invalid-handle-code", status)
    if status == 404 and code == 100:
        return observation(n, "not-found-observed", "handle-not-found", status, code)
    if status == 200 and code == 1 and isinstance(payload.get("values"), list):
        return observation(n, "registered", "handle-record-found", status, code)
    if status == 200 and code == 200:
        return observation(n, "registered-no-values", "handle-exists-no-values", status, code)
    return observation(n, "unknown", "inconsistent-or-unsupported-handle-response", status, code)


class NoRedirect(urllib.request.HTTPRedirectHandler):
    def redirect_request(self, req, fp, code, msg, headers, newurl):
        return None


def probe(value, timeout=10):
    """One explicitly requested fixed-host GET; no retries or publisher fetches."""
    if value is None or isinstance(value, str) and not value.strip():
        return observation(None, "missing", "no-doi")
    doi = normalize_doi(value)
    if not doi:
        return observation(None, "invalid-or-unsupported", "invalid-input")
    if not 0 < timeout <= 30:
        raise ValueError("Timeout must be between 0 and 30 seconds")
    opener = urllib.request.build_opener(NoRedirect())
    req = urllib.request.Request(request_url(doi), headers={
        "Accept": "application/json", "Accept-Encoding": "identity",
        "User-Agent": "InvestigacionFilosofica/1.0 (DOI metadata diagnostics)",
    })
    try:
        try:
            response = opener.open(req, timeout=timeout)
        except urllib.error.HTTPError as exc:
            response = exc
        with response:
            status = response.getcode()
            retry = response.headers.get("Retry-After")
            payload = None
            if status in {200, 404} and response.headers.get_content_type() == "application/json":
                body = response.read(MAX_BYTES + 1)
                if len(body) <= MAX_BYTES:
                    try:
                        payload = json.loads(body.decode("utf-8"))
                    except (ValueError, UnicodeError):
                        pass
            return classify(doi, status, payload, retry)
    except (OSError, urllib.error.URLError, TimeoutError):
        return classify(doi, None)


def publisher_observation(status):
    """Classify separately obtained HTTP evidence; never fetch arbitrary URLs."""
    if type(status) is not int:
        return "unknown"
    if 200 <= status < 300:
        return "responded-full-text-unknown"
    if status in {401, 402, 403, 451}:
        return "restricted-or-auth-required"
    if status in {404, 410}:
        return "destination-not-found-observed"
    if status in {408, 425, 429} or 500 <= status < 600:
        return "temporary-failure"
    if 300 <= status < 400:
        return "redirect-unchecked"
    return "unknown"


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--doi", required=True, help="Explicit public DOI to inspect")
    args = parser.parse_args()
    print(json.dumps(probe(args.doi), ensure_ascii=False, indent=2))


if __name__ == "__main__":
    main()
