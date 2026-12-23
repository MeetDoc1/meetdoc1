import subprocess
import os

profile_dir = os.path.abspath("scratch/chrome_profile")
os.makedirs(profile_dir, exist_ok=True)
chrome_path = r"C:\Program Files\Google\Chrome\Application\chrome.exe"
screenshot_path = os.path.abspath("scratch/test_web.png")
html_path = os.path.abspath("web/dist/index.html").replace('\\', '/')

cmd = [
    chrome_path,
    "--headless",
    "--no-sandbox",
    "--disable-gpu",
    "--allow-file-access-from-files",
    f"--user-data-dir={profile_dir}",
    "--window-size=1440,900",
    "--virtual-time-budget=5000",
    f"--screenshot={screenshot_path}",
    f"file:///{html_path}"
]

res = subprocess.run(cmd, capture_output=True, text=True, timeout=20)
print("Return code:", res.returncode)
print("Stderr:", res.stderr)
print("Screenshot exists:", os.path.exists(screenshot_path), "Size:", os.path.getsize(screenshot_path) if os.path.exists(screenshot_path) else 0)

