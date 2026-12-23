import subprocess
import os

profile_dir = os.path.abspath("scratch/chrome_profile_test")
os.makedirs(profile_dir, exist_ok=True)
chrome_path = r"C:\Program Files\Google\Chrome\Application\chrome.exe"
screenshot_path = os.path.abspath("scratch/test_cors.png")

# Read index.html and make paths relative in a temporary html file
with open("web/dist/index.html", "r", encoding="utf-8") as f:
    html = f.read()

rel_html = html.replace('src="/assets/', 'src="./assets/').replace('href="/assets/', 'href="./assets/')
with open("web/dist/index_rel.html", "w", encoding="utf-8") as f:
    f.write(rel_html)

html_url = "file:///" + os.path.abspath("web/dist/index_rel.html").replace('\\', '/')

cmd = [
    chrome_path,
    "--headless",
    "--no-sandbox",
    "--disable-gpu",
    "--disable-web-security",
    "--allow-file-access-from-files",
    f"--user-data-dir={profile_dir}",
    "--window-size=1440,900",
    "--virtual-time-budget=5000",
    f"--screenshot={screenshot_path}",
    html_url
]

res = subprocess.run(cmd, capture_output=True, text=True, timeout=20)
print("Returncode:", res.returncode)
print("Exists:", os.path.exists(screenshot_path))
if os.path.exists(screenshot_path):
    print("Size:", os.path.getsize(screenshot_path))

