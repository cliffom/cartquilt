"""Stage a Codex marketplace with the exact CLI from a tagged desktop archive."""
import json
from pathlib import Path
import shutil
import sys
from zipfile import ZipFile

tag, platform, assets, destination = sys.argv[1:]
member = {
    "macos-arm64": "Cartquilt.app/Contents/Helpers/cartquilt",
    "windows-x64": "bin/cartquilt.exe",
}[platform]
root = Path(destination)
root.mkdir(parents=True, exist_ok=False)
shutil.copytree(".agents/plugins", root / ".agents/plugins")
plugin = root / "plugins/cartquilt"
shutil.copytree("plugins/cartquilt", plugin)

manifest = plugin / "plugin.json"
metadata = json.loads(manifest.read_text())
version = tag.removeprefix("v")
if "-preview." not in version and version != metadata["version"]:
    sys.exit(f"{tag} does not match plugin.json version {metadata['version']}")
metadata["version"] = version
manifest.write_text(json.dumps(metadata, indent=2) + "\n")

binary = plugin / "bin" / Path(member).name
binary.parent.mkdir()
with ZipFile(Path(assets) / f"Cartquilt-{tag}-{platform}.zip") as archive:
    entry, = (item for item in archive.infolist() if item.filename.replace("\\", "/") == member)
    with archive.open(entry) as source, binary.open("xb") as out:
        shutil.copyfileobj(source, out)
binary.chmod(0o755)

config = plugin / "mcp.json"
servers = json.loads(config.read_text())
for server in servers["mcpServers"].values():
    server["command"] = "./bin/" + binary.name
config.write_text(json.dumps(servers, indent=2) + "\n")
