async function observe(command) {
  const buttons = [...document.querySelectorAll("button")];
  const named = name => buttons.find(b => b.textContent.trim() === name || b.getAttribute("aria-label") === name);
  const pane = document.querySelector(".live-proposal");
  if(command==="select") document.querySelector(".world-list-item")?.click();
  if (command === "open") named("Open scene")?.click();
  if (command === "paint") {
    const grid = document.querySelector(".blockout-plane canvas");
    grid?.focus();
    grid?.dispatchEvent(new KeyboardEvent("keydown",{key:"ArrowRight",bubbles:true}));
    await new Promise(resolve=>setTimeout(resolve,50));
    grid?.dispatchEvent(new KeyboardEvent("keydown",{key:"Enter",bubbles:true}));
  }
  if (command === "save") named("Save blockout")?.click();
  if (command === "undo") named("Undo")?.click();
  if (command === "accept") named("Accept proposal")?.click();
  if (command === "dismiss") named("Dismiss")?.click();
  if (command === "reload") {location.reload();return;}
  const status = {
    selected: !!named("Open scene"),
    canvas: !!document.querySelector(".blockout-plane canvas"),
    project: document.querySelector(".project-name")?.textContent,
    scenes: [...document.querySelectorAll(".world-list-item")].map(e=>e.textContent),
    proposal: pane?.textContent,
    terrain: pane?.querySelector("rect")?.getAttribute("fill"),
    draft: document.querySelector(".scene-save-state")?.getAttribute("data-draft"),
    undo: named("Undo")?.disabled === false,
    stale: named("Accept proposal")?.disabled,
    path: location.pathname, width:innerWidth, overflow: document.documentElement.scrollWidth>innerWidth,focused:document.activeElement?.className,loaded:performance.timeOrigin,
  };
  await fetch("/desktop/test-observation",{method:"POST",headers:{"X-Cartquilt-Desktop":"1"},body:JSON.stringify(status)});
}
