"""Convenience entry point for the SMASH CLUB server in badweb/."""
from pathlib import Path
import runpy


if __name__ == "__main__":
    app_server = Path(__file__).resolve().parent / "badweb" / "server.py"
    runpy.run_path(str(app_server), run_name="__main__")
