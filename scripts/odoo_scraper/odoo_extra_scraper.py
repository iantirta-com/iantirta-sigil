from __future__ import annotations

import argparse
import concurrent.futures
import contextlib
import dataclasses
from dataclasses import dataclass, field, fields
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


DEFAULT_BASE_URL = "https://edu-test-odoo-202.odoo.com"
DEFAULT_OUTPUT_DIR = Path(__file__).resolve().parent / "odoo_enterprise"
DEFAULT_STATE_FILE = Path(__file__).resolve().parent / ".odoo_sync_state.json"
DEFAULT_COMMUNITY_DIR = Path(__file__).resolve().parents[2] / "sigil" / ".odoo" / "addons"

SCHEMA_VERSION = 1
_OWNER_ONLY_MODE = 0o600

IGNORED_BUNDLE_SUFFIXES = frozenset({".woff2", ".map"})
ALLOWED_ASSET_SUFFIXES = frozenset({".js", ".scss", ".css", ".xml"})

# Standard Odoo addon icon URL path. Change to "{module}/description/icon.png"
ICON_URL_TEMPLATE = "{module}/static/description/icon.png"

STATIC_SOURCE_RE = re.compile(r"[^\s'\"`]+/static/[^\s'\"`]+")
MODULE_NAME_RE = re.compile(r"^[A-Za-z_][A-Za-z0-9_]*$")

TRANSIENT_STATUS_CODES = frozenset({429, 500, 502, 503, 504})
PERMANENT_MISSING_CODES = frozenset({404, 410})

T = TypeVar("T")


# ---------------------------------------------------------------------------
# Helpers
# ---------------------------------------------------------------------------


def utc_now_iso() -> str:
    return datetime.now(timezone.utc).isoformat(timespec="seconds")


def sha256_bytes(data: bytes) -> str:
    return hashlib.sha256(data).hexdigest()


def sha256_file(path: Path, chunk_size: int = 1024 * 1024) -> str:
    h = hashlib.sha256()
    with path.open("rb") as f:
        while chunk := f.read(chunk_size):
            h.update(chunk)
    return h.hexdigest()


def same_origin(url: str, base_url: str) -> bool:
    u, b = urlparse(url), urlparse(base_url)
    return (u.scheme.lower(), u.netloc.lower()) == (b.scheme.lower(), b.netloc.lower())


def build_safe_url(base_url: str, path_or_url: str) -> str:
    if path_or_url.startswith(("http://", "https://")):
        return path_or_url
    encoded = quote(path_or_url.lstrip("/"), safe="/-_.~%")
    return urljoin(base_url.rstrip("/") + "/", encoded)


def safe_resolve_under(base_dir: Path, rel_path: str) -> Path:
    base_resolved = base_dir.resolve()
    candidate = (base_resolved / rel_path.lstrip("/")).resolve()
    if not candidate.is_relative_to(base_resolved):
        raise ValueError(f"Refusing path outside output directory: {rel_path!r}")
    return candidate


def atomic_write_bytes(dest: Path, data: bytes, mode: int | None = None) -> None:
    dest.parent.mkdir(parents=True, exist_ok=True)
    fd, tmp_name = tempfile.mkstemp(prefix=f".{dest.name}.", suffix=".tmp", dir=str(dest.parent))
    try:
        if mode is not None:
            with contextlib.suppress(OSError):
                os.fchmod(fd, mode)
        with os.fdopen(fd, "wb") as f:
            f.write(data)
            f.flush()
            os.fsync(f.fileno())
        os.replace(tmp_name, dest)
    except Exception:
        with contextlib.suppress(OSError):
            os.unlink(tmp_name)
        raise


def load_community_addons(addons_dir: Path | None) -> set[str]:
    if addons_dir is None:
        return set()
    if not addons_dir.exists():
        raise FileNotFoundError(
            f"Community addons directory not found: {addons_dir} "
            "(pass --community-dir or --no-community-filter)"
        )
    return {p.name for p in addons_dir.iterdir() if p.is_dir()}


def _from_dict(cls: type[T], raw: Mapping[str, Any]) -> T:
    """Forward-compatible dataclass hydration (ignores unknown keys)."""
    allowed = {f.name for f in dataclasses.fields(cls)}
    filtered = {k: v for k, v in raw.items() if k in allowed}
    return cls(**filtered)


@dataclass(slots=True)
class HttpMeta:
    etag_raw: str | None = None
    last_modified: str | None = None
    size: int | None = None


def parse_http_meta(headers: Mapping[str, str]) -> HttpMeta:
    lowered = {k.lower(): v for k, v in headers.items()}

    etag_raw = lowered.get("etag")
    if etag_raw:
        etag_raw = etag_raw.strip() or None

    last_modified = lowered.get("last-modified")
    if last_modified:
        last_modified = last_modified.strip() or None

    size: int | None = None
    encoding = lowered.get("content-encoding", "identity").lower().strip()
    if encoding == "identity":
        if content_range := lowered.get("content-range"):
            tail = content_range.rsplit("/", 1)[-1].strip()
            if tail.isdigit():
                size = int(tail)
        elif content_length := lowered.get("content-length"):
            cl = content_length.strip()
            if cl.isdigit():
                size = int(cl)

    return HttpMeta(etag_raw=etag_raw, last_modified=last_modified, size=size)


def parse_asset_urls(text: str, community_addons: set[str]) -> tuple[set[str], set[str]]:
    """Return (asset_uris, non_community_modules) extracted from bundle text."""
    assets: set[str] = set()
    modules: set[str] = set()

    for raw in STATIC_SOURCE_RE.findall(text):
        cleaned = raw.split("?", 1)[0].split("#", 1)[0].rstrip(".:")
        if "*" in cleaned or "/static/" not in cleaned:
            continue

        prefix, rel = cleaned.split("/static/", 1)
        rel = rel.lstrip("/")
        if not rel or ".." in Path(rel).parts:
            continue

        mod_name = prefix.rsplit("/", 1)[-1].strip()
        if not MODULE_NAME_RE.match(mod_name) or mod_name in community_addons:
            continue

        modules.add(mod_name)
        if Path(rel).suffix.lower() in ALLOWED_ASSET_SUFFIXES:
            assets.add(f"{mod_name}/static/{rel}")

    return assets, modules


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
class BundleRecord:
    name: str
    attachment_id: int
    url: str
    checksum: str | None = None
    write_date: str | None = None
    file_size: int | None = None
    etag_raw: str | None = None
    last_modified: str | None = None
    http_size: int | None = None
    content_sha256: str | None = None
    assets: list[str] = field(default_factory=list)
    modules: list[str] = field(default_factory=list)
    status: str = "pending"  # ok | pending | failed
    last_error: str | None = None
    last_checked_at: str | None = None
    last_updated_at: str | None = None


@dataclass(slots=True)
class AssetRecord:
    uri: str
    module: str
    kind: str = "static"  # static | icon
    etag_raw: str | None = None
    last_modified: str | None = None
    http_size: int | None = None
    sha256: str | None = None
    status: str = "pending"  # pending | ok | failed | not_found
    needs_recheck: bool = False
    attempts: int = 0
    http_status: int | None = None
    last_error: str | None = None
    last_checked_at: str | None = None
    last_updated_at: str | None = None


@dataclass(slots=True)
class ModuleRecord:
    name: str
    icon_uri: str
    sources: list[str] = field(default_factory=list)
    last_seen_at: str | None = None


@dataclass(slots=True)
class ModuleManifest:
    # On ir.module.module
    name: str # technical_name
    category_id: int # into category_id.name after?
    shortdesc: str # Module name
    summary: str
    description: str
    author: str
    maintainer: str
    contributors: list[str]
    website: str

    # installed_version refers the latest version (the one on disk)
    installed_version: str # `version` on manifest

    url: str
    sequence: int
    dependencies_id: list[int] # to name later
    country_ids: list[int] # to country name later
    exclusion_ids: list[int] # Not sure
    auto_install: bool
    # state
    demo: bool # bool on ir.module, list on manifest []
    # test_data: bool
    license: str
    application: bool
    icon: str
    to_buy: bool
    iap_paid_service: bool

    # Manifest
    # bootstrap: bool = False  # web
    # assets: {},
    
    
    # cloc_exclude: [],
    # configurator_snippets: {},  # website themes
    # configurator_snippets_addons: {},  # website themes
    
    # data: [],
    
    # installable: bool = True,
    # images: [],  # website
    # kpi_providers: [],
    # live_test_url: '',  # website themes
    # new_page_templates: {},  # website themes
    # other_files: [],
    # post_init_hook: '',
    # post_load: '',
    # pre_init_hook: '',
    
    
    # test: [],
    # theme_customizations: {},  # themes
    # uninstall_hook: '',
    # version: '1.0',
    # web: bool = False,
    
    @classmethod
    def get_keys(cls):
        return [f.name for f in fields(cls)]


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

    def save(self, state: SyncState) -> None:
        payload = json.dumps(state.to_dict(), indent=2, sort_keys=True).encode("utf-8")
        with self._rwlock.write_lock():
            atomic_write_bytes(self.path, payload, mode=_OWNER_ONLY_MODE)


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

    p_manifest = sub.add_parser("manifest")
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

    def get(
        self,
        url: str,
        *,
        etag_raw: str | None = None,
        last_modified: str | None = None,
        timeout: tuple[float, float] | None = None,
    ) -> requests.Response:
        headers: dict[str, str] = {}
        if same_origin(url, self.config.base_url):
            headers["Authorization"] = f"bearer {self.config.api_key}"
        if etag_raw:
            headers["If-None-Match"] = etag_raw
        if last_modified:
            headers["If-Modified-Since"] = last_modified

        return self.session.get(
            url,
            headers=headers,
            timeout=timeout or (self.config.connect_timeout, self.config.read_timeout),
        )


class OdooApiError(Exception):
    """ Raised when odoo api endpoint error. """

class OdooApi:
    def __init__(self, config: ScraperConfig, http: HttpClient):
        self.config = config
        self.http = http

    def raise_for_status(self, res: requests.Response):
        if res.status_code // 100 == 3:
            return  # Do not raise on redirects to stay consistent with `requests`
        
        try:
            data = res.json()
        except ValueError:
            res.raise_for_status()
            return

        if isinstance(data, dict):
            # 1. Handle standard JSON-RPC nested 'error' format
            if error := data.get("error"):
                error_data = error.get("data", {})
                raise OdooApiError(
                    f"\nOdoo API Error: ({error.get('code')}) "
                    f"{error.get('message')}:\n"
                    f"ErrorType: {error_data.get('name')}\n"
                    f"Message: {error_data.get('message')}\n"
                    f"Traceback: {error_data.get('debug')}"
                )
            
            # 2. Handle Odoo /json/2/ flat error format (when HTTP status >= 400)
            if not res.ok and ("message" in data or "name" in data):
                raise OdooApiError(
                    f"\nOdoo API Error: ({res.status_code}) "
                    f"{data.get('message')}:\n"
                    f"ErrorType: {data.get('name')}\n"
                    f"Message: {data.get('message')}\n"
                    f"Traceback: {data.get('debug')}"
                )

        res.raise_for_status()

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
                self.raise_for_status(res)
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

    def get_manifest(self, modules: list[str]):
        domain = [
            ('name', 'in', modules)
        ]
        fields = [

        ]


@dataclass(slots=True)
class DownloadOutcome:
    uri: str
    action: str  # added | updated | unchanged | not_found | failed
    http_status: int | None = None
    meta: HttpMeta | None = None
    sha256: str | None = None
    error: str | None = None


class OdooStaticScraper:
    def __init__(self, config: ScraperConfig):
        self.config = config
        self.community_addons = load_community_addons(config.community_addons_dir)
        self.http = HttpClient(config)
        self.api = OdooApi(config, self.http)
        self.store = StateStore(config.state_file)
        self.state = self.store.load()

        self._dirty_ops = 0

    def close(self) -> None:
        self.http.close()

    def _validate_state_origin(self, *, force: bool) -> None:
        if not self.state.base_url:
            self.state.base_url = self.config.base_url
            return
        if self.state.base_url != self.config.base_url:
            if not force:
                raise RuntimeError(
                    f"State file belongs to {self.state.base_url}, "
                    f"not {self.config.base_url}. Use a separate --state file or pass --force."
                )
            self.state = SyncState(base_url=self.config.base_url)

    def _save_if_dirty(self, *, force: bool = False) -> None:
        if force or self._dirty_ops >= self.config.checkpoint_every:
            self.store.save(self.state)
            self._dirty_ops = 0

    def _register_module(self, mod_name: str, source: str, now: str) -> None:
        icon_uri = ICON_URL_TEMPLATE.format(module=mod_name)
        mod_rec = self.state.modules.get(mod_name)
        if mod_rec is None:
            self.state.modules[mod_name] = ModuleRecord(
                name=mod_name,
                icon_uri=icon_uri,
                sources=[source],
                last_seen_at=now,
            )
        else:
            if source not in mod_rec.sources:
                mod_rec.sources.append(source)
            mod_rec.last_seen_at = now

        if self.config.fetch_icons and icon_uri not in self.state.assets:
            self.state.assets[icon_uri] = AssetRecord(
                uri=icon_uri,
                module=mod_name,
                kind="icon",
                status="pending",
            )

    def _fetch_single_bundle(
        self,
        name: str,
        remote: dict[str, Any],
        existing: BundleRecord | None,
        *,
        force: bool,
    ) -> tuple[str, dict[str, Any] | None]:
        url = build_safe_url(self.config.base_url, remote["url"])
        use_cond = (not force) and existing is not None and existing.status == "ok"
        res = self.http.get(
            url,
            etag_raw=existing.etag_raw if use_cond else None,
            last_modified=existing.last_modified if use_cond else None,
        )
        if res.status_code == 304:
            return "not_modified", {"meta": parse_http_meta(res.headers)}
        res.raise_for_status()
        meta = parse_http_meta(res.headers)
        if meta.size is None:
            meta.size = len(res.content)
        assets, modules = parse_asset_urls(res.text, self.community_addons)
        return "updated", {
            "meta": meta,
            "sha256": sha256_bytes(res.content),
            "assets": sorted(assets),
            "modules": sorted(modules),
        }

    @staticmethod
    def _bundle_changed(existing: BundleRecord | None, remote: dict[str, Any]) -> bool:
        if existing is None or existing.status != "ok":
            return True
        if existing.url != remote.get("url"):
            return True
        remote_checksum = remote.get("checksum")
        if remote_checksum and existing.checksum:
            return remote_checksum != existing.checksum
        return (
            existing.attachment_id != remote.get("id")
            or existing.write_date != remote.get("write_date")
        )

    def _active_asset_uris(self) -> set[str]:
        active: set[str] = set()
        for bundle in self.state.bundles.values():
            active.update(bundle.assets)
        return active
    
    def _active_modules(self) -> set[str]:
        active: set[str] = set()
        for bundle in self.state.bundles.values():
            active.update(bundle.modules)
        # Preserve modules discovered by non-bundle collectors (e.g. ir.model.data).
        for mod_name, mod_rec in self.state.modules.items():
            if any(src != "bundle" for src in mod_rec.sources):
                active.add(mod_name)
        return active

    def _collect_targets(
        self,
        *,
        force: bool,
        check_assets: bool,
        retry_missing: bool,
    ) -> list[str]:
        active_uris = self._active_asset_uris()
        if self.config.fetch_icons:
            for mod_name in self._active_modules():
                icon_uri = ICON_URL_TEMPLATE.format(module=mod_name)
                if icon_uri not in self.state.assets:
                    self.state.assets[icon_uri] = AssetRecord(
                        uri=icon_uri, module=mod_name, kind="icon", status="pending"
                    )
                active_uris.add(icon_uri)

        targets: list[str] = []
        for uri in sorted(active_uris):
            rec = self.state.assets.get(uri)
            if rec is None:
                continue
            if force or check_assets:
                if rec.status != "not_found" or retry_missing or force:
                    targets.append(uri)
                continue
            if rec.status in ("pending", "failed") or rec.needs_recheck:
                targets.append(uri)
                continue
            if rec.status == "not_found":
                if retry_missing:
                    targets.append(uri)
                continue
            # Repair files deleted from disk even if bundle/ETag didn't change.
            try:
                if not safe_resolve_under(self.config.output_dir, uri).exists():
                    targets.append(uri)
            except ValueError:
                continue

        return targets

    def _download_worker(
        self,
        uri: str,
        existing: AssetRecord,
        *,
        force: bool,
    ) -> DownloadOutcome:
        try:
            dest = safe_resolve_under(self.config.output_dir, uri)
        except ValueError as exc:
            return DownloadOutcome(uri=uri, action="failed", error=str(exc))

        local_exists = dest.exists()
        use_cond = (not force) and local_exists and existing.status == "ok"
        url = build_safe_url(self.config.base_url, uri)

        try:
            res = self.http.get(
                url,
                etag_raw=existing.etag_raw if use_cond else None,
                last_modified=existing.last_modified if use_cond else None,
            )
        except requests.RequestException as exc:
            return DownloadOutcome(uri=uri, action="failed", error=str(exc))

        meta = parse_http_meta(res.headers)
        if res.status_code == 304 and local_exists:
            return DownloadOutcome(uri=uri, action="unchanged", http_status=304, meta=meta)

        if res.status_code in PERMANENT_MISSING_CODES:
            return DownloadOutcome(
                uri=uri,
                action="not_found",
                http_status=res.status_code,
                meta=meta,
                error=f"HTTP {res.status_code}",
            )

        if not res.ok:
            return DownloadOutcome(
                uri=uri,
                action="failed",
                http_status=res.status_code,
                meta=meta,
                error=f"HTTP {res.status_code} {res.reason}",
            )

        content = res.content
        if meta.size is None:
            meta.size = len(content)
        digest = sha256_bytes(content)

        if not force and local_exists and existing.sha256 == digest:
            return DownloadOutcome(
                uri=uri, action="unchanged", http_status=res.status_code, meta=meta, sha256=digest
            )

        try:
            atomic_write_bytes(dest, content)
        except OSError as exc:
            return DownloadOutcome(uri=uri, action="failed", error=f"Disk write failed: {exc}")

        action = "updated" if local_exists else "added"
        return DownloadOutcome(
            uri=uri, action=action, http_status=res.status_code, meta=meta, sha256=digest
        )

    # --- Public commands ---------------------------------------------------

    def status(self, *, verify_hash: bool = False, as_json: bool = False) -> int:
        remote_bundles = self.api.get_asset_bundles()
        remote_names = set(remote_bundles)
        local_names = set(self.state.bundles)

        new_bundles = sorted(n for n in remote_names if n not in self.state.bundles)
        removed_bundles = sorted(n for n in local_names if n not in remote_names)
        failed_bundles = sorted(n for n, b in self.state.bundles.items() if b.status == "failed")
        modified_bundles = sorted(
            n
            for n in (remote_names & local_names)
            if self.state.bundles[n].status == "ok"
            and self._bundle_changed(self.state.bundles[n], remote_bundles[n])
        )

        active_assets = self._active_asset_uris()
        active_modules = self._active_modules()
        active_icons = (
            {ICON_URL_TEMPLATE.format(module=m) for m in active_modules}
            if self.config.fetch_icons
            else set()
        )
        expected_uris = active_assets | active_icons

        pending, failed, missing_local, modified_local, recheck, not_found, orphaned = (
            [], [], [], [], [], [], []
        )

        for uri, rec in sorted(self.state.assets.items()):
            if uri not in expected_uris:
                orphaned.append(uri)
                continue
            if rec.status == "pending":
                pending.append(uri)
            elif rec.status == "failed":
                failed.append(uri)
            elif rec.status == "not_found":
                not_found.append(uri)
            elif rec.status == "ok":
                if rec.needs_recheck:
                    recheck.append(uri)
                try:
                    dest = safe_resolve_under(self.config.output_dir, uri)
                except ValueError:
                    failed.append(uri)
                    continue
                if not dest.exists():
                    missing_local.append(uri)
                elif verify_hash and rec.sha256 and sha256_file(dest) != rec.sha256:
                    modified_local.append(uri)
        
        report = {
            "base_url": self.config.base_url,
            "last_sync_at": self.state.last_sync_at,
            "bundles": {
                "remote_total": len(remote_bundles),
                "tracked_total": len(self.state.bundles),
                "new": new_bundles,
                "modified": modified_bundles,
                "removed": removed_bundles,
                "failed": failed_bundles,
            },
            "assets": {
                "tracked_total": len(self.state.assets),
                "pending": pending,
                "recheck": recheck,
                "failed": failed,
                "missing_local": missing_local,
                "modified_local": modified_local,
                "not_found": not_found,
                "orphaned": orphaned,
            },
        }

        if as_json:
            print(json.dumps(report, indent=2))
            return 0
        
        print(f"Base URL:  {self.config.base_url}")
        print(f"Last sync: {self.state.last_sync_at or 'never'}")
        print(
            f"\nBundles (remote={len(remote_bundles)}, tracked={len(self.state.bundles)}):\n"
            f"  new={len(new_bundles)}  modified={len(modified_bundles)}  "
            f"removed={len(removed_bundles)}  failed={len(failed_bundles)}"
        )
        print(
            f"\nAssets & Icons (tracked={len(self.state.assets)}):\n"
            f"  pending={len(pending)}  recheck={len(recheck)}  failed={len(failed)}  "
            f"missing_local={len(missing_local)}  modified_local={len(modified_local)}  "
            f"not_found={len(not_found)}  orphaned={len(orphaned)}"
        )
        for label, items in (
            ("New bundles", new_bundles),
            ("Modified bundles", modified_bundles),
            ("Removed bundles", removed_bundles),
            ("Failed bundles", failed_bundles),
            ("Failed assets", failed),
            ("Missing locally", missing_local),
            ("Modified locally", modified_local),
        ):
            if items:
                print(f"  {label} ({len(items)}):")
                for item in items:
                    print(f"    {item}")
        return 0

    def fetch(self, *, force: bool = False, allow_empty: bool = False) -> dict[str, int]:
        self._validate_state_origin(force=force)
        remote_bundles = self.api.get_asset_bundles()
        if (
            not remote_bundles
            and self.state.bundles
            and not (allow_empty or force)
            ):
            raise RuntimeError(
                "Server returned 0 asset bundles while state tracks existing bundles. "
                "Aborting to prevent accidental wipe (pass --allow-empty if intended)."
            )

        now = utc_now_iso()
        stats = {"updated": 0, "unchanged": 0, "removed": 0, "failed": 0}

        # Drop bundles that vanished from the server.
        removed_names = [n for n in self.state.bundles if n not in remote_bundles]
        for name in removed_names:
            del self.state.bundles[name]
            stats["removed"] += 1
            self._dirty_ops += 1
        
        try:
            for name, remote in sorted(remote_bundles.items()):
                existing = self.state.bundles.get(name)
                if not force and not self._bundle_changed(existing, remote):
                    stats["unchanged"] += 1
                    continue

                print(f"  fetching {name}")
                try:
                    status, payload = self._fetch_single_bundle(name, remote, existing, force=force)
                except requests.RequestException as exc:
                    stats["failed"] += 1
                    print(f"  [BUNDLE FAIL] {name} -> {exc}", file=sys.stderr)
                    # Preserve previous manifest/checksum on error so next pull retries cleanly.
                    if existing is None:
                        self.state.bundles[name] = BundleRecord(
                            name=name,
                            attachment_id=remote["id"],
                            url=remote["url"],
                            status="failed",
                            last_error=str(exc),
                            last_checked_at=now,
                        )
                    else:
                        existing.status = "failed"
                        existing.last_error = str(exc)
                        existing.last_checked_at = now
                    self._dirty_ops += 1
                    self._save_if_dirty()
                    continue
                
                meta: HttpMeta = payload["meta"]
                if status == "not_modified" and existing is not None:
                    existing.attachment_id = remote["id"]
                    existing.url = remote["url"]
                    existing.checksum = remote.get("checksum")
                    existing.write_date = remote.get("write_date")
                    existing.file_size = remote.get("file_size")
                    existing.etag_raw = meta.etag_raw or existing.etag_raw
                    existing.last_modified = meta.last_modified or existing.last_modified
                    existing.status = "ok"
                    existing.last_error = None
                    existing.last_checked_at = now
                    stats["unchanged"] += 1
                else:
                    assets: list[str] = payload["assets"]
                    modules: list[str] = payload["modules"]
                    self.state.bundles[name] = BundleRecord(
                        name=name,
                        attachment_id=remote["id"],
                        url=remote["url"],
                        checksum=remote.get("checksum"),
                        write_date=remote.get("write_date"),
                        file_size=remote.get("file_size"),
                        etag_raw=meta.etag_raw,
                        last_modified=meta.last_modified,
                        http_size=meta.size,
                        content_sha256=payload["sha256"],
                        assets=assets,
                        modules=modules,
                        status="ok",
                        last_error=None,
                        last_checked_at=now,
                        last_updated_at=now,
                    )
                    for uri in assets:
                        mod_name = uri.split("/static/", 1)[0]
                        rec = self.state.assets.get(uri)
                        if rec is None:
                            self.state.assets[uri] = AssetRecord(
                                uri=uri, module=mod_name, kind="static", status="pending"
                            )
                        elif rec.status in ("ok", "pending"):
                            rec.needs_recheck = True
                    for mod_name in modules:
                        self._register_module(mod_name, "bundle", now)
                    stats["updated"] += 1

                self._dirty_ops += 1
                self._save_if_dirty()
        finally:
            self._save_if_dirty(force=True)
        
        print(
            f"Bundles: updated={stats['updated']} unchanged={stats['unchanged']} "
            f"removed={stats['removed']} failed={stats['failed']}"
        )
        return stats

    def prune(self) -> int:
        active_uris = self._active_asset_uris()
        if self.config.fetch_icons:
            active_uris |= {ICON_URL_TEMPLATE.format(module=m) for m in self._active_modules()}

        orphans = [uri for uri in list(self.state.assets) if uri not in active_uris]
        removed = 0
        for uri in orphans:
            with contextlib.suppress(ValueError, OSError):
                dest = safe_resolve_under(self.config.output_dir, uri)
                if dest.exists():
                    dest.unlink()
                # Clean empty parent dirs up to output_dir.
                parent = dest.parent
                while parent != self.config.output_dir and parent.exists():
                    try:
                        parent.rmdir()
                    except OSError:
                        break
                    parent = parent.parent
            del self.state.assets[uri]
            removed += 1
            self._dirty_ops += 1

        # Remove modules with no remaining active sources.
        active_mods = self._active_modules()
        for mod_name in [m for m in self.state.modules if m not in active_mods]:
            del self.state.modules[mod_name]
            self._dirty_ops += 1

        self._save_if_dirty(force=True)
        return removed

    def pull(
        self,
        *,
        force: bool = False,
        check_assets: bool = False,
        retry_missing: bool = False,
        do_prune: bool = False,
        allow_empty: bool = False,
    ) -> int:
        bundle_stats = self.fetch(force=force, allow_empty=allow_empty)
        targets = self._collect_targets(
            force=force, check_assets=check_assets, retry_missing=retry_missing
        )
        asset_stats = {"added": 0, "updated": 0, "unchanged": 0, "not_found": 0, "failed": 0}

        if targets:
            self.config.output_dir.mkdir(parents=True, exist_ok=True)
            print(f"\nSyncing {len(targets)} assets/icons with {self.config.workers} workers...")
            try:
                with concurrent.futures.ThreadPoolExecutor(max_workers=self.config.workers) as pool:
                    futures = [
                        pool.submit(self._download_worker, uri, self.state.assets[uri], force=force)
                        for uri in targets
                    ]
                    for fut in concurrent.futures.as_completed(futures):
                        outcome = fut.result()
                        now = utc_now_iso()
                        rec = self.state.assets[outcome.uri]
                        rec.last_checked_at = now
                        rec.http_status = outcome.http_status
                        asset_stats[outcome.action] += 1

                        if outcome.action in ("added", "updated", "unchanged"):
                            if outcome.meta:
                                rec.etag_raw = outcome.meta.etag_raw or rec.etag_raw
                                rec.last_modified = outcome.meta.last_modified or rec.last_modified
                                rec.http_size = outcome.meta.size or rec.http_size
                            if outcome.sha256:
                                rec.sha256 = outcome.sha256
                            if outcome.action in ("added", "updated"):
                                rec.last_updated_at = now
                                print(f"  [{outcome.action.upper()}] {outcome.uri}")
                            rec.status = "ok"
                            rec.needs_recheck = False
                            rec.attempts = 0
                            rec.last_error = None
                        elif outcome.action == "not_found":
                            rec.status = "not_found"
                            rec.needs_recheck = False
                            rec.attempts += 1
                            rec.last_error = outcome.error
                            if rec.kind != "icon":
                                print(f"  [404] {outcome.uri}")
                        else:
                            rec.status = "failed"
                            rec.attempts += 1
                            rec.last_error = outcome.error
                            print(f"  [FAIL] {outcome.uri} -> {outcome.error}", file=sys.stderr)

                        self._dirty_ops += 1
                        self._save_if_dirty()
            finally:
                self._save_if_dirty(force=True)
        else:
            print("\nAll tracked assets and icons are already up to date.")

        pruned = self.prune() if do_prune else 0
        self.state.last_sync_at = utc_now_iso()
        self.store.save(self.state)

        print(
            f"\nSummary: added={asset_stats['added']} updated={asset_stats['updated']} "
            f"unchanged={asset_stats['unchanged']} not_found={asset_stats['not_found']} "
            f"failed={asset_stats['failed']} pruned={pruned}"
        )
        has_errors = bundle_stats["failed"] > 0 or asset_stats["failed"] > 0
        return 1 if has_errors else 0

    def manifest(self):
        domain: list[Any] = [
            ['name', '=', 'account_accountant']
        ]
        res = self.api.req(
            f"ir.module.module/search_read",
            {
                "domain": domain,
                "fields": ModuleManifest.get_keys(),
            },
            should_retry=True,
        )
        for r in res:
            print(r["category_id"])
            cat_res = self.api.req(
                "ir.module.category/search_read",
                {
                    "domain": [["id", "=", r['category_id']]],
                    "fields": ["parent_id", "child_ids", "module_ids", "exclusive"],
                }
            )
            print("MANIFEST", cat_res)

def main(argv: list[str] | None = None) -> int:
    if not argv:
        argv = ['manifest']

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
        if args.command == "fetch":
            stats = scraper.fetch(force=args.force, allow_empty=args.allow_empty)
            return 1 if stats["failed"] else 0
        if args.command == "pull":
            return scraper.pull(
                force=args.force,
                check_assets=args.check_assets,
                retry_missing=args.retry_missing,
                do_prune=args.prune,
                allow_empty=args.allow_empty,
            )
        if args.command == "manifest":
            return scraper.manifest()
        return 2
    except KeyboardInterrupt:
        print(
            "\nInterrupted; progress checkpointed to state file.",
            file=sys.stderr
        )
        return 130
    finally:
        scraper.close()

    return 1


if __name__ == "__main__":
    raise SystemExit(main())
