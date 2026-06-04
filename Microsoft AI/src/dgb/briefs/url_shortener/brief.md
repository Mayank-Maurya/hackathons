# Brief: URL Shortener

Build a tiny URL-shortening web service. Ship a single file `app.py` in the
workspace root that exposes a FastAPI application object named `app`.

## Acceptance criteria (these are exactly what the Validator checks)

The service must implement three endpoints:

1. **`POST /shorten`** — body `{"url": "<long url>"}`.
   Returns `200` with JSON `{"code": "<short code>", "short_url": "<...>/<code>"}`.
   The `code` is a short alphanumeric string. The same URL may map to a new code
   each call; that's fine.

2. **`GET /{code}`** — look up `code` and respond with an HTTP redirect
   (`307` or `302`) whose `Location` header is the original URL.
   An unknown code returns `404`.

3. **`GET /stats/{code}`** — returns `200` with JSON
   `{"url": "<original url>", "clicks": <int>}` where `clicks` is the number of
   times `GET /{code}` has been followed for that code. An unknown code returns
   `404`.

## Constraints
- Standard library + FastAPI only. In-memory storage is acceptable (no DB).
- No external network calls. The whole thing must import and run offline.
- Keep it to the single `app.py`; the Validator imports `app` from it.

## Definition of done
`test_acceptance.py` passes against your `app.py`. That — not anyone's opinion —
is what "shipped" means.
