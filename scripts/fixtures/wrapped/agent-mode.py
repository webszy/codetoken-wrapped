"""Independent, offline conformance witness for synthetic fixtures only.

Run with python3 -I -S, an empty PATH and an explicit test home. This tests the
documented event layouts, not arbitrary user histories. No official code imports.
"""
import datetime as dt
import hashlib
import json
import re
import shutil
import sqlite3
import sys
from collections import Counter, defaultdict
from pathlib import Path
from zoneinfo import ZoneInfo


def require(condition):
    if not condition:
        raise ValueError("invalid fixture or report")


def unique(items):
    result = dict(items)
    require(len(result) == len(items) and "__proto__" not in result)
    return result


def parse(text):
    return json.loads(text, object_pairs_hook=unique)


def schema_check(value, rule):
    # All assertions used in this pinned Draft 7 document, with local refs only.
    if "$ref" in rule:
        return schema_check(value, schema["definitions"][rule["$ref"].split("/")[-1]])
    if "anyOf" in rule:
        for option in rule["anyOf"]:
            try:
                schema_check(value, option)
                return
            except ValueError:
                pass
        raise ValueError("no matching branch")
    types = {"object": dict, "array": list, "integer": int, "string": str, "null": type(None)}
    require(type(value) is types[rule["type"]])
    if "const" in rule:
        require(value == rule["const"])
    if "enum" in rule:
        require(value in rule["enum"])
    if isinstance(value, dict):
        require(rule["additionalProperties"] is False and set(value) == set(rule["required"]))
        for key, child in value.items():
            schema_check(child, rule["properties"][key])
    elif isinstance(value, list):
        require(len(value) <= rule["maxItems"])
        for item in value:
            schema_check(item, rule["items"])
    elif isinstance(value, str):
        require(rule.get("minLength", 0) <= len(value) <= rule.get("maxLength", 100))
        if "pattern" in rule:
            require(re.fullmatch(rule["pattern"], value, flags=re.ASCII))
        if rule.get("format") == "date-time":
            instant(value)
        if rule.get("format") == "date":
            dt.date.fromisoformat(value)
    elif isinstance(value, int):
        require(value >= rule.get("minimum", 0) and value <= rule["maximum"])
        require(value > rule.get("exclusiveMinimum", -1))


def instant(value):
    return dt.datetime.fromisoformat(value.replace("Z", "+00:00"))


def iso(value):
    return value.astimezone(dt.timezone.utc).isoformat(timespec="milliseconds").replace("+00:00", "Z")


def check_amounts(tokens):
    total, inp, out, read, write, reasoning = [tokens[k] for k in keys]
    for n in tokens.values():
        require(n is None or type(n) is int and 0 <= n <= 9007199254740991)
    cache = (read or 0) + (write or 0)
    require(inp is None or inp >= cache)
    require(out is None or out >= (reasoning or 0))
    if None not in (inp, out):
        require(total == inp + out)
    minimum = (cache if inp is None else inp) + ((reasoning or 0) if out is None else out)
    require(total is None or total >= minimum)


def add(rows, subset=False):
    known = [n for n in rows if n is not None]
    return sum(known) if known and (subset or len(known) == len(rows)) else None


def aggregate(rows):
    totals = [row["tokens"]["totalTokens"] for row in rows]
    mixed = None in totals and any(n is not None for n in totals)
    result = {k: None if mixed and k != "totalTokens" else add(
        [row["tokens"][k] for row in rows], k == "totalTokens") for k in keys}
    check_amounts(result)
    return result


def events(path):
    require(path.is_file() and not path.is_symlink() and path.stat().st_size <= 1048576)
    with path.open(encoding="utf-8") as stream:
        for line in stream:
            if line.strip():
                yield parse(line)


def fields(data):
    # Only bounded length-delimited / varint fields in the synthetic protobuf.
    require(len(data) <= 4096)
    stream = iter(data)

    def number(first):
        n = first & 127
        shift = 7
        while first & 128:
            require(shift <= 63)
            first = next(stream)
            n |= (first & 127) << shift
            shift += 7
        return n

    result = {}
    for byte in stream:
        field, wire = divmod(number(byte), 8)
        require(field > 0 and field not in result and wire in (0, 2))
        n = number(next(stream))
        if wire == 2:
            require(n <= len(data))
            n = bytes(next(stream) for _ in range(n))
        result[field] = n
    return result


def collect():
    rows, attempts, warnings = [], [], Counter()
    seen = {}
    roots = {
        "codex": (".codex", "codex_usage_record"),
        "claude-code": (".claude", "claude_messages"),
        "grok-cli": (".grok", "grok_acp"),
        "antigravity-cli": (".gemini/antigravity-cli", "antigravity_cli_sqlite"),
        "antigravity-ide": (".gemini/antigravity", "antigravity_ide_local"),
    }
    selected = [] if choice == "all" else (list(roots)[-2:] if choice == "antigravity" else [choice])
    for agent in selected or roots:
        folder, source = roots[agent]
        root = home / folder
        require(not root.is_symlink())
        unsupported = False
        detected = root.is_dir()
        observed = False

        def record(session, key, at, model, parts, calls=1):
            require(session and key)
            stamp = instant(at)
            if not start <= stamp < end:
                return
            local = stamp.astimezone(zone)
            tokens = dict(zip(keys, parts))
            check_amounts(tokens)
            row = dict(agent=agent, session=session, at=iso(stamp), date=local.date().isoformat(),
                       hour=local.hour, model=model if model in models else "unknown",
                       tokens=tokens, modelRequests=calls)
            require((agent, key) not in seen or seen[agent, key] == row)
            seen[agent, key] = row

        if agent == "codex":
            for directory in ("sessions", "archived_sessions"):
                for path in sorted((root / directory).glob("rollout-*")):
                    if path.suffix != ".jsonl":
                        unsupported = True
                        continue
                    session = model = None
                    for row in events(path):
                        p = row["payload"]
                        if row["type"] == "session_meta":
                            session, model = p["id"], None
                        elif row["type"] == "turn_context":
                            model = p.get("model")
                        elif row["type"] == "token_usage_record":
                            observed = True
                            u = p["usage"]
                            if p.get("is_estimate"):
                                continue
                            require(not p.get("inherited") and not p.get("included_in_parent"))
                            parts = [u.get(k) for k in ("total_tokens", "input_tokens", "output_tokens",
                                     "cached_input_tokens", "cache_write_input_tokens", "reasoning_output_tokens")]
                            if parts[0] is None:
                                parts[0] = add(parts[1:3])
                            require(parts[0] is not None)
                            record(session, p["response_id"], row["timestamp"],
                                   (p.get("model") or model or "").split("/")[-1], parts)
                        else:
                            raise ValueError("unsupported fixture")
        elif agent == "claude-code":
            for path in sorted(root.glob("projects/*/*.jsonl")):
                observed = True
                for row in events(path):
                    m = row["message"]
                    if row["type"] != "assistant" or not m.get("stop_reason"):
                        continue
                    u = m["usage"]
                    read, write = u.get("cache_read_input_tokens"), u.get("cache_creation_input_tokens")
                    inp, out = add([u.get("input_tokens"), read, write]), u.get("output_tokens")
                    record(row["sessionId"], m["id"], row["timestamp"], m["model"],
                           [u.get("total_tokens", add([inp, out])), inp, out, read, write, None])
        elif agent == "grok-cli":
            for path in sorted(root.glob("sessions/*/*/updates.jsonl")):
                observed = True
                for row in events(path):
                    update = row["params"]["update"]
                    require(update["sessionUpdate"] == "turn_completed")
                    u = update["usage"]
                    require(u["modelCalls"] == 1)
                    record(row["params"]["sessionId"], update["prompt_id"], row["timestamp"],
                           update["model"], [u.get(k) for k in keys])
        else:
            for path in sorted(root.glob("conversations/*.db")):
                require(not path.is_symlink())
                observed = True
                db = sqlite3.connect(path.as_uri() + "?mode=ro&immutable=1", uri=True)
                try:
                    db.execute("PRAGMA query_only=ON")
                    db.execute("PRAGMA trusted_schema=OFF")
                    for (blob,) in db.execute("SELECT data FROM gen_metadata ORDER BY idx"):
                        chat = fields(fields(blob)[1])
                        u = fields(chat[4])
                        require(u[3] == u[9] + u[10])
                        inp = u[2] + u[4] + u[5]
                        sec = fields(fields(chat[9])[4])[1]
                        stamp = dt.datetime.fromtimestamp(sec, dt.timezone.utc)
                        record(path.name, u[11], iso(stamp), None, [inp + u[3], inp, u[3], u[5], u[4], u[9]])
                finally:
                    db.close()
        attempts.append((agent, source, detected, observed, unsupported))

    for (agent, key), row in seen.items():
        if agent == "antigravity-cli" and ("antigravity-ide", key) in seen:
            require(dict(row, agent="antigravity-ide") == seen["antigravity-ide", key])
            continue
        rows.append(row)

    def bounds(group):
        times = [r["at"] for r in group]
        return dict(firstRecordAt=min(times, default=None), lastRecordAt=max(times, default=None))

    def availability(group):
        return {k: "none" if all(r["tokens"][k] is None for r in group)
                else "complete" if all(r["tokens"][k] is not None for r in group)
                else "partial" for k in keys}

    def usage(group):
        return dict(tokens=aggregate(group), modelRequests=add([r["modelRequests"] for r in group]))

    def gaps(group, coverage):
        return sum(any(coverage[k] == "partial" and r["tokens"][k] is None for k in keys) for r in group)

    agents, known, unknown, coverage = [], [], [], []
    for agent, source, detected, observed, unsupported in attempts:
        group = [r for r in rows if r["agent"] == agent]
        avail = availability(group)
        require(not (group and unsupported))
        if unsupported:
            warnings["UNSUPPORTED_LOG_FORMAT"] += 1
        status = "unsupported" if unsupported else "no_data" if detected else "not_detected"
        if group:
            status = "partial" if "partial" in avail.values() else "success"
            if status == "partial":
                warnings["PARTIAL_TOKEN_COVERAGE"] += gaps(group, avail)
            agents.append(dict(agentId=agent, status=status, sessions=len({r["session"] for r in group}), **usage(group)))
            groups = defaultdict(list)
            for row in group:
                groups[row["model"]].append(row)
            for model, items in groups.items():
                if model == "unknown":
                    warnings["UNKNOWN_MODEL"] += len(items)
                dest = known if model != "unknown" else unknown
                dest.append(dict(agentId=agent, modelId=model, **usage(items)))
        coverage.append(dict(agentId=agent, adapterVersion="0.1.0", status=status, **bounds(group),
                             sources=[dict(type=source, **bounds(group))] if observed else [],
                             timePrecision="event" if group else "none", tokenCoverage=avail,
                             omittedRecords=None if unsupported else 0))

    def buckets(key):
        groups = defaultdict(list)
        for row in rows:
            groups[row[key]].append(row)
        return [{key: label, "tokens": aggregate(group), "activityEvents": len(group)}
                for label, group in sorted(groups.items())]

    daily, hourly = buckets("date"), buckets("hour")
    streak = longest = 0
    prev = None
    for day in daily:
        day_number = dt.date.fromisoformat(day["date"]).toordinal()
        streak = streak + 1 if prev == day_number - 1 else 1
        prev, longest = day_number, max(longest, streak)
    peak = max(daily, key=lambda r: r["tokens"]["totalTokens"], default={})
    busiest = max(hourly, key=lambda r: r["activityEvents"], default={})
    statuses = {r["status"] for r in coverage}
    status = ("partial" if "partial" in statuses or agents and "unsupported" in statuses
              else "success" if agents else "unsupported" if "unsupported" in statuses
              else "no_data" if "no_data" in statuses else "not_detected")
    overall = availability(rows)
    if "partial" in overall.values() and not warnings["PARTIAL_TOKEN_COVERAGE"]:
        warnings["PARTIAL_TOKEN_COVERAGE"] = gaps(rows, overall)
    return dict(
        schemaVersion="1.0.0",
        metadata=dict(year=2026, startAt=iso(start), endAt=iso(end), collectedAt=cutoff, generatedAt=cutoff,
                      timeZone=zone.key, scope="current_device_available_history", collectorVersion="0.1.0"),
        selection=dict(mode="selected" if selected else "auto", selectedAgentIds=selected,
                       discoveredAgentIds=[r["agentId"] for r in coverage if r["status"] != "not_detected"],
                       includedAgentIds=[a["agentId"] for a in agents]),
        coverage=dict(status=status, agents=coverage, **bounds(rows), tokenCoverage=overall,
                      timePrecision="event" if rows else "none", omittedRecords=add([r["omittedRecords"] for r in coverage])),
        summary=dict(**usage(rows), sessions=add([a["sessions"] for a in agents]), agentCount=len(agents),
                     modelCount=len({r["modelId"] for r in known}), activityEvents=len(rows)),
        agents=agents, models=known, daily=daily, hourly=hourly,
        activity=dict(activeDays=len(daily), longestStreak=longest, peakDate=peak.get("date"),
                      peakDayTokens=peak.get("tokens", {}).get("totalTokens"), mostActiveHour=busiest.get("hour")),
        unattributed=dict(models=unknown, date=None, hour=None),
        warnings=[dict(code=code, count=count) for code, count in warnings.items()])


def validate(report):
    schema_check(report, schema)
    summary = report["summary"]
    check_amounts(summary["tokens"])
    partitions = report["models"] + report["unattributed"]["models"]
    for group in [report["agents"], partitions, report["daily"], report["hourly"]]:
        for part in group:
            check_amounts(part["tokens"])
        require(aggregate(group) == summary["tokens"])
    for group in [report["daily"], report["hourly"]]:
        require(sum(r["activityEvents"] for r in group) == summary["activityEvents"])
    for group in [report["agents"], partitions]:
        require(add([r["modelRequests"] for r in group]) == summary["modelRequests"])
    require(report["activity"]["activeDays"] == len(report["daily"]))
    require(report["selection"]["includedAgentIds"] == [r["agentId"] for r in report["agents"]])
    require(report["metadata"]["year"] == 2026)
    require(report["selection"]["mode"] == ("auto" if choice == "all" else "selected"))
    require(report == collect())  # rebuild from the original fixture before accepting serialized bytes


require(shutil.which("node") is None)
home = Path.cwd()
require(home.name.startswith("wrapped-test-"))
choice, zone_name, cutoff, expected = sys.argv[1:]
zone = ZoneInfo(zone_name)
start = dt.datetime(2026, 1, 1, tzinfo=zone)
end = min(instant(cutoff), dt.datetime(2027, 1, 1, tzinfo=zone))
schema_bytes = (home / "report-v1.schema.json").read_bytes()
require(hashlib.sha256(schema_bytes).hexdigest() == expected)
schema = parse(schema_bytes)
keys = list(schema["definitions"]["TokenMetrics"]["properties"])
models = schema["properties"]["models"]["items"]["properties"]["modelId"]["enum"]
payload = json.dumps(collect(), separators=(",", ":")).encode("utf-8")
require(len(payload) <= 110000)
validate(parse(payload))
sys.stdout.buffer.write(payload)
