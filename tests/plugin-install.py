"""Exercise the installed plugin through Codex itself, outside the checkout."""
from contextlib import contextmanager
import itertools
import json
import os
from pathlib import Path
import shutil
import subprocess
import sys
import tempfile
import time
from zipfile import ZipFile


@contextmanager
def codex_tools(codex, cwd, env, server, version):
    process = subprocess.Popen([codex, "app-server"], cwd=cwd, env=env, stdin=subprocess.PIPE,
                               stdout=subprocess.PIPE, text=True, encoding="utf-8")
    ids = itertools.count(1)

    def request(method, params):
        seq = next(ids)
        line = json.dumps({"id": seq, "method": method, "params": params})
        process.stdin.write(line + "\n")
        process.stdin.flush()
        for line in process.stdout:
            reply = json.loads(line)
            if reply.get("id") == seq:
                if "error" in reply:
                    raise RuntimeError(f"{method}: {reply['error']}")
                return reply["result"]
        raise RuntimeError(f"Codex exited before replying to {method}")

    try:
        request("initialize", {"clientInfo": {"name": "cartquilt-smoke", "version": "1"},
                               "capabilities": {"experimentalApi": True}})
        thread = request("thread/start", {"cwd": str(cwd), "ephemeral": True})["thread"]["id"]
        inventory = request("mcpServerStatus/list", {"threadId": thread, "serverName": server})
        status, = inventory["data"]
        assert status["serverInfo"]["version"] == version, status["serverInfo"]

        def tool(name, args):
            reply = request("mcpServer/tool/call", {"threadId": thread, "server": server,
                                                    "tool": name, "arguments": args})
            if reply.get("isError"):
                raise RuntimeError(f"{name}: {reply['content']}")
            return reply["structuredContent"]

        yield tool
    finally:
        process.stdin.close()
        try:
            process.wait(timeout=10)
        except subprocess.TimeoutExpired:
            process.kill()
            process.wait()
        process.stdout.close()


def check(tag, assets, marketplace, work):
    mac = sys.platform == "darwin"
    platform = "macos-arm64" if mac else "windows-x64"
    archive = assets / f"Cartquilt-{tag}-{platform}.zip"
    codex = shutil.which("codex")
    assert codex and not shutil.which("cartquilt"), "Expected Codex alone on PATH"
    env = dict(os.environ, CODEX_HOME=str(work / "codex"))
    Path(env["CODEX_HOME"]).mkdir()
    if Path(marketplace).is_dir():
        source = [str(Path(marketplace).resolve())]
    else:
        source = [marketplace, "--ref", f"plugin-{tag}-{platform}"]

    def install(*args):
        result = subprocess.check_output([codex, "plugin", *args, "--json"], cwd=work, env=env)
        return json.loads(result)

    install("marketplace", "add", *source)
    installed = install("add", "cartquilt@cartquilt")
    version = tag.removeprefix("v")
    assert installed["version"] == version, installed
    plugin = Path(installed["installedPath"])
    config = json.loads((plugin / "mcp.json").read_text())
    binary = "./bin/cartquilt" if mac else "./bin/cartquilt.exe"
    for server in ["cartquilt", "cartquilt-live"]:
        assert config["mcpServers"][server]["command"] == binary
    member = "Cartquilt.app/Contents/Helpers/cartquilt" if mac else "bin/cartquilt.exe"
    with ZipFile(archive) as bundle:
        entry, = (item for item in bundle.infolist() if item.filename.replace("\\", "/") == member)
        assert (plugin / binary).read_bytes() == bundle.read(entry)

    cache = Path.home() / "Library/Caches" if mac else Path(os.environ["LOCALAPPDATA"])
    socket = cache / "Cartquilt/live.sock"
    assert not socket.exists(), "Run the install check in a clean user profile"
    path = {"path": str(work / "River Market")}
    with codex_tools(codex, work, env, "cartquilt", version) as call:
        saved = call("create_project", {**path, "name": "River Market"})
        assert call("open_project", path) == saved
    print(f"{platform}: created and reopened {saved['path']} headlessly", flush=True)

    # Only now unpack and start the matching desktop. Use the default live socket on CI.
    desktop = work / "desktop"
    if mac:
        subprocess.run(["ditto", "-x", "-k", archive, desktop], check=True)
        exe = desktop / "Cartquilt.app/Contents/MacOS/Cartquilt"
    else:
        with ZipFile(archive) as bundle:
            bundle.extractall(desktop)
        exe = desktop / "Cartquilt.exe"
    app = subprocess.Popen([exe], cwd=work, env=env)
    try:
        # The native host creates the socket before the webview joins the session.
        deadline = time.monotonic() + 60
        while not socket.parent.is_dir() or socket not in socket.parent.iterdir():
            assert app.poll() is None and time.monotonic() < deadline, "Desktop failed to start"
            time.sleep(0.2)
        with codex_tools(codex, work, env, "cartquilt-live", version) as call:
            assert call("open_project", path) == saved
            while time.monotonic() < deadline:
                try:
                    state = call("desktop_session", {})
                except RuntimeError as err:
                    if "desktop did not respond" not in str(err):
                        raise
                else:
                    if state["projectId"] == saved["project"]["id"]:
                        assert state["revision"] == saved["revision"]
                        assert Path(state["path"]).samefile(saved["path"])
                        print(f"{platform}: live desktop shows {state['path']}", flush=True)
                        return
                time.sleep(0.25)
            raise RuntimeError("Opened project did not appear in the desktop session")
    finally:
        app.terminate()
        app.wait(timeout=10)


if __name__ == "__main__":
    tag, assets, marketplace = sys.argv[1:]
    if runner_temp := os.environ.get("RUNNER_TEMP"):
        # Actions removes its temp directory after stopping background processes.
        # Codex can still have a marketplace Git lock open on Windows after stdio exits.
        work = tempfile.mkdtemp(prefix="Cartquilt plugin ", dir=runner_temp)
        check(tag, Path(assets).resolve(), marketplace, Path(work).resolve())
    else:
        with tempfile.TemporaryDirectory(prefix="Cartquilt plugin ") as work:
            check(tag, Path(assets).resolve(), marketplace, Path(work).resolve())
