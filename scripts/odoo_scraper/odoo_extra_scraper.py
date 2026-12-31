from __future__ import annotations

import argparse
import concurrent.futures
import contextlib
import dataclasses
from dataclasses import dataclass, field
from datetime import datetime, timezone
import hashlib
import json
import os
from pathlib import Path
import re
import sys
import tempfile
import threading
import time
from typing import Any, Iterator, Mapping, Optional, TypeVar
from urllib.parse import quote, urljoin, urlparse

import filelock
import requests
from requests.adapters import HTTPAdapter
from urllib3.util.retry import Retry

BASE_URL = "https://edu-test-odoo-202.odoo.com"
ODOO_API_KEY = os.getenv("ODOO_API_KEY")
if not ODOO_API_KEY:
    raise OSError("``ODOO_API_KEY`` Environment is needed. but got empty")

STATIC_SOURCE_RE = re.compile(r"[^\s'\"`]+/static/[^\s'\"`]+")


class OdooApi:
    def __init__(self):
        self.session = requests.Session()
        self.session.headers.update({
            "Authorization": f"bearer {ODOO_API_KEY}",
            "Content-Type": "application/json",
        })

    def req(self, path: str, params: dict, method="POST"):
        res = self.session.request(
            method,
            BASE_URL + "/json/2/" + path,
            json=params
        )
        res.raise_for_status()
        return res.json()

    def get_assets_url(self):
        return self.req(
            'ir.attachment/search_read',
            {
                "domain": [
                    ('public', '=', True),
                    ["url", "=like", "/web/assets/%"],
                    ["res_model", "=", "ir.ui.view"],
                    ('res_id', '=', 0),
                    ('create_uid', '=', 1),
                ],
                "fields": ["name", "url"]
            }
        )


oapi = OdooApi()


def get_community_addons():
    odoo_addons_dir = Path(__file__).parents[2] / "sigil/.odoo/addons"
    if not odoo_addons_dir.exists():
        raise FileNotFoundError()
    return {p.name for p in odoo_addons_dir.iterdir() if p.is_dir()}


community_addons = get_community_addons()


def _get_suffix(name: str) -> str | None:
    return Path(name).suffix


def _get_module_name_from_static_url(url: str):
    return url.split('/static')[0].split('/')[-1]


_OWNER_ONLY_MODE = 0o600


def private_opener(path: str, flags: int) -> int:
    """Opens `path` for `open(opener=...)` and returns its file descriptor.

    New files are created readable only by the owner.
    """
    return os.open(path, flags, _OWNER_ONLY_MODE)


def make_private(path: str) -> None:
    """Restricts an existing file to owner-only access, ignoring errors."""
    with contextlib.suppress(OSError):
        os.chmod(path, _OWNER_ONLY_MODE)


class _LockedFileStore:
    def __init__(self, path: str):
        self.path = path
        self.lock_path = "%s.lock" % self.path
        # ReadWriteLock gives us shared (concurrent) readers and exclusive
        # writers -- the cross-platform equivalent of fcntl LOCK_SH/LOCK_EX.
        # is_singleton=False keeps each store's lock independent: with the
        # default (True), two StateStore instances for the same path in one
        # process are merged into a single reentrant lock, whose reentrancy
        # guard then raises RuntimeError when two threads contend for the write
        # lock. We want them to actually serialize via the underlying file lock.
        self._rwlock = filelock.ReadWriteLock(self.lock_path, is_singleton=False)
        self._ensure_dir()
        make_private(self.path)

    def _ensure_dir(self):
        os.makedirs(os.path.dirname(self.path), exist_ok=True)

    def _write_data(self, f, data: str):
        f.seek(0)
        f.truncate()
        f.write(data)
        f.flush()
        os.fsync(f.fileno())

    @contextlib.contextmanager
    def _lock_shared(self):
        if not os.path.exists(self.path):
            yield None
            return
        with self._rwlock.read_lock():
            with open(self.path, "r") as f:
                yield f

    @contextlib.contextmanager
    def _lock_exclusive(self):
        with self._rwlock.write_lock():
            with open(self.path, "a+", opener=private_opener) as f:
                yield f


@dataclass(slots=True)
class CacheState:
    etag: str
    size: int
    name: str | None = None


class CacheStore(_LockedFileStore):
    def __init__(self, path: Optional[str] = None):
        if not path:
            path = os.path.join(os.path.dirname(__file__), '.cache.json')
        super().__init__(path)

    def _load_raw(self, f) -> dict[str, CacheState]:
        try:
            f.seek(0)
            content = f.read()
            if not content or content.isspace():
                return {}
            data = json.loads(content)
            return {k: CacheState(**v) for k, v in data.items()}
        except Exception:
            return {}

    def _save_raw(self, f, sessions: dict[str, CacheState]):
        content = json.dumps(
            {k: asdict(v) for k, v in sessions.items()}, indent=2
        )
        self._write_data(f, content)

    def add(self, state: CacheState):
        with self._lock_exclusive() as f:
            sessions = self._load_raw(f)
            sessions[state.name] = state
            self._save_raw(f, sessions)

    def get(self, name: str) -> Optional[CacheState]:
        with self._lock_shared() as f:
            if f is None:
                return None
            sessions = self._load_raw(f)
            return sessions.get(name)

    def remove(self, name: str):
        with self._lock_exclusive() as f:
            sessions = self._load_raw(f)
            if name in sessions:
                del sessions[name]
                self._save_raw(f, sessions)

    def list(self) -> dict[str, CacheState]:
        with self._lock_shared() as f:
            if f is None:
                return {}
            return self._load_raw(f)


def _parse_file_length(headers):
    headers = {k.lower(): v for k, v in headers.items()}
    if headers.get("Content-Encoding", "identity").lower() != "identity":
        return # gzip/br/deflate/zstd etc

    if content_range := headers.get("Content-Range"):
        return int(content_range.rsplit("/")[-1])
    elif content_length := headers.get("Content-Length"):
        return int(content_length)
    return None


def parse_headers(headers):
    headers = {k.lower(): v for k, v in headers.items()}
    return CacheState(
        etag=headers['etag'].lstrip("W/").strip('"'),
        size=_parse_file_length(headers)
    )


class OdooStaticScraper:
    def __init__(self):
        self.cache = CacheStore()
        self.assets_url = set()

   # @cached_property
    def assetbundle(self) -> list:
        res = oapi.get_assets_url()
        assetbundle = {}
        for item in res:
            bundle_name = item['name']
            if _get_suffix(bundle_name) in ('.woff2', '.map'):
                continue

            bundle_id = item['id']
            if (
                bundle_name not in assetbundle
                or bundle_id > assetbundle[bundle_name]['id']
            ):
                assetbundle[bundle_name] = item

        return assetbundle

    def _get_module_name_from_static_url(self, url: str):
        parts = url.split('/static')
        return parts[0].split('/')[-1], '/static' + parts[1]

    def _parse_asset_url_from_res(self, res):
        asset_urls = STATIC_SOURCE_RE.findall(res.text)
        for url in asset_urls:
            mod_name, path = self._get_module_name_from_static_url(url)
            full_uri = mod_name + path
            if (
                mod_name not in community_addons
                and "*" not in path
                and Path(path).suffix in (
                    '.js', '.scss', '.xml',
                    '.css'
                )
            ):
                self.assets_url.add(full_uri)

    def try_fetch_bundle(self):
        print("\n=== Fetching bundles ===")
        request = oapi.session.request

        for name, item in self.assetbundle.items():
            end_uri = f"{BASE_URL}{item['url']}"
            if cached := self.cache.get(name):
                res = request("HEAD", end_uri)
                res.raise_for_status()

                new_cached = parse_headers(res.headers)
                if cached.etag == new_cached.etag:
                    continue
                if new_cached.size and new_cached.size == cached.size:
                    continue

            print('  Fetching:', name)
            res = request(
                'GET', end_uri,
                timeout=30
            )
            res.raise_for_status()

            cached = parse_headers(res.headers)
            cached.name = name
            if cached.size is None:
                cached.size = len(res.content)
            self.cache.add(cached)

            # Parse
            self._parse_asset_url_from_res(res)
        print("\nExtracted:", len(self.assets_url))

    def download_asset_url(self):
        if not self.assets_url:
            return
        print("\n=== Downloading assets url ===")

        output_dir = Path(__file__).resolve().parent / "odoo_enterprise"
        output_dir.mkdir(parents=True, exist_ok=True)
    
        downloaded = 0
        failed = []
    
        for src_path in self.assets_url:
            dest_file = output_dir / src_path.lstrip("/")
            dest_file.parent.mkdir(parents=True, exist_ok=True)
    
            file_url = f"{BASE_URL}/{src_path.lstrip('/')}"
            try:
                res = oapi.session.get(file_url, timeout=20)
                res.raise_for_status()
                dest_file.write_bytes(res.content)
                downloaded += 1
                print(f"[OK] {src_path}")
            except requests.RequestException as exc:
                failed.append((src_path, str(exc)))
                print(f"[FAIL] {src_path} -> {exc}")

        print(f"\nDone! Saved {downloaded}/{len(self.assets_url)} files to {output_dir}")
        if failed:
            print(f"Failed ({len(failed)}): {[path for path, _ in failed]}")

    def run(self):
        print("Starting Odoo Static Addons Scraper")
        print("  BaseUrl:", BASE_URL)
        print("  CommunityAddons:", len(community_addons))
        print("  AssetsBundle:", len(self.assetbundle))

        self.try_fetch_bundle()
        self.download_asset_url()


DEFAULT_BASE_URL = "https://edu-test-odoo-202.odoo.com"
DEFAULT_OUTPUT_DIR = Path(__file__).resolve().parent / "odoo_enterprise"
DEFAULT_STATE_FILE = Path(__file__).resolve().parent / ".odoo_sync_state.json"
DEFAULT_COMMUNITY_DIR = Path(__file__).resolve().parents[2] / "sigil" / ".odoo" / "addons"

SCHEMA_VERSION = 1
_OWNER_ONLY_MODE = 0o600

IGNORED_BUNDLE_SUFFIXES = frozenset({".woff2", ".map"})
ALLOWED_ASSET_SUFFIXES = frozenset({".js", ".scss", ".css", ".xml"})


TRANSIENT_STATUS_CODES = frozenset({429, 500, 502, 503, 504})
PERMANENT_MISSING_CODES = frozenset({404, 410})

# ---------------------------------------------------------------------------
# Configuration & State Store
# ---------------------------------------------------------------------------


@dataclass(slots=True)
class ScraperConfig:
    base_url: str
    api_key: str
    output_dir: Path = DEFAULT_OUTPUT_DIR
    state_file: Path = DEFAULT_STATE_FILE
    community_addons_dir: Path | None = DEFAULT_COMMUNITY_DIR
    workers: int = 8
    connect_timeout: float = 10.0
    read_timeout: float = 30.0
    api_timeout: float = 30.0
    checkpoint_every: int = 50
    max_retries: int = 3
    fetch_icons: bool = True

    def __post_init__(self) -> None:
        self.base_url = self.base_url.rstrip("/")
        self.output_dir = self.output_dir.resolve()
        self.state_file = self.state_file.resolve()


@dataclass(slots=True)
class SyncState:
    schema_version: int = SCHEMA_VERSION
    base_url: str = ""
    last_sync_at: str | None = None
    bundles: dict[str, BundleRecord] = field(default_factory=dict)
    assets: dict[str, AssetRecord] = field(default_factory=dict)
    modules: dict[str, ModuleRecord] = field(default_factory=dict)
    # Reserved for future ir.model.data sync cursors / records keyed by model or module
    model_data: dict[str, dict[str, Any]] = field(default_factory=dict)

    def to_dict(self) -> dict[str, Any]:
        return {
            "schema_version": self.schema_version,
            "base_url": self.base_url,
            "last_sync_at": self.last_sync_at,
            "bundles": {k: dataclasses.asdict(v) for k, v in self.bundles.items()},
            "assets": {k: dataclasses.asdict(v) for k, v in self.assets.items()},
            "modules": {k: dataclasses.asdict(v) for k, v in self.modules.items()},
            "model_data": self.model_data,
        }

    @classmethod
    def from_dict(cls, raw: Mapping[str, Any]) -> SyncState:
        return cls(
            schema_version=int(raw.get("schema_version", SCHEMA_VERSION)),
            base_url=str(raw.get("base_url", "")),
            last_sync_at=raw.get("last_sync_at"),
            bundles={
                k: _from_dict(BundleRecord, v)
                for k, v in raw.get("bundles", {}).items()
            },
            assets={
                k: _from_dict(AssetRecord, v)
                for k, v in raw.get("assets", {}).items()
            },
            modules={
                k: _from_dict(ModuleRecord, v)
                for k, v in raw.get("modules", {}).items()
            },
            model_data=dict(raw.get("model_data", {})),
        )


class StateStore:
    """Thread- and cross-process-safe atomic JSON state store."""

    def __init__(self, path: Path):
        self.path = path.resolve()
        self.lock_path = Path(f"{self.path}.lock")
        # Keep is_singleton=False so multiple instances serialize via file lock
        # instead of colliding on filelock's in-process reentrancy guard.
        self._rwlock = filelock.ReadWriteLock(
            str(self.lock_path), is_singleton=False
        )
        self.path.parent.mkdir(parents=True, exist_ok=True)
        with contextlib.suppress(OSError):
            if self.path.exists():
                os.chmod(self.path, _OWNER_ONLY_MODE)

    def load(self) -> SyncState:
        with self._rwlock.read_lock():
            if not self.path.exists():
                return SyncState()
            raw_text = self.path.read_text(encoding="utf-8")
            if not raw_text.strip():
                return SyncState()
            try:
                return SyncState.from_dict(json.loads(raw_text))
            except Exception as exc:
                # Preserve corrupt file for inspection
                # instead of silently wiping it.
                backup = self.path.with_name(
                    f"{self.path.name}.corrupt.{int(time.time())}"
                )
                with contextlib.suppress(OSError):
                    os.replace(self.path, backup)
                print(
                    f"[WARN] Corrupt state file ({exc}); "
                    f"backed up to {backup} and starting fresh.",
                    file=sys.stderr,
                )
                return SyncState()


# ---------------------------------------------------------------------------
# CLI
# ---------------------------------------------------------------------------


def build_parser() -> argparse.ArgumentParser:
    parser = argparse.ArgumentParser(
        description="Git-like incremental Odoo static addon scraper."
    )

    parser.add_argument(
        "--base-url",
        help="default: %(default)s",
        default=os.getenv(
            "ODOO_BASE_URL",
            DEFAULT_BASE_URL
        )
    )
    parser.add_argument(
        "--output-dir",
        type=Path,
        help="default: %(default)s",
        default=DEFAULT_OUTPUT_DIR
    )
    parser.add_argument(
        "--state",
        type=Path,
        help="default: %(default)s",
        default=DEFAULT_STATE_FILE
    )
    parser.add_argument(
        "--community-dir",
        type=Path,
        help="default: %(default)s",
        default=Path(os.getenv(
            "ODOO_COMMUNITY_ADDONS_DIR",
            str(DEFAULT_COMMUNITY_DIR)
        )),
    )
    parser.add_argument(
        "--no-community-filter",
        action="store_true"
    )
    parser.add_argument(
        "--no-icons",
        action="store_true"
    )
    parser.add_argument(
        "--workers",
        help="default: %(default)d",
        type=int,
        default=8
    )

    sub = parser.add_subparsers(
        dest="command", required=True
    )

    p_status = sub.add_parser(
        "status",
        help="Show remote/local diff without downloading files."
    )
    p_status.add_argument(
        "--verify-hash", action="store_true",
        help="Hash local files to detect edits."
    )
    p_status.add_argument(
        "--json", action="store_true",
        help="Emit JSON status report."
    )

    p_fetch = sub.add_parser("fetch", help="Update bundle manifest & queue changed assets.")
    p_fetch.add_argument("--force", action="store_true")
    p_fetch.add_argument("--allow-empty", action="store_true")

    p_pull = sub.add_parser("pull", help="Fetch changed bundles and sync assets/icons.")
    p_pull.add_argument("--force", action="store_true", help="Redownload everything ignoring caches.")
    p_pull.add_argument(
        "--check-assets",
        action="store_true",
        help="Send conditional GETs for all active assets even if bundle checksums match.",
    )
    p_pull.add_argument("--retry-missing", action="store_true", help="Retry previously 404 assets/icons.")
    p_pull.add_argument("--prune", action="store_true", help="Delete orphaned local files.")
    p_pull.add_argument("--allow-empty", action="store_true")

    return parser


# ---------------------------------------------------------------------------
# Thread-safe HTTP Client & Odoo JSON-2 API
# ---------------------------------------------------------------------------


class HttpClient:
    """
    Provides one keep-alive requests.Session per worker
    thread with retries.
    """

    def __init__(self, config: ScraperConfig):
        self.config = config
        self._local = threading.local()
        self._sessions: list[requests.Session] = []
        self._sessions_lock = threading.Lock()

    def _create_session(self) -> requests.Session:
        session = requests.Session()
        retry = Retry(
            total=self.config.max_retries,
            connect=self.config.max_retries,
            read=self.config.max_retries,
            status=self.config.max_retries,
            backoff_factor=0.5,
            status_forcelist=tuple(TRANSIENT_STATUS_CODES),
            allowed_methods=frozenset({"GET", "HEAD"}),
            respect_retry_after_header=True,
            raise_on_status=False,
        )
        adapter = HTTPAdapter(
            pool_connections=16,
            pool_maxsize=16,
            max_retries=retry
        )
        session.mount("https://", adapter)
        session.mount("http://", adapter)
        with self._sessions_lock:
            self._sessions.append(session)
        return session

    @property
    def session(self) -> requests.Session:
        sess = getattr(self._local, "session", None)
        if sess is None:
            sess = self._create_session()
            self._local.session = sess
        return sess

    def close(self) -> None:
        with self._sessions_lock:
            for s in self._sessions:
                with contextlib.suppress(Exception):
                    s.close()
            self._sessions.clear()


class OdooApi:
    def __init__(self, config: ScraperConfig, http: HttpClient):
        self.config = config
        self.http = http

    def req(
        self,
        path: str,
        params: dict[str, Any],
        method: str = "POST",
        *,
        should_retry: bool = False,
    ) -> Any:
        url = f"{self.config.base_url}/json/2/{path.lstrip('/')}"
        headers = {
            "Authorization": f"bearer {self.config.api_key}",
            "Content-Type": "application/json",
        }
        attempts = self.config.max_retries + 1 if should_retry else 1
        last_exc: Exception | None = None

        for attempt in range(attempts):
            try:
                res = self.http.session.request(
                    method,
                    url,
                    json=params,
                    headers=headers,
                    timeout=(
                        self.config.connect_timeout,
                        self.config.api_timeout
                    ),
                )
                if (
                    should_retry
                    and res.status_code in TRANSIENT_STATUS_CODES
                    and attempt < attempts - 1
                ):
                    retry_after = res.headers.get("Retry-After")
                    delay = (
                        float(retry_after) if retry_after
                        and retry_after.isdigit()
                        else 0.5 * (2**attempt)
                    )
                    time.sleep(min(delay, 30.0))
                    continue
                res.raise_for_status()
                return res.json()
            except (requests.RequestException, ValueError) as exc:
                last_exc = exc
                if not should_retry or attempt >= attempts - 1:
                    raise
                time.sleep(min(0.5 * (2**attempt), 30.0))

        raise last_exc or RuntimeError("Request failed")

    def iter_search_read(
        self,
        model: str,
        domain: list[Any],
        fields: list[str],
        *,
        batch_size: int = 500,
        order: str = "id asc",
    ) -> Iterator[dict[str, Any]]:
        offset = 0
        while True:
            rows = self.req(
                f"{model}/search_read",
                {
                    "domain": domain,
                    "fields": fields,
                    "limit": batch_size,
                    "offset": offset,
                    "order": order,
                },
                should_retry=True,
            )
            if not isinstance(rows, list):
                raise ValueError(
                    f"Unexpected response for {model}"
                    f"/search_read: {type(rows).__name__}"
                )
            if not rows:
                break
            yield from rows
            if len(rows) < batch_size:
                break
            offset += len(rows)

    def get_asset_bundles(self) -> dict[str, dict[str, Any]]:
        domain = [
            ("public", "=", True),
            ["url", "=like", "/web/assets/%"],
            ["res_model", "=", "ir.ui.view"],
            ("res_id", "=", 0),
            ("create_uid", "=", 1),
        ]
        fields = ["id", "name", "url", "checksum", "write_date", "file_size"]
        bundles: dict[str, dict[str, Any]] = {}

        for item in self.iter_search_read("ir.attachment", domain, fields):
            name = item.get("name")
            url = item.get("url")
            bundle_id = item.get("id")
            if not name or not url or bundle_id is None:
                continue
            if Path(name.split("?", 1)[0]).suffix.lower() in IGNORED_BUNDLE_SUFFIXES:
                continue
            if name not in bundles or bundle_id > bundles[name]["id"]:
                bundles[name] = item

        return bundles


class OdooStaticScraper:
    def __init__(self, config: ScraperConfig):
        self.config = config
        self.http = HttpClient(config)
        self.api = OdooApi(config, self.http)
        self.store = StateStore(config.state_file)
        self.state = self.store.load()

    def close(self) -> None:
        self.http.close()

    # --- Public commands ---------------------------------------------------

    def status(self, *, verify_hash: bool = False, as_json: bool = False) -> int:
        remote_bundles = self.api.get_asset_bundles()
        remote_names = set(remote_bundles)
        local_names = set(self.state.bundles)
    


def main(argv: list[str] | None = None) -> int:
    if not argv:
        argv = ['status']

    parser = build_parser()
    args = parser.parse_args(argv)

    api_key = os.getenv("ODOO_API_KEY")
    if not api_key:
        print(
            "Error: ODOO_API_KEY environment variable is required.",
            file=sys.stderr
        )
        return 2

    config = ScraperConfig(
        base_url=args.base_url,
        api_key=api_key,
        output_dir=args.output_dir,
        state_file=args.state,
        community_addons_dir=(
            None if args.no_community_filter
            else args.community_dir
        ),
        workers=max(1, args.workers),
        fetch_icons=not args.no_icons,
    )

    scraper = OdooStaticScraper(config)
    try:
        if args.command == "status":
            return scraper.status(
                verify_hash=args.verify_hash,
                as_json=args.json
            )
    except KeyboardInterrupt:
        print(
            "\nInterrupted; progress checkpointed to state file.",
            file=sys.stderr
        )
        return 130
    finally:
        scraper.close()

    return 1
    OdooStaticScraper().run()


if __name__ == "__main__":
    raise SystemExit(main())
