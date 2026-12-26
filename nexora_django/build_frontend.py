"""Build the existing Vite storefront into Django's static directory.

Render's production service is Python-only. This bootstrap downloads a pinned Node
runtime during the build, installs the repository's frontend dependencies, and
builds the React app into nexora_django/static/frontend so one Django web service
can serve both the SPA and the API.
"""
from __future__ import annotations

import os
import shutil
import subprocess
import tarfile
import urllib.request
from pathlib import Path

DJANGO_ROOT = Path(__file__).resolve().parent
REPO_ROOT = DJANGO_ROOT.parent
NODE_VERSION = "v22.14.0"
NODE_ARCHIVE = f"node-{NODE_VERSION}-linux-x64.tar.xz"
NODE_URL = f"https://nodejs.org/dist/{NODE_VERSION}/{NODE_ARCHIVE}"
TOOLS_DIR = Path("/tmp/nexora-build-tools")
NODE_DIR = TOOLS_DIR / f"node-{NODE_VERSION}-linux-x64"


def run(command: list[str], *, cwd: Path, env: dict[str, str]) -> None:
    print("+", " ".join(command), flush=True)
    subprocess.run(command, cwd=cwd, env=env, check=True)


def main() -> None:
    TOOLS_DIR.mkdir(parents=True, exist_ok=True)
    system_node = shutil.which("node")
    system_npm = shutil.which("npm")
    system_node_version = (0, 0)
    if system_node:
        version = subprocess.run([system_node, "--version"], check=True, capture_output=True, text=True).stdout.strip()
        parts = version.lstrip("v").split(".")
        system_node_version = (int(parts[0]), int(parts[1]))
    use_system_node = bool(system_node and system_npm and system_node_version >= (22, 12))
    if use_system_node:
        node_binary = Path(system_node)
        npm_binary = Path(system_npm)
    else:
        node_binary = NODE_DIR / "bin" / "node"
        npm_binary = NODE_DIR / "bin" / "npm"
        if not node_binary.exists():
            archive_path = TOOLS_DIR / NODE_ARCHIVE
            print(f"Downloading pinned Node.js {NODE_VERSION}", flush=True)
            urllib.request.urlretrieve(NODE_URL, archive_path)
            with tarfile.open(archive_path, "r:xz") as archive:
                archive.extractall(TOOLS_DIR, filter="data")
            archive_path.unlink(missing_ok=True)

    env = os.environ.copy()
    if not use_system_node:
        env["PATH"] = f"{NODE_DIR / 'bin'}{os.pathsep}{env.get('PATH', '')}"
    env["CI"] = "true"

    run([str(npm_binary), "install", "--no-package-lock", "--no-audit", "--no-fund"], cwd=REPO_ROOT, env=env)
    output = DJANGO_ROOT / "static" / "frontend"
    vite_output = REPO_ROOT / "dist"
    if vite_output.exists():
        shutil.rmtree(vite_output)
    run(
        [str(npm_binary), "run", "build", "--", "--base=/static/frontend/"],
        cwd=REPO_ROOT,
        env=env,
    )
    index_file = vite_output / "index.html"
    if not index_file.is_file():
        raise RuntimeError("Vite build completed without producing dist/index.html")
    if output.exists():
        shutil.rmtree(output)
    shutil.copytree(vite_output, output)
    print(f"React storefront built into {output}", flush=True)


if __name__ == "__main__":
    main()
