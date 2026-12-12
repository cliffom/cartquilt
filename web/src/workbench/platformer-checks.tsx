import { useState } from "react";
import type { Scene } from "../model.js";
import type { WorldSettings } from "../world-settings.js";
import { platformerReachability } from "../platformer-reachability.js";
import { ActionButton, Disclosure } from "./ui/controls.js";
import { PopoverChoice } from "./ui/popover-choice.js";

export function PlatformerChecks({ scene, settings }: { scene: Scene; settings?: WorldSettings }) {
  const [entrance, setEntrance] = useState("");
  const [checked, setChecked] = useState<{
    scene: Scene;
    settings?: WorldSettings;
    result: ReturnType<typeof platformerReachability>;
  }>();
  const result =
    checked?.scene === scene && checked.settings === settings ? checked.result : undefined;
  return (
    <Disclosure
      label="Platformer reachability"
      className="scene-inspector-section scene-reachability"
    >
      {scene.entrances.length > 0 && (
        <PopoverChoice
          label="Start at"
          menuLabel="Reachability starting points"
          items={[{ id: "", name: "Player spawn" }, ...scene.entrances]}
          value={scene.entrances.some(({ id }) => id === entrance) ? entrance : ""}
          disabled={false}
          change={(id) => {
            setEntrance(id);
            setChecked(undefined);
          }}
        />
      )}
      <ActionButton
        type="button"
        onClick={() =>
          setChecked({
            scene,
            settings,
            result: platformerReachability(
              scene,
              settings,
              scene.entrances.some(({ id }) => id === entrance) ? entrance : undefined,
            ),
          })
        }
      >
        Check reachability
      </ActionButton>
      {result && (
        <div aria-live="polite">
          {result.startError ? (
            <p role="alert">{result.startError}</p>
          ) : (
            <p>
              {result.reachedPlatforms} landing surfaces and {result.reachedTargets.length} targets
              reached in sampled play.
            </p>
          )}
          {result.findings.length > 0 && (
            <ul>
              {result.findings.map((finding) => (
                <li key={`${finding.kind}/${finding.id}`}>
                  {finding.name} ({finding.x}, {finding.y}) · {finding.certainty}. {finding.message}
                </li>
              ))}
            </ul>
          )}
          {result.transfers.length > 0 && (
            <ul>
              {result.transfers.map(({ from, to, tiles, kind }) => (
                <li key={`${kind}/${from.x},${from.y}/${to.x},${to.y}`}>
                  {kind === "gap" ? "Wide gap" : "Steep rise"} · {tiles} tiles from ({from.x},{" "}
                  {from.y}) to ({to.x}, {to.y}).
                </li>
              ))}
            </ul>
          )}
          <p>{result.assumptions.method}</p>
        </div>
      )}
    </Disclosure>
  );
}
