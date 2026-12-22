"""Exercise the portal's static routes in a disposable, loopback-only Caddy."""
from http.client import HTTPConnection
from pathlib import Path
from tempfile import TemporaryDirectory
from urllib.parse import urlsplit
import re
import socket
import subprocess
import sys
import time
import xml.etree.ElementTree as ET


def check(port, method, path, expected, location=None):
    client = HTTPConnection("127.0.0.1", port, timeout=4)
    try:
        client.request(method, path)
        response = client.getresponse()
        if (response.status, response.getheader("Location")) != (expected, location):
            raise AssertionError((method, path, response.status, response.getheader("Location")))
        if expected == 200 and b'<link rel="canonical" href="https://afeiii.com' + path.encode() + b'"' not in response.read():
            raise AssertionError(f"Wrong document for {path}")
    finally:
        client.close()


def main():
    root = Path(__file__).resolve().parents[1]
    dist = root / "dist"
    urls = ET.parse(dist / "sitemap.xml").findall(".//{*}loc")
    paths = {urlsplit(loc.text).path for loc in urls}
    if len(paths) != 10:
        raise AssertionError("Expected 10 distinct public paths")
    config = (root / "deploy/Caddyfile").read_text(encoding="utf-8")
    # Exclude the production www host and integrations (feedback, admin, IndexNow).
    config = config.split("\nwww.afeiii.com {")[0]
    config = re.sub(r"^ +import .*$", "", config, flags=re.M)
    with socket.socket() as sock:
        sock.bind(("127.0.0.1", 0))
        port = sock.getsockname()[1]
    if not config.startswith("afeiii.com {") or config.count("/opt/apps/afeiii-portal/current") != 1:
        raise ValueError("Review the changed Caddy site block before testing")
    config = config.replace("afeiii.com {", f"http://127.0.0.1:{port} {{", 1)
    config = config.replace("/opt/apps/afeiii-portal/current", f'"{dist.as_posix()}"')
    with TemporaryDirectory() as temp:
        path = Path(temp) / "Caddyfile"
        path.write_text("{\n admin off\n persist_config off\n storage file_system {\n  root ./storage\n }\n}\n" + config, encoding="utf-8")
        binary = sys.argv[1] if len(sys.argv) > 1 else "caddy"
        process = subprocess.Popen([binary, "run", "--config", str(path)], cwd=temp)
        try:
            for _ in range(100):
                if process.poll() is not None:
                    raise RuntimeError("Local Caddy exited during startup")
                try:
                    check(port, "GET", "/", 200)
                    break
                except ConnectionRefusedError:
                    time.sleep(0.05)
            else:
                raise TimeoutError("Local Caddy did not start")
            for route in sorted(paths):
                check(port, "GET", route, 200)
                for query in ("", "?a=1&b=two%20words"):
                    for method in ("GET", "HEAD"):
                        check(port, method, route + "index.html" + query, 308, route + query)
            check(port, "GET", "/missing/index.html", 404)
            check(port, "POST", "/index.html", 405)
            print("Passed: 10 canonical pages, 40 alias requests, 404 and 405")
        finally:
            if process.poll() is None:
                process.terminate()
                process.wait(timeout=10)


if __name__ == "__main__":
    main()
