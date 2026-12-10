# Run after editing openapi.yaml:  python3 build-spec.py   (needs: pip install pyyaml)
import json, yaml
spec = yaml.safe_load(open("openapi.yaml", encoding="utf-8"))
open("openapi.js", "w", encoding="utf-8").write(
    "/* Same content as openapi.yaml, as a script so the page also works when opened from a folder. Regenerate it with build-spec.py after editing openapi.yaml. */\n"
    "window.AD_SPEC = " + json.dumps(spec, separators=(",", ":")) + ";\n")
print("openapi.js updated")
