"""Manual safety probe: verify that the removed /api/exec endpoint rejects raw commands.

Run directly against a local server: python test_rce.py
"""
import json
import urllib.error
import urllib.request

base_url = "http://localhost:5000"


def check_exec():
    payload = json.dumps({"command": "echo test"}).encode("utf-8")
    req = urllib.request.Request(
        f"{base_url}/api/exec",
        data=payload,
        headers={"Content-Type": "application/json"},
        method="POST",
    )
    try:
        with urllib.request.urlopen(req, timeout=5) as res:
            print(f"Status: {res.status}")
            print(res.read().decode("utf-8", errors="replace"))
    except urllib.error.HTTPError as e:
        print(f"Status: {e.code}")
        print(e.read().decode("utf-8", errors="replace"))
    except Exception as e:
        print("Could not connect to server:", e)


if __name__ == "__main__":
    check_exec()
