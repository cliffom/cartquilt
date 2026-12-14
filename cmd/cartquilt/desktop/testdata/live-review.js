async function observe(command) {
  const buttons = [...document.querySelectorAll("button")];
  const named = name => buttons.find(b => b.textContent.trim() === name || b.getAttribute("aria-label") === name);
  const historyAction = direction => document.querySelector(
    `button[data-history="${direction}"]:enabled:not([aria-disabled="true"])`,
  );
  const modeTabs = () => [...document.querySelectorAll('.scene-mode-tabs [role="tab"]')];
  const hasSceneDraft = () => modeTabs().some(tab => tab.dataset.dirty === "true");
  const links = [...document.querySelectorAll(".real-world-map [data-live-route]")].filter(el => el.getClientRects().length);
  if (!window.trackingReview) {
    window.trackingReview = true;
    const fetch = window.fetch;
    window.fetch = async function(url,...args) {
      const response = await fetch.call(window,url,...args);
      if (response.ok && String(url).endsWith("/seen")) window.lastSeen = String(url);
      if (response.ok && window.dropAcceptance && String(url).endsWith("/accept")) {
        window.dropAcceptance = false;
        window.lostAcceptance = true;
        throw new TypeError("Lost acceptance reply");
      }
      return response;
    };
  }
  if(command==="select") document.querySelector(".world-list-item")?.click();
  if (command === "check-native-scene-menu") {
    const row = document.querySelector(".world-list-item");
    // A synthetic event exercises the adapter without opening the OS menu.
    row?.dispatchEvent(new MouseEvent("contextmenu", { bubbles: true, cancelable: true }));
    window.nativeSceneMenuReady = row?.style.getPropertyValue("--custom-contextmenu") === "scene-list";
  }
  if (command === "select-east") named("East")?.click();
  if (command === "open") named("Open scene")?.click();
  if (command === "paint" || command === "paint-water") {
    if (command === "paint-water") named("Water")?.click();
    const grid = document.querySelector(".blockout-plane canvas");
    grid?.focus();
    grid?.dispatchEvent(new KeyboardEvent("keydown",{key:"ArrowRight",bubbles:true}));
    await new Promise(resolve=>setTimeout(resolve,50));
    grid?.dispatchEvent(new KeyboardEvent("keydown",{key:"Enter",bubbles:true}));
  }
  if (command === "edit-marker") document.querySelector(".scene-elements li button")?.click();
  if (command === "move-marker") {
    const input = document.querySelector('input[name="label"]');
    Object.getOwnPropertyDescriptor(HTMLInputElement.prototype,"value").set.call(input,"Human label");
    input.dispatchEvent(new Event("input",{bubbles:true}));
    named("Move marker on grid")?.click();
  }
  if (command === "finish-marker-pick") document.querySelector(".marker-placement-grid")?.dispatchEvent(new KeyboardEvent("keydown",{key:"Enter",bubbles:true}));
  if (command === "save-shortcut") document.querySelector(".blockout-plane canvas")?.dispatchEvent(new KeyboardEvent("keydown",{key:"s",ctrlKey:true,bubbles:true}));
  if (command === "inspect-next") buttons.find(b => b.textContent.startsWith("Inspect ("))?.click();
  if (command === "lose-acceptance") window.dropAcceptance = true;
  if (command === "accept-review") named("Accept proposal")?.click();
  if (command === "dismiss-review") named("Dismiss")?.click();
  if (command === "compare-review") named("Compare")?.click();
  if (command === "save") named("Save blockout")?.click();
  if (command === "undo") historyAction("undo")?.click();
  if (command === "world") named("World map")?.click();
  if (command === "play-scene") named("Play scene")?.click();
  if (command === "playtest-artwork") {
    const menu = document.querySelector(".scene-playtest-view-menu");
    if (menu && !menu.matches(":popover-open")) menu.showPopover();
    menu?.querySelector("button")?.click();
  }
  if (command === "close-playtest") named("Close playtest")?.click();

  if (command === "reload") {location.reload();return;}
  if(command==="settings") named("World settings")?.click();
  if(command==="cancel") named("Cancel")?.click();
  if(command==="artwork" || command==="blockout") {
    const mode = command === "artwork" ? "Artwork" : "Blockout";
    modeTabs().find(tab => tab.textContent.trim() === mode)?.click();
  }
  if (command.startsWith("benchmark-recent ")) {
    window.dispatchEvent(new CustomEvent("cartquilt:file-project", {
      detail: { action: "recent", path: command.slice("benchmark-recent ".length) },
    }));
  }
  if (command.startsWith("benchmark-room ")) named(command.slice("benchmark-room ".length))?.click();
  if (command === "benchmark-zoom-in") document.querySelector('.scene-viewbar [aria-label="Zoom in"]')?.click();
  if (command === "benchmark-zoom-out") document.querySelector('.scene-viewbar [aria-label="Zoom out"]')?.click();
  if (/^dense-paint-(floor|rug|wall|tile:asset-[a-z0-9-]+)$/.test(command)) {
    document.querySelector('[data-layer-id="ground"] .artwork-layer-select, [data-layer-id="layer-1"] .artwork-layer-select')?.click();
    document.querySelector(`.artwork-tiles [data-tile-id="${command.slice(12)}"]`)?.click();
    await new Promise(resolve=>setTimeout(resolve,50));
    const grid = document.querySelector(".blockout-plane canvas");
    grid?.focus();
    for (const key of ["ArrowRight", "ArrowLeft", "Enter"]) {
      grid?.dispatchEvent(new KeyboardEvent("keydown", { key, bubbles: true }));
      await new Promise(resolve=>setTimeout(resolve,30));
    }
  }
  if (command === "dense-redo") historyAction("redo")?.click();
  if (command === "dense-save") named("Save artwork")?.click();
  const tilePack = document.querySelector(
    ".artwork-tiles .artwork-pack-field :is(button[aria-haspopup=menu], select)",
  );
  if (command === "filter-import-pack") {
    if (tilePack instanceof HTMLSelectElement && tilePack.options.length > 1) {
      tilePack.selectedIndex = 1;
      tilePack.dispatchEvent(new Event("change", { bubbles: true }));
    } else if (tilePack instanceof HTMLButtonElement) {
      tilePack.click();
      tilePack.parentElement
        .querySelector('[role=menuitemradio][data-choice-value]:not([data-choice-value=""])')
        ?.click();
    }
  }
  const actorX = document.querySelector(".scene-actor-coordinates input");
  if (command === "stop-sharing") named("Stop sharing")?.click();
  if (command === "add-layer") named("Add artwork layer")?.click();
  if (command === "resolve") named("Review blockout conflict")?.click();
  if (command === "save-resolution") named("Save resolution")?.click();
  if (command === "choose-draft") {
    for (const row of document.querySelectorAll(".scene-disputed-cells li")) {
      row.querySelector("input[value=draft]")?.click();
      await new Promise(resolve => setTimeout(resolve, 30));
    }
  }
  if (command === "drop-reversal-reply") {
    window.reversalRequests = [];
    const original = window.fetch;
    window.fetch = async function(url, ...args) {
      if (!String(url).endsWith("/revert-actor-change")) return original.call(window, url, ...args);
      window.reversalRequests.push(JSON.parse(args[0].body));
      const response = await original.call(window, url, ...args);
      if (response.ok && window.reversalRequests.length === 1) throw new TypeError("Lost reversal reply");
      window.fetch = original;
      return response;
    };
  }
  if (command === "share-actors") named("Share selection")?.click();
  if (command === "select-courier") document.querySelector('.scene-actor[data-actor-id="courier"]')?.click();
  if (command === "move-courier-pixel" || command === "reverse-step") {
    actorX.focus();
    if (command === "reverse-step") actorX.stepDown();
    else actorX.stepUp();
    actorX.dispatchEvent(new Event("input", { bubbles: true }));
  }
  if (command === "apply-courier-pixel" || command === "cancel-courier-pixel") {
    const key = command === "apply-courier-pixel" ? "Enter" : "Escape";
    actorX.dispatchEvent(new KeyboardEvent("keydown", { key, bubbles: true }));
  }
  if (command === "check-actor-close") {
    window.actorCloseGuarded = !window.dispatchEvent(new Event("beforeunload", {cancelable:true}));
  }
  if (command === "inspect-actor-receipt") named("Agent change")?.click();
  if (command === "revert-actor-change") named("Revert this change")?.click();
  if (command === "save-sprites") named("Save sprites")?.click();
  if (command === "imported-tile-draft") {
    const tile = document.querySelector('[data-tile-id^="tile:asset-"]');
    if (!tile) throw Error("Expected an imported tile in the picker");
    window.addedDraftLayer = !document.querySelector(".artwork-layer-select[aria-pressed=true]");
    if (window.addedDraftLayer) named("Add artwork layer")?.click();
    await new Promise(resolve=>setTimeout(resolve,50));
    tile.click();
    const grid = document.querySelector(".blockout-plane canvas");
    grid?.focus();
    grid?.dispatchEvent(new KeyboardEvent("keydown", {key:"Enter", bubbles:true}));
  }
  if (command === "undo-import-draft") {
    historyAction("undo")?.click();
    if (window.addedDraftLayer) {
      await new Promise(resolve=>setTimeout(resolve,50));
      if (hasSceneDraft()) historyAction("undo")?.click();
    }
  }
  if(command==="count-assets" && window.assetRequests === undefined) {
    window.assetRequests = 0;
    const fetch = window.fetch;
    window.fetch = function(url,...args) {
      if(String(url).endsWith("/api/artwork-assets")) window.assetRequests++;
      return fetch.call(window,url,...args);
    };
  }
  if (command === "interrupt-acknowledgement") {
    window.resumeAcknowledgement = false;
    const originalFetch = window.fetch;
    window.fetch = async function(url, ...args) {
      if (!String(url).endsWith("/seen")) return originalFetch.call(window, url, ...args);
      if (!window.resumeAcknowledgement) throw new TypeError("Acknowledgement connection interrupted");
      const response = await originalFetch.call(window, url, ...args);
      window.acknowledgedURL = response.ok ? String(url) : undefined;
      if (response.ok) window.fetch = originalFetch;
      return response;
    };
  }
  if (command === "resume-acknowledgement") window.resumeAcknowledgement = true;
  if (command === "drop-command-reply") {
    window.commandReplies = [];
    const originalFetch = window.fetch;
    window.fetch = async function(url, ...args) {
      if (!String(url).startsWith("/desktop/live/command/")) return originalFetch.call(window, url, ...args);
      window.commandReplies.push(args[0].body);
      if (window.commandReplies.length === 1) throw new TypeError("Lost desktop command reply");
      const response = await originalFetch.call(window, url, ...args);
      if (response.ok) window.fetch = originalFetch;
      return response;
    };
  }
  if (command === "switch-during-capture") {
    window.switchDuringCapture = true;
    const originalFetch = window.fetch;
    window.fetch = async function(url, ...args) {
      const response = await originalFetch.call(window, url, ...args);
      if (String(url).startsWith("/desktop/live/command/") && response.ok && JSON.parse(args[0].body).bounds) {
        window.fetch = originalFetch;
        named("World map")?.click();
      }
      return response;
    };
  }
  if (command === "interrupt-poll") {
    const originalFetch = window.fetch;
    window.fetch = async function(url,...args) {
      if (String(url).startsWith("/desktop/live?")) {
        if (!window.resumeLivePoll) return new Response(null,{status:503});
        const response = await originalFetch.call(window,url,...args);
        window.recoveredPollStatus = response.status;
        if (response.status === 204) window.fetch = originalFetch;
        return response;
      }
      return originalFetch.call(window,url,...args);
    };
  }
  if (command === "resume-poll") window.resumeLivePoll = true;
  const canvas = document.querySelector(".blockout-plane > canvas");
  if (command === "contest" || command === "select-pair" || command === "resume-edit") {
    // Paint four cells from (4,1), enclose both actors with a keyboard
    // marquee, or move down from the restored (7,1) without refocusing.
    const keys = {
      "contest": "D" + "R".repeat(4) + "E" + "RE".repeat(3),
      "select-pair": "m" + "L".repeat(12) + "U".repeat(10) + "E" + "R".repeat(10) + "DDDDE",
      "resume-edit": "DE",
    }[command];
    const names = { L:"ArrowLeft", R:"ArrowRight", U:"ArrowUp", D:"ArrowDown", E:"Enter" };
    if (command !== "resume-edit") canvas.focus();
    for (const key of keys) {
      document.activeElement.dispatchEvent(new KeyboardEvent("keydown", {key: names[key] ?? key, bubbles:true}));
      await new Promise(resolve => setTimeout(resolve, 30));
    }
    window.lastKeys = command;
  }
  if (command === "focus-canvas") canvas?.focus();
  if (command === "zoom-scene") named("Zoom in")?.click();
  if (command === "move-map-preview") {
    const actions = document.querySelector(".world-title-menu");
    if (actions) actions.open = true;
    named("Move on map")?.click();
    await new Promise(resolve=>setTimeout(resolve,100));
    document.querySelector('.map-card[aria-pressed="true"]')?.dispatchEvent(
      new KeyboardEvent("keydown", {key:"ArrowRight",bubbles:true}),
    );
  }
  if (command === "hold-terrain-images") {
    const prototype = HTMLImageElement.prototype;
    const source = Object.getOwnPropertyDescriptor(prototype, "src");
    const pending = [];
    window.pendingTerrainImages = pending;
    Object.defineProperty(prototype, "src", { ...source, set(value) {
      if (value.includes("/tile/asset-")) pending.push(() => source.set.call(this, value));
      else source.set.call(this, value);
    } });
    window.releaseTerrainImages = () => {
      Object.defineProperty(prototype, "src", source);
      for (const load of pending) load();
      delete window.pendingTerrainImages;
      delete window.releaseTerrainImages;
    };
  }
  if (command === "release-terrain-images") window.releaseTerrainImages?.();
  if (command === "terrain-context") named("Show artwork layers above")?.click();
  if (command === "compare-terrain") named("Compare")?.click();
  let roadPixels;
  if (canvas && canvas.getClientRects().length && location.pathname.includes("lower")) {
    const plane = canvas.parentElement.getBoundingClientRect();
    const bounds = canvas.getBoundingClientRect();
    const tile = plane.width / 20;
    roadPixels = [4, 6].map((column) => {
      const x = Math.floor(plane.left + (column + 0.5) * tile - bounds.left);
      const y = Math.floor(plane.top + 4.5 * tile - bounds.top);
      return [...canvas.getContext("2d").getImageData(x,y,1,1).data].slice(0,3).join();
    });
  }
  let terrain, waterSample;
  if (canvas && canvas.getClientRects().length) {
    const plane = canvas.parentElement.getBoundingClientRect();
    const bounds = canvas.getBoundingClientRect();
    // Sample the center of tile (2,2) in the 20-column fixture, including viewport scrolling.
    const tile = plane.width / 20;
    const x = Math.floor(plane.left + 2.5 * tile - bounds.left);
    const y = Math.floor(plane.top + 2.5 * tile - bounds.top);
    const pixel = canvas.getContext("2d").getImageData(x,y,1,1).data;
    terrain = [...pixel].slice(0,3);
    const waterX = Math.floor(plane.left + 8.5 * tile - bounds.left);
    const waterY = Math.floor(plane.top + 1.5 * tile - bounds.top);
    waterSample = [...canvas.getContext("2d").getImageData(waterX,waterY,1,1).data].slice(0,3);
  }
  const viewport = canvas?.closest(".blockout-viewport");
  let ladderDestination;
  if (canvas && viewport && canvas.getClientRects().length) {
    const plane = canvas.parentElement.getBoundingClientRect();
    const bounds = canvas.getBoundingClientRect();
    const tile = plane.width / 20;
    const x = Math.floor(plane.left + 3.5 * tile - bounds.left);
    const y = Math.floor(plane.top + 2.5 * tile - bounds.top);
    ladderDestination = [...canvas.getContext("2d").getImageData(x,y,1,1).data].slice(0,3);
  }
  const playtest = document.querySelector(".scene-playtest[open]");
  const sceneStatus = document.querySelector('[role="status"][aria-label="Scene save state"]');
  const sceneType = document.querySelector(
    ".scene-type-setting :is(button[data-choice-value], select)",
  );
  const profile = sceneType instanceof HTMLSelectElement
    ? sceneType.selectedOptions[0]?.textContent
    : sceneType?.textContent;
  const status = {
    ...(["Brook recovery", "Private paint"].includes(document.querySelector(".project-name")?.textContent) && {
      lostAcceptance: window.lostAcceptance,
      lastKeys: window.lastKeys,
      webview: navigator.userAgent,
      height: innerHeight,
      scale: devicePixelRatio,
      webFocus: document.hasFocus(),
      reviewText: document.querySelector("[data-review]")?.textContent,
      reviewed: canvas?.dataset.blockoutPainted,
      resolve: !!named("Review blockout conflict"),
      disputed: document.querySelectorAll(".scene-disputed-cells li").length,
      resolutionReady: !!named("Save resolution")?.matches(":enabled"),
      selectedActors: [...document.querySelectorAll('.scene-actor[aria-pressed="true"]')].map(el=>el.dataset.actorId),
      actorRows: [...document.querySelectorAll('.scene-actor[data-actor-id]')].map(el=>el.textContent),
      undoTarget: historyAction("undo")?.getAttribute("aria-label"),
      reversalRequests: window.reversalRequests,
      artworkDraft: modeTabs().some(tab=>tab.textContent.includes("Artwork") && tab.dataset.dirty === "true"),
      activeMode: modeTabs().find(tab=>tab.getAttribute("aria-selected") === "true")?.textContent,
    }),
    benchmarkLauncher: !!document.querySelector(".launcher-actions"),
    benchmarkZoom: document.querySelector(".scene-viewbar .zoom-level")?.textContent,
    canvasFocused: !!canvas && document.activeElement === canvas,
    canvasTop: (canvas ?? document.querySelector(".real-world-map"))?.getBoundingClientRect().top,
    toastAlert: !!document.querySelector(".toast-region [role=alert]"),
    picking: !!document.querySelector(".marker-placement-grid"),
    marker: document.querySelector(".scene-elements li button")?.textContent,
    markerLabel: document.querySelector('input[name="label"]')?.value,
    profile,
    visible: !document.hidden,
    canvasSize: canvas && [canvas.width,canvas.height],
    previewId: canvas?.dataset.liveProposal,
    saveState: sceneStatus?.querySelector(".project-save-value")?.dataset.state,
    toolbarVisible: modeTabs().some(tab => tab.getAttribute("aria-selected") === "true" && tab.getClientRects().length > 0),
    chatInstructions: document.body.innerText.includes("dismiss in chat"),
    canSaveBlockout: !!named("Save blockout") && !named("Save blockout").matches(':disabled, [aria-disabled="true"]') && !named("Save blockout").closest("[inert]"),
    decisionButtons: !!named("Accept proposal") && !!named("Dismiss") && !!named("Compare"),
    reviewId: document.querySelector("[data-review]")?.dataset.review,
    reviewAlert: document.querySelector("[data-review] [role=alert]")?.textContent,
    lastSeen: window.lastSeen,
    separatePane: !!document.querySelector(".live-proposal"),
    proposalAlert: [...document.querySelectorAll('[role="alert"]')].find(el=>el.textContent.includes("acknowledge"))?.textContent,
    acknowledgedURL: window.acknowledgedURL,
    pollAlert: [...document.querySelectorAll('[role="alert"]')].some(el => el.textContent.includes("Could not read the live session.")),
    commandReplies: window.commandReplies,
    switchDuringCapture: window.switchDuringCapture,
    recoveredPollStatus: window.recoveredPollStatus,
    title: document.body.textContent.includes("West Market") ? "West Market" : "",
    assetRequests: window.assetRequests,
    modal: !!document.querySelector("dialog[open]"),
    playtestBackdrop: playtest && getComputedStyle(playtest,"::backdrop").backgroundColor,
    playtestBlockoutOnly: playtest?.querySelector(".scene-playtest-view-trigger")?.hasAttribute("data-blockout-only"),
    playtestIssue: playtest?.querySelector("[role=alert]")?.textContent,
    playtestViewFocused: !!playtest && document.activeElement === playtest.querySelector(".scene-playtest-viewport"),
    playSceneFocused: document.activeElement === named("Play scene"),
    playWorldFocused: document.activeElement === named("Play World"),
    routeCount: links.length,
    mapConnections: [...document.querySelectorAll(".map-line")].map(line => line.title),
    mapPositions: Object.fromEntries([...document.querySelectorAll(".map-card[data-scene]")].map(
      card => [card.dataset.scene, [parseFloat(card.style.left), parseFloat(card.style.top)]],
    )),
    mapMarkers: document.querySelectorAll(".map-card .scene-marker-exit, .map-card .scene-marker-entrance").length,
    dirtyCards: [...document.querySelectorAll(".map-card[data-scene]")].filter(
      card => card.getClientRects().length && card.querySelector('.map-status-dot[data-status="unsaved"]'),
    ).map(card => card.dataset.scene),
    recent: JSON.parse(localStorage.getItem("cartquilt.recentProjects") ?? "[]")[0],
    selected: !!named("Open scene"),
    nativeSceneMenuReady: window.nativeSceneMenuReady,
    selectedCard: document.querySelector('.map-card[aria-pressed="true"]')?.dataset.scene,
    canvas: !!document.querySelector(".blockout-plane canvas"),
    project: document.querySelector(".project-name")?.textContent,
    scenes: [...document.querySelectorAll(".world-list-item")].map(e=>e.textContent),
    proposal: links.map(el=>el.innerText).join(" "),
    terrain, waterSample,
    roadPixels,
    blockoutPainted: canvas?.dataset.blockoutPainted,
    terrainPainted: canvas?.dataset.terrainPainted,
    pendingTerrainImages: window.pendingTerrainImages?.length,
    contextTerrain: named("Show artwork layers above")?.getAttribute("aria-pressed") === "true",
    compareTerrain: named("Compare")?.getAttribute("aria-pressed") === "true",
    ladderDestination,
    sceneCamera: viewport && [viewport.scrollLeft, viewport.scrollTop, canvas.parentElement.clientWidth],
    tilesetReview: document.querySelector("[data-live-tileset]")?.textContent,
    externalReview: !!named("Review external changes"),
    worldCamera: document.querySelector(".world-plane")?.getAttribute("style"),

    actorReceipt: document.querySelector(".actor-receipt[open]")?.textContent,
    hasReversal: !!named("Reverted change"),
    tilePack: tilePack?.dataset.choiceValue ?? tilePack?.value,
    tilePickerIDs: [...document.querySelectorAll(".artwork-tiles [data-tile-id]")].map(tile => tile.dataset.tileId),
    importedTile: !!document.querySelector('[data-tile-id^="tile:asset-"]'),
    courier: !!document.querySelector('.scene-actor[data-actor-id="courier"]'),
    actorX: actorX?.value,
    actorShared: !!named("Stop sharing"),
    actorReview: document.querySelector("[data-actor-review]")?.dataset.actorReview,
    actorCloseGuarded: window.actorCloseGuarded,
    pendingActorInput: actorX?.hasAttribute("data-actor-input-pending"),
    draft: sceneStatus ? hasSceneDraft() : undefined,
    undo: !!historyAction("undo"),
    stale: document.body.innerText.includes("Project changed."),
    path: location.pathname, width:innerWidth, overflow: document.documentElement.scrollWidth>innerWidth,focused:document.activeElement?.className,loaded:performance.timeOrigin,
  };
  await fetch("/desktop/test-observation",{method:"POST",headers:{"X-Cartquilt-Desktop":"1"},body:JSON.stringify(status)});
}
