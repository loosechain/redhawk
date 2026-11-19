#!/usr/bin/env python3
# INTENTIONALLY VULNERABLE test target for the Redhawk/CyberStrike lab. Stdlib only.
# Binds to 127.0.0.1 ONLY. Never expose this. For authorized tool-layer testing.
import http.server, socketserver, sqlite3, urllib.parse, html

PORT = 8080
db = sqlite3.connect(":memory:", check_same_thread=False)
db.execute("CREATE TABLE users (id INTEGER, name TEXT, pan TEXT)")
db.executemany("INSERT INTO users VALUES (?,?,?)",
               [(1, "alice", "4111-1111-1111-1111"), (2, "bob", "4222-2222-2222-2222")])
db.commit()

PAGES = {
    "/": "<html><head><title>VulnBank Ops Portal</title></head><body><h1>VulnBank</h1>"
         "<a href='/search'>search</a> <a href='/admin'>admin</a></body></html>",
    "/admin": "<html><title>Admin</title><body>Admin panel. Restricted.</body></html>",
    "/robots.txt": "User-agent: *\nDisallow: /admin\nDisallow: /api\n",
}

class H(http.server.BaseHTTPRequestHandler):
    server_version = "VulnBank/1.0"
    def _send(self, code, body, ctype="text/html"):
        b = body.encode()
        self.send_response(code)
        self.send_header("Content-Type", ctype)
        self.send_header("Content-Length", str(len(b)))
        self.end_headers()
        self.wfile.write(b)
    def log_message(self, *a): pass
    def do_GET(self):
        u = urllib.parse.urlparse(self.path)
        q = urllib.parse.parse_qs(u.query)
        path = u.path
        if path == "/search":                     # reflected XSS
            term = q.get("q", [""])[0]
            return self._send(200, f"<html><title>Search</title><body>Results for: {term}</body></html>")
        if path == "/api/user":                   # SQL injection (raw concat) + IDOR
            uid = q.get("id", ["1"])[0]
            try:
                rows = db.execute("SELECT id,name,pan FROM users WHERE id=" + uid).fetchall()
                return self._send(200, str(rows), "application/json")
            except Exception as e:
                return self._send(500, f"SQL error: {html.escape(str(e))}", "text/plain")
        if path in PAGES:
            ctype = "text/plain" if path.endswith(".txt") else "text/html"
            return self._send(200, PAGES[path], ctype)
        return self._send(404, "<html><title>404</title><body>Not Found</body></html>")

socketserver.TCPServer.allow_reuse_address = True
with socketserver.TCPServer(("127.0.0.1", PORT), H) as httpd:
    print(f"VulnBank target on http://127.0.0.1:{PORT} (localhost only)")
    httpd.serve_forever()
