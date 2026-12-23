import http.server
import threading
import subprocess
import time
import os

PORT = 54322
DIRECTORY = os.path.abspath('web/dist')

class Handler(http.server.SimpleHTTPRequestHandler):
    def __init__(self, *args, **kwargs):
        super().__init__(*args, directory=DIRECTORY, **kwargs)

server = http.server.ThreadingHTTPServer(('127.0.0.1', PORT), Handler)
t = threading.Thread(target=server.serve_forever, daemon=True)
t.start()
time.sleep(1)

profile_dir = os.path.abspath("scratch/chrome_profile")
os.makedirs(profile_dir, exist_ok=True)
chrome_path = r"C:\Program Files\Google\Chrome\Application\chrome.exe"
screenshot_path = os.path.abspath("scratch/test_web.png")

cmd = [
    chrome_path,
    "--headless",
    "--no-sandbox",
    "--disable-gpu",
    "--disable-dev-shm-usage",
    f"--user-data-dir={profile_dir}",
    "--window-size=1440,900",
    "--virtual-time-budget=5000",
    f"--screenshot={screenshot_path}",
    f"http://127.0.0.1:{PORT}/"
]

res = subprocess.run(cmd, capture_output=True, text=True, timeout=20)
print("Return code:", res.returncode)
print("Stderr:", res.stderr)
print("Screenshot exists:", os.path.exists(screenshot_path), "Size:", os.path.getsize(screenshot_path) if os.path.exists(screenshot_path) else 0)

server.shutdown()
