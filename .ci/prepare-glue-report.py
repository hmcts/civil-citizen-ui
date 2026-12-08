import json
import sys
from pathlib import Path

source = Path(sys.argv[1])
destination = Path(sys.argv[2])

report = json.loads(source.read_text())

sites = report["site"]

if not isinstance(sites, list) or not sites:
    raise ValueError("Invalid ZAP report: no scanned sites")

informational = 0
actionable = 0

for site in sites:
    alerts = site["alerts"]

    if not isinstance(alerts, list):
        raise ValueError("Invalid ZAP alerts")

    retained = []

    for alert in alerts:
        risk = str(alert["riskcode"])

        if risk not in ("0", "1", "2", "3"):
            raise ValueError(f"Unknown ZAP risk code: {risk}")

        expected = {
            "0": "informational",
            "1": "low",
            "2": "medium",
            "3": "high",
        }[risk]

        if alert["riskdesc"].split()[0].lower() != expected:
            raise ValueError("Inconsistent ZAP risk classification")

        if risk == "0":
            informational += 1
        else:
            instances = alert.get("instances")

            if not isinstance(instances, list) or not instances:
                raise ValueError("Actionable ZAP alert has no instances")

            for instance in instances:
                if not isinstance(instance, dict) or not instance.get("uri") or not instance.get("method"):
                    raise ValueError("Invalid actionable ZAP alert instance")

            retained.append(alert)
            actionable += 1

    site["alerts"] = retained

destination.write_text(json.dumps(report, indent=2))

print(f"Informational alerts archived: {informational}")
print(f"Actionable alerts retained for Glue: {actionable}")
