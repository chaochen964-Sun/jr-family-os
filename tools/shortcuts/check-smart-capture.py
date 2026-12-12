"""Check the native wire contract implicated by the user's iOS screenshots.

Run after building the plist. This checks serialization, not iPhone execution.
Apple-built conditional sample mapping: https://github.com/viticci/shortcuts-playground-plugin/blob/main/codex/skills/shortcuts-playground/BEST_PRACTICES.md
"""
import json
import pathlib
import plistlib
import re
import urllib.parse

root = pathlib.Path(__file__).resolve().parents[2]
workflow = plistlib.loads((root / "tools/shortcuts/JR-Smart-Capture.plist").read_bytes())
actions = workflow["WFWorkflowActions"]
outputs, groups, conditions, keys, encoded = {}, [], [], [], []
spoken = "明天下午三点联系师傅 & 问价格 + 100% 📝"
model = json.dumps({"title": "联系师傅", "category": "房屋维护", "date": "2099-09-28", "time": "15:00"}, ensure_ascii=False)


def render(field):
    assert field["WFSerializationType"] == "WFTextTokenString", "Text slot must expose a connected native text variable"
    value = field["Value"]
    raw = value["string"].encode("utf-16-le")
    for key, ref in sorted(value["attachmentsByRange"].items(), key=lambda pair: int(re.findall(r"\d+", pair[0])[0]), reverse=True):
        index, size = map(int, re.findall(r"\d+", key))
        assert size == 1 and raw[index * 2:index * 2 + 2] == "\ufffc".encode("utf-16-le")
        assert ref["Type"] == "ActionOutput" and ref["OutputUUID"] in outputs
        raw = raw[:index * 2] + outputs[ref["OutputUUID"]].encode("utf-16-le") + raw[index * 2 + 2:]
    return raw.decode("utf-16-le")


for a in actions:
    name, p = a["WFWorkflowActionIdentifier"], a["WFWorkflowActionParameters"]
    if name.endswith(".conditional"):
        mode, group = p["WFControlFlowMode"], p["GroupingIdentifier"]
        if mode == 0:
            # 1001 is a date-range predicate ("is in the last"), not existence.
            assert p["WFCondition"] == 100, "iOS has-any-value condition must be 100, not date-range 1001"
            assert p["WFInput"]["Type"] == "Variable"
            groups.append(group); conditions.append(p)
        else:
            assert groups[-1] == group
            if mode == 2: groups.pop()
    if name.endswith(".getvalueforkey"):
        assert p["WFGetDictionaryValueType"] == "Value", "Read one key, not All Keys/All Values"
        keys.append(p["WFDictionaryKey"])
    result = ""
    if name.endswith(".dictatetext"): result = spoken
    elif name.endswith(".askllm"):
        assert p["WFGenerativeResultType"] == "Text", "Pass JSON text to JR without native Dictionary conversion"
        assert spoken in render(p["WFLLMPrompt"])
        result = model
    elif name.endswith(".gettext"): result = render(p["WFTextActionText"])
    elif name.endswith(".urlencode"):
        value = render(p["WFInput"])
        assert p["WFEncodeMode"] == "Encode"
        encoded.append(value); result = urllib.parse.quote(value, safe="")
    elif name.endswith(".openurl"):
        url = outputs[p["WFInput"]["Value"]["OutputUUID"]]
        parsed = urllib.parse.urlsplit(url)
        params = urllib.parse.parse_qs(parsed.fragment)
        assert parsed.path == "/capture/smart" and not parsed.query
        assert params["text"] == [spoken] and params["model"] == [model]
    outputs[p["UUID"]] = result

assert len(conditions) == 4 and not groups
assert keys == ["title", "due", "body"]
assert encoded == [model, spoken]
print("PASS: four native existence predicates; explicit dictionary reads; visible URL inputs; UTF-16 variable wiring; exact Chinese/model handoff. iPhone execution still requires device verification.")
