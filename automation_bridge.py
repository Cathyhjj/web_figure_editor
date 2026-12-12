"""In-memory rendezvous between local MCP clients and live editor pages."""
import re
import secrets
import threading
import time

MAX_AUTOMATION_BODY = 36 * 1024 * 1024
COMMAND_TIMEOUT = 45
# pdf.js permits 120 s for native text outlines, plus discovery and rendering.
PDF_EXPORT_TIMEOUT = 135
METHODS = {"get_state", "import_assets", "check_sources", "inspect_svg", "batch_edit", "duplicate_slide", "preview", "preview_batch",
           "apply_preview", "check_export", "export", "history", "save"}
SESSION_ID = re.compile(r"[A-Za-z0-9_-]{32}")


def command_timeout_seconds(command):
    if command.get("method") == "export" and command.get("params", {}).get("format") == "pdf":
        return PDF_EXPORT_TIMEOUT
    return COMMAND_TIMEOUT


class AutomationError(Exception):
    def __init__(self, status, message):
        self.status = status
        super().__init__(message)


def fields(value, allowed, required=()):
    if not isinstance(value, dict) or set(value) - set(allowed) or set(required) - set(value):
        raise AutomationError(400, "Invalid automation request fields.")


def summary(value):
    fields(value, {"name", "projectId", "slideId", "revision"})
    if any(not isinstance(v, str) or len(v) > 300 for v in value.values()):
        raise AutomationError(400, "Invalid page summary.")
    return dict(value)


class AutomationBridge:
    def __init__(self, *, command_timeout=None, poll_timeout=10, session_timeout=60):
        self.condition = threading.Condition()
        self.sessions = {}
        self.command_timeout = command_timeout
        self.poll_timeout = poll_timeout
        self.session_timeout = session_timeout

    def _prune(self):
        now = time.monotonic()
        count = len(self.sessions)
        for key, session in list(self.sessions.items()):
            pending = session["pending"]
            # The page cannot send another poll while a delivered export is running.
            if pending and pending["delivered"] and now < pending["deadline"]:
                continue
            if now - session["seen"] > self.session_timeout:
                del self.sessions[key]
        if len(self.sessions) != count:
            self.condition.notify_all()

    def _session(self, identifier):
        if not isinstance(identifier, str) or identifier not in self.sessions:
            raise AutomationError(404, "Page disconnected or expired. List sessions and read state again.")
        return self.sessions[identifier]

    def handle(self, action, data):
        if action == "command":
            return self.command(data)
        with self.condition:
            self._prune()
            if action == "register":
                fields(data, {"summary", "sessionId"}, {"summary"})
                metadata = summary(data["summary"])
                # A page that reconnects after a server restart, sleep or network error keeps
                # its ID, so references already given to an agent remain valid.
                identifier = data.get("sessionId")
                if identifier is not None:
                    if not isinstance(identifier, str) or not SESSION_ID.fullmatch(identifier):
                        raise AutomationError(400, "Invalid session ID.")
                    self.sessions.pop(identifier, None)
                    self.condition.notify_all()
                if len(self.sessions) >= 32:
                    raise AutomationError(429, "Too many connected editor pages.")
                identifier = identifier or secrets.token_urlsafe(24)
                self.sessions[identifier] = {"summary": metadata, "seen": time.monotonic(), "pending": None, "polling": False}
                return {"sessionId": identifier}
            if action == "sessions":
                fields(data, set())
                return {"sessions": [{"sessionId": key, **value["summary"], "busy": value["pending"] is not None}
                                     for key, value in self.sessions.items()]}
            if action not in {"poll", "result", "disconnect"}:
                raise AutomationError(404, "Unknown automation endpoint.")
            allowed = {"sessionId", "summary"} if action == "poll" else {"sessionId", "commandId", "result"} if action == "result" else {"sessionId"}
            fields(data, allowed, allowed if action != "poll" else {"sessionId", "summary"})
            session = self._session(data["sessionId"])
            session["seen"] = time.monotonic()
            if action == "disconnect":
                del self.sessions[data["sessionId"]]
                self.condition.notify_all()
                return {"disconnected": True}
            if action == "result":
                result = data["result"]
                fields(result, {"ok", "value", "error"}, {"ok"})
                if type(result["ok"]) is not bool or (not result["ok"] and not isinstance(result.get("error"), str)):
                    raise AutomationError(400, "Invalid command result.")
                pending = session["pending"]
                if pending and pending["id"] == data["commandId"] and pending["delivered"]:
                    pending["result"] = result
                    self.condition.notify_all()
                # Results may be delivered again after a lost HTTP response. They
                # are acknowledged but never cause a second execution.
                return {"received": True}
            session["summary"] = summary(data["summary"])
            if session["polling"]:
                raise AutomationError(409, "This page already has a pending poll.")
            session["polling"] = True
            try:
                deadline = time.monotonic() + self.poll_timeout
                while True:
                    if self._session(data["sessionId"]) is not session:
                        raise AutomationError(404, "Page disconnected or expired. List sessions and read state again.")
                    pending = session["pending"]
                    if pending and not pending["delivered"] and time.monotonic() < pending["deliverBy"]:
                        pending["delivered"] = True
                        return {"command": {key: pending[key] for key in ("id", "method", "params", "expiresAt")}}
                    remaining = deadline - time.monotonic()
                    if remaining <= 0:
                        return {"command": None}
                    self.condition.wait(remaining)
            finally:
                session["polling"] = False
                session["seen"] = time.monotonic()

    def command(self, data):
        fields(data, {"sessionId", "method", "params"}, {"sessionId", "method", "params"})
        if not isinstance(data["method"], str) or data["method"] not in METHODS or not isinstance(data["params"], dict):
            raise AutomationError(400, "Unknown command or invalid arguments.")
        with self.condition:
            self._prune()
            session = self._session(data["sessionId"])
            if session["pending"]:
                raise AutomationError(409, "This page is executing another command. Read state before retrying.")
            timeout = command_timeout_seconds(data) if self.command_timeout is None else self.command_timeout
            started = time.monotonic()
            pending = {"id": secrets.token_urlsafe(24), "method": data["method"], "params": data["params"],
                       "deliverBy": started + min(timeout, COMMAND_TIMEOUT), "deadline": started + timeout,
                       "expiresAt": int((time.time() + timeout) * 1000),
                       "delivered": False, "result": None}
            session["pending"] = pending
            self.condition.notify_all()
            try:
                while pending["result"] is None:
                    if self._session(data["sessionId"]) is not session:
                        raise AutomationError(404, "Page reconnected while the command was pending. Read state before retrying.")
                    remaining = pending["deadline" if pending["delivered"] else "deliverBy"] - time.monotonic()
                    if remaining <= 0:
                        detail = "It was delivered; the outcome is unknown. Read state before retrying any edit." if pending["delivered"] else "It was not delivered and will not execute."
                        raise AutomationError(504, "Editor command timed out. " + detail)
                    self.condition.wait(remaining)
                result = pending["result"]
                if not result["ok"]:
                    raise AutomationError(422, result["error"])
                return result.get("value", {})
            finally:
                session["pending"] = None
                self.condition.notify_all()
