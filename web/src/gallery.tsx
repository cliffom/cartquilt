import { CommandSearch } from "./workbench/ui/command-search.js";
import { searchRooms } from "./workbench/room-search.js";
import { Toolbar } from "./workbench/ui/toolbar.js";
import "./workbench/focus-input.js";
import "./workbench/workbench.css";
import "./workbench/world.css";
import "./gallery.css";
import { EyeOff, MoreHorizontal, Trash2 } from "lucide-react";
import { useState } from "react";
import { createRoot } from "react-dom/client";
import { TooltipButton } from "./workbench/tooltip-button.js";
import {
  ActionButton,
  AddActionButton,
  CommandPopover,
  Disclosure,
  InspectorHeading,
  SegmentedChoice,
} from "./workbench/ui/controls.js";
import { CheckField, Choice, NumberField } from "./workbench/ui/fields.js";

function SearchExample() {
  const [current, choose] = useState("east");
  return (
    <CommandSearch
      label="Scenes"
      searchable
      current={current}
      open={choose}
      matches={(query) =>
        searchRooms(
          [
            { id: "east", name: "Pump House 2" },
            { id: "west", name: "Pump House 32" },
            { id: "south", name: "Reservoir" },
            { id: "north", name: "Reservoir" },
          ],
          query,
        )
      }
    />
  );
}

function Gallery() {
  const [layers, setLayers] = useState(2);
  const [saved, setSaved] = useState(2);
  const [view, setView] = useState("editing");
  const [offset, setOffset] = useState(8);
  const [collision, setCollision] = useState(true);
  const [grid, setGrid] = useState(false);
  const [pack, setPack] = useState("river");
  const lastLayer = layers === 1;
  const invalid = !Number.isInteger(offset) || offset < 0 || offset > 159;
  return (
    <main className="control-gallery">
      <header>
        <h1>Workbench controls</h1>
        <p>Cartquilt · Development</p>
      </header>
      <p>Use Tab to inspect focus and arrow keys to change choices. Changes stay on this page.</p>

      <section>
        <div>
          <h2>Layer actions</h2>
          <code>ActionButton · AddActionButton</code>
        </div>
        <div>
          <div className="gallery-row">
            <AddActionButton onClick={() => setLayers(layers + 1)}>Add layer</AddActionButton>
            <ActionButton variant="primary" onClick={() => setSaved(layers)}>
              Save layers
            </ActionButton>
            <ActionButton
              variant="danger"
              icon={<Trash2 size={14} aria-hidden="true" />}
              disabled={lastLayer}
              onClick={() => setLayers(layers - 1)}
            >
              Remove layer
            </ActionButton>
            <ActionButton disabled={layers === saved} onClick={() => setLayers(saved)}>
              Revert
            </ActionButton>
          </div>
          <output>
            {layers} {layers === 1 ? "layer" : "layers"} ·{" "}
            {layers === saved ? "Saved" : "Unsaved changes"}
          </output>
        </div>
      </section>
      <section>
        <div>
          <h2>Inspector</h2>
          <code>SegmentedChoice · Disclosure</code>
        </div>
        <div className="gallery-inspector">
          <SegmentedChoice
            label="Inspector view"
            value={view}
            onChange={setView}
            options={[
              { label: "Editing", value: "editing" },
              { label: "Details", value: "details" },
            ]}
          />
          {view === "editing" ? (
            <Disclosure label="References" open>
              <CheckField
                label="All references"
                checked={collision && grid}
                indeterminate={collision !== grid}
                onChange={({ target }) => {
                  setCollision(target.checked);
                  setGrid(target.checked);
                }}
              />
              <CheckField
                label="Show collision"
                checked={collision}
                onChange={({ target }) => setCollision(target.checked)}
              />
              <CheckField
                label="Show grid"
                checked={grid}
                onChange={({ target }) => setGrid(target.checked)}
              />
            </Disclosure>
          ) : (
            <div>
              <InspectorHeading label="Scene details" />
              <Disclosure label="Movement and camera settings for this scene">
                <CheckField label="Use project settings" defaultChecked />
                <CheckField label="Override camera" disabled />
              </Disclosure>
              <Disclosure label="Dimensions">
                <p>20 × 18 tiles · Top-down</p>
              </Disclosure>
            </div>
          )}
        </div>
      </section>
      <section>
        <div>
          <h2>Placement</h2>
          <code>Choice · NumberField</code>
        </div>
        <div>
          <div className="gallery-row">
            <Choice
              label="Tile pack"
              items={[
                { id: "river", name: "River" },
                { id: "forest", name: "Forest" },
              ]}
              value={pack}
              change={setPack}
              empty="Choose pack"
            />
            <NumberField
              label="X position (px)"
              value={offset}
              change={setOffset}
              min={0}
              max={159}
              aria-invalid={invalid}
              aria-describedby="offset-help"
            />
          </div>
          <p id="offset-help" aria-live="polite">
            {invalid ? "Enter a whole pixel from 0 to 159." : "Range 0–159 px"}
          </p>
        </div>
      </section>
      <section>
        <div>
          <h2>Unavailable tool</h2>
          <code>TooltipButton</code>
        </div>
        <div className="gallery-row">
          <TooltipButton label="Hide layer" disabledReason="Select a layer first">
            <EyeOff size={16} aria-hidden="true" />
          </TooltipButton>
          <p>Hover or focus the icon to see the prerequisite.</p>
        </div>
      </section>
      <section>
        <div>
          <h2>Layer menu</h2>
          <code>CommandPopover</code>
        </div>
        <div className="gallery-row">
          <TooltipButton label="Layer actions" popoverTarget="layer-actions">
            <MoreHorizontal size={16} aria-hidden="true" />
          </TooltipButton>
          <CommandPopover
            id="layer-actions"
            aria-label="Layer actions"
            className="world-title-menu-items"
          >
            <ActionButton
              variant="plain"
              popoverTarget="layer-actions"
              popoverTargetAction="hide"
              onClick={() => setLayers(layers + 1)}
            >
              Duplicate layer
            </ActionButton>
          </CommandPopover>
          <p>Duplicate a layer or press Escape to return to the launcher.</p>
        </div>
      </section>
      <section>
        <div>
          <h2>Command navigation</h2>
          <code>Toolbar</code>
        </div>
        <Toolbar className="gallery-row" label="Layer history">
          <ActionButton onClick={() => setLayers(layers + 1)}>Add</ActionButton>
          <TooltipButton label="Move down" disabledReason="Already the last layer.">
            ↓
          </TooltipButton>
          <ActionButton disabled={lastLayer} onClick={() => setLayers(layers - 1)}>
            Remove last
          </ActionButton>
        </Toolbar>
      </section>
      <section>
        <div>
          <h2>Find a command</h2>
          <code>CommandSearch</code>
        </div>
        <SearchExample />
      </section>
    </main>
  );
}
const root = document.getElementById("gallery");
if (root) createRoot(root).render(<Gallery />);
