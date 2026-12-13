var CartquiltRuntime = (function(exports) {
	Object.defineProperty(exports, Symbol.toStringTag, { value: "Module" });
	// web/src/world-settings.ts
	var standardMovement = {
		id: "standard",
		name: "Standard",
		speed: 60,
		acceleration: 0,
		braking: 0,
		directions: 4,
		normalize: true,
		airControl: 1,
		gravity: 900,
		launchSpeed: 210,
		maxFallSpeed: 240
	};
	var standardCamera = {
		id: "follow",
		name: "Follow player",
		mode: "follow",
		deadX: 0,
		deadY: 0,
		clamp: true
	};
	var standardFootprint = {
		x: 0,
		y: 0,
		width: 8,
		height: 8
	};
	var facings = [
		"up",
		"down",
		"left",
		"right"
	];
	function resolveProfiles(w = {}, o = {}) {
		var _w$movements$find, _w$movements, _w$cameras$find, _w$cameras, _w$footprint;
		return {
			movement: (_w$movements$find = (_w$movements = w.movements) === null || _w$movements === void 0 ? void 0 : _w$movements.find((v) => v.id === (o.movement || w.movement))) !== null && _w$movements$find !== void 0 ? _w$movements$find : standardMovement,
			camera: (_w$cameras$find = (_w$cameras = w.cameras) === null || _w$cameras === void 0 ? void 0 : _w$cameras.find((v) => v.id === (o.camera || w.camera))) !== null && _w$cameras$find !== void 0 ? _w$cameras$find : standardCamera,
			movementSource: o.movement ? "Scene" : "World",
			cameraSource: o.camera ? "Scene" : "World",
			footprint: (_w$footprint = w.footprint) !== null && _w$footprint !== void 0 ? _w$footprint : standardFootprint
		};
	}
	function check(ok, label) {
		if (!ok) throw Error(`Invalid ${label}`);
	}
	function number(n, min, max, whole = false) {
		return typeof n === "number" && Number.isFinite(n) && n >= min && n <= max && (!whole || Number.isInteger(n));
	}
	function object(v) {
		return v !== null && typeof v === "object" && !Array.isArray(v);
	}
	function checkFacing(v) {
		check(v === void 0 || v === "" || facings.includes(v), "arrival facing");
	}
	function checkVelocity(v) {
		check(v === void 0 || v === "" || v === "carry" || v === "reset", "arrival velocity");
	}
	function validateWorld(w = {}, scenes) {
		var _w$movements2, _w$cameras2, _w$presets;
		check(object(w), "World settings");
		const catalogs = [
			w.movements,
			w.cameras,
			w.presets,
			w.regions,
			w.floors
		];
		for (const list of catalogs) {
			if (list === void 0) continue;
			check(Array.isArray(list), "World catalog");
			const ids = /* @__PURE__ */ new Set();
			for (const item of list) {
				check(object(item) && typeof item.id === "string" && /^[a-z][a-z0-9-]*$/.test(item.id) && typeof item.name === "string" && item.name.trim() && !ids.has(item.id), "profile, preset or group name and ID");
				ids.add(item.id);
			}
		}
		function ref(list, id, label) {
			check(id === void 0 || id === "" || (list === null || list === void 0 ? void 0 : list.some((p) => p.id === id)), label + " reference");
		}
		for (const m of (_w$movements2 = w.movements) !== null && _w$movements2 !== void 0 ? _w$movements2 : []) {
			check(number(m.speed, .001, 960) && number(m.acceleration, 0, 57600) && number(m.braking, 0, 57600) && (m.directions === 4 || m.directions === 8) && typeof m.normalize === "boolean" && number(m.airControl, 0, 1), "movement controls");
			check(number(m.gravity, .001, 57600) && number(m.launchSpeed, .001, 1920) && m.launchSpeed * 60 >= m.gravity && number(m.maxFallSpeed, .001, 1920), "jump trajectory (allow at least one tick to apex)");
		}
		for (const c of (_w$cameras2 = w.cameras) !== null && _w$cameras2 !== void 0 ? _w$cameras2 : []) check((c.mode === "follow" || c.mode === "fixed") && typeof c.clamp === "boolean" && number(c.deadX, 0, 160, true) && number(c.deadY, 0, 144, true), "gameplay camera");
		for (const p of (_w$presets = w.presets) !== null && _w$presets !== void 0 ? _w$presets : []) {
			check(number(p.width, 1, 1024, true) && number(p.height, 1, 1024, true) && (p.layers === void 0 || Array.isArray(p.layers) && p.layers.every((n) => typeof n === "string" && n.trim())), "preset dimensions or layers");
			ref(w.movements, p.movement, "preset movement");
		}
		ref(w.movements, w.movement, "World movement");
		ref(w.cameras, w.camera, "World camera");
		ref(w.presets, w.preset, "World preset");
		if (w.sceneSize !== void 0) check(object(w.sceneSize) && number(w.sceneSize.width, 1, 1024, true) && number(w.sceneSize.height, 1, 1024, true), "World scene dimensions");
		const f = w.footprint;
		if (f !== void 0) check(object(f) && number(f.width, 1, 8192, true) && number(f.height, 1, 8192, true) && number(f.x, -8192, 8192, true) && number(f.y, -8192, 8192, true), "player footprint");
		checkFacing(w.facing);
		checkVelocity(w.velocity);
		check(w.returnRoute === void 0 || typeof w.returnRoute === "boolean", "return route");
		if (w.start !== void 0) {
			check(object(w.start), "World start");
			const s = scenes.find((s) => {
				var _w$start;
				return s.id === ((_w$start = w.start) === null || _w$start === void 0 ? void 0 : _w$start.sceneId);
			});
			check(s && (w.start.entranceId === "" || s.entrances.some((e) => {
				var _w$start2;
				return e.id === ((_w$start2 = w.start) === null || _w$start2 === void 0 ? void 0 : _w$start2.entranceId);
			})), "World starting scene or entrance");
		}
		for (const s of scenes) {
			const o = s.options;
			if (o === void 0) continue;
			check(object(o), "scene options");
			ref(w.movements, o.movement, "scene movement");
			ref(w.cameras, o.camera, "scene camera");
			ref(w.regions, o.region, "scene region");
			ref(w.floors, o.floor, "scene floor");
			checkFacing(o.facing);
			check(o.isolated === void 0 || typeof o.isolated === "boolean", "scene isolation");
			const b = o.bounds;
			if (b !== void 0) check(object(b) && number(b.x, 0, s.width - 1, true) && number(b.y, 0, s.height - 1, true) && number(b.width, 1, s.width - b.x, true) && number(b.height, 1, s.height - b.y, true), "scene camera bounds");
		}
	}
	function startingScene(project) {
		var _project$settings;
		const id = (_project$settings = project.settings) === null || _project$settings === void 0 || (_project$settings = _project$settings.start) === null || _project$settings === void 0 ? void 0 : _project$settings.sceneId;
		return id ? project.scenes.find((s) => s.id === id) : project.scenes[0];
	}
	function supportsTraversal(scene) {
		return scene.blockout.profile === "top-down" || scene.blockout.profile === "platformer";
	}
	// web/src/grid-geometry.ts
	function containsTile(area, x, y) {
		return x >= area.x && x < area.x + area.width && y >= area.y && y < area.y + area.height;
	}
	// web/src/project-constants.ts
	var maxSceneTilesPerAxis = 1024;
	var gbcViewportTiles = {
		width: 20,
		height: 18
	};
	// web/src/sprite-editing.ts
	function sameFootprint(a, b) {
		return a === b || !!a && !!b && a.x === b.x && a.y === b.y && a.width === b.width && a.height === b.height;
	}
	function sameActor(a, b) {
		return a === b || !!a && !!b && a.id === b.id && a.name === b.name && a.sprite === b.sprite && a.x === b.x && a.y === b.y && a.width === b.width && a.height === b.height && sameFootprint(a.footprint, b.footprint);
	}
	// web/src/artwork-model.ts
	var roomTiles = {
		floor: "Floor",
		wall: "Wall",
		doorway: "Doorway",
		rug: "Rug"
	};
	var projectPNG = /^[a-zA-Z0-9_-]+\.png$/;
	var importedID = /^asset-[a-f0-9]{32}$/;
	function isArtworkReference(kind, value) {
		return typeof value === "string" && ((kind === "tile" ? Object.hasOwn(roomTiles, value) : value === "starter:courier") || value.startsWith(`${kind}:`) && (projectPNG.test(value.slice(kind.length + 1)) || importedID.test(value.slice(kind.length + 1))));
	}
	function validTiledProbability(value) {
		return value === void 0 || value === null || typeof value === "number" && Number.isFinite(value) && value >= 0;
	}
	var importID = /^[a-z][a-z0-9-]*$/;
	function isArtworkImportID(value) {
		return typeof value === "string" && importID.test(value);
	}
	function terrainPlacementArea(placement) {
		const size = placement.cells.length === 4 ? 2 : 1;
		return {
			x: placement.x,
			y: placement.y,
			width: size,
			height: size
		};
	}
	function matchingTerrainPlacements(layer, width, height) {
		var _layer$terrainPlaceme;
		if (!((_layer$terrainPlaceme = layer.terrainPlacements) === null || _layer$terrainPlaceme === void 0 ? void 0 : _layer$terrainPlaceme.length)) return [];
		const cells = new Array(width * height);
		for (const tile of layer.tiles) for (let y = tile.y; y < tile.y + tile.height; y++) {
			const start = y * width + tile.x;
			cells.fill(tile.tile, start, start + tile.width);
		}
		const occupied = /* @__PURE__ */ new Set();
		return layer.terrainPlacements.filter((placement) => {
			const size = terrainPlacementArea(placement).width;
			const indices = placement.cells.map((_, i) => (placement.y + Math.floor(i / size)) * width + placement.x + i % size);
			if (indices.some((index, i) => occupied.has(index) || cells[index] !== placement.cells[i])) return false;
			for (const index of indices) occupied.add(index);
			return true;
		});
	}
	// web/src/blockout-model.ts
	var terrainKinds = {
		walkable: "Walkable",
		blocked: "Solid ground",
		"one-way": "One-way platform",
		water: "Water",
		pit: "Pit",
		hazard: "Damaging terrain",
		climb: "Climb region"
	};
	var collisionOverrideKinds = {
		open: "Force open",
		blocked: "Force blocked"
	};
	var elementKinds = {
		"player-spawn": {
			label: "Player spawn",
			symbol: "S",
			point: true
		},
		checkpoint: {
			label: "Checkpoint",
			symbol: "C",
			point: true
		},
		"stage-exit": {
			label: "Stage exit",
			symbol: "X",
			point: true
		},
		enemy: {
			label: "Enemy",
			symbol: "E",
			point: true
		},
		patrol: {
			label: "Patrol range",
			symbol: "↔",
			point: false
		},
		"flying-approach": {
			label: "Flying approach",
			symbol: "↘",
			point: false
		},
		"boss-entrance": {
			label: "Boss entrance",
			symbol: "B",
			point: true
		},
		"boss-arena": {
			label: "Boss arena",
			symbol: "A",
			point: false
		},
		reward: {
			label: "Visible reward",
			symbol: "+",
			point: true
		},
		discoverable: {
			label: "Hidden discoverable",
			symbol: "?",
			point: true
		},
		detour: {
			label: "Optional detour",
			symbol: "D",
			point: false
		},
		section: {
			label: "Named section",
			symbol: "§",
			point: false
		},
		note: {
			label: "Design note",
			symbol: "N",
			point: true
		},
		camera: {
			label: "Camera frame",
			symbol: "CAM",
			point: false
		}
	};
	var sceneTypes = {
		logo: "Logo",
		platformer: "Platformer",
		"top-down": "Top Down 2D"
	};
	var defaultMovementProfile = "top-down";
	function isKeyOf(values, key) {
		return typeof key === "string" && Object.hasOwn(values, key);
	}
	// web/src/model.ts
	var maxFootprintPixels = maxSceneTilesPerAxis * 8;
	function record(value) {
		if (!value || typeof value !== "object" || Array.isArray(value)) throw Error("Expected an object");
		return value;
	}
	function str(value, pattern) {
		if (typeof value !== "string" || !value || pattern && !pattern.test(value)) throw Error("Invalid text field");
		return value;
	}
	function integer(value, min = Number.MIN_SAFE_INTEGER, max = Number.MAX_SAFE_INTEGER) {
		if (typeof value !== "number" || !Number.isSafeInteger(value) || value < min || value > max) throw Error("Invalid coordinate or dimension");
		return value;
	}
	function worldPosition(value, sceneID) {
		try {
			const point = record(value);
			return {
				x: integer(point.x),
				y: integer(point.y)
			};
		} catch (_unused) {
			throw Error(`Invalid World position for scene "${sceneID}"`);
		}
	}
	function items(value, decode) {
		if (!Array.isArray(value)) throw Error("Expected a list");
		const result = value.map((item) => decode(record(item)));
		if (new Set(result.map((item) => item.id)).size !== result.length) throw Error("Duplicate ID");
		return result;
	}
	var id = /^[a-z][a-z0-9-]*$/;
	var asset = /^[a-zA-Z0-9_-]+\.png$/;
	var sceneColor = /^#[0-9a-f]{6}$/i;
	function decodeTileLayers(value, width, height) {
		return items(value === void 0 ? [] : value, (layer) => {
			if (!Array.isArray(layer.tiles) || layer.locked !== void 0 && typeof layer.locked !== "boolean" || layer.hidden !== void 0 && typeof layer.hidden !== "boolean") throw Error("Invalid tile layer");
			const occupied = new Uint8Array(layer.tiles.length ? width * height : 0);
			const tiles = layer.tiles.map((value) => {
				const region = record(value);
				const tile = region.tile;
				if (!isArtworkReference("tile", tile)) throw Error("Invalid artwork tile");
				const x = integer(region.x, 0, width - 1);
				const y = integer(region.y, 0, height - 1);
				const w = integer(region.width, 1, width - x);
				const h = integer(region.height, 1, height - y);
				for (let row = y; row < y + h; row++) for (let column = x; column < x + w; column++) {
					const index = row * width + column;
					if (occupied[index]) throw Error("Overlapping tiles on one layer");
					occupied[index] = 1;
				}
				return {
					tile,
					x,
					y,
					width: w,
					height: h
				};
			});
			const placements = layer.terrainPlacements;
			if (placements !== void 0 && !Array.isArray(placements)) throw Error("Invalid terrain placements");
			const terrainPlacements = placements === null || placements === void 0 ? void 0 : placements.map((value) => {
				const placement = record(value);
				const { cells } = placement;
				if (!Array.isArray(cells) || cells.length !== 1 && cells.length !== 4 || !cells.every((tile) => typeof tile === "string" && /^tile:asset-[a-f0-9]{32}$/.test(tile))) throw Error("Invalid terrain placement cells");
				const size = cells.length === 4 ? 2 : 1;
				return {
					x: integer(placement.x, 0, width - size),
					y: integer(placement.y, 0, height - size),
					...placement.setId !== void 0 && { setId: str(placement.setId, id) },
					cells
				};
			});
			const decoded = {
				id: str(layer.id, id),
				name: str(layer.name),
				hidden: layer.hidden === true,
				tiles,
				...layer.locked ? { locked: true } : {},
				...(terrainPlacements === null || terrainPlacements === void 0 ? void 0 : terrainPlacements.length) && { terrainPlacements }
			};
			if ((terrainPlacements === null || terrainPlacements === void 0 ? void 0 : terrainPlacements.length) && matchingTerrainPlacements(decoded, width, height).length !== terrainPlacements.length) throw Error("Terrain placements must match the painted tiles.");
			return decoded;
		});
	}
	function decodeBlockout(value, width, height) {
		var _layer$terrain, _layer$collisionOverr, _layer$elements;
		if (value === void 0) return {
			profile: defaultMovementProfile,
			terrain: [],
			elements: []
		};
		const layer = record(value);
		const profile = layer.profile;
		if (!isKeyOf(sceneTypes, profile)) throw Error("Invalid scene type");
		const area = (entry) => {
			const x = integer(entry.x, 0, width - 1);
			const y = integer(entry.y, 0, height - 1);
			return {
				x,
				y,
				width: integer(entry.width, 1, width - x),
				height: integer(entry.height, 1, height - y)
			};
		};
		const decodeRegions = (regions, kinds, name) => {
			if (!Array.isArray(regions) || regions.length > 4096) throw Error(`Invalid blockout ${name} list`);
			const occupied = new Uint8Array(regions.length ? width * height : 0);
			return regions.map((value) => {
				const entry = record(value);
				const kind = entry.kind;
				if (!isKeyOf(kinds, kind)) throw Error(`Invalid blockout ${name} kind`);
				const bounds = area(entry);
				for (let y = bounds.y; y < bounds.y + bounds.height; y++) for (let x = bounds.x; x < bounds.x + bounds.width; x++) {
					const index = y * width + x;
					if (occupied[index]) throw Error(`Overlapping blockout ${name}`);
					occupied[index] = 1;
				}
				return {
					kind,
					...bounds
				};
			});
		};
		const terrain = decodeRegions((_layer$terrain = layer.terrain) !== null && _layer$terrain !== void 0 ? _layer$terrain : [], terrainKinds, "terrain");
		const collisionOverrides = decodeRegions((_layer$collisionOverr = layer.collisionOverrides) !== null && _layer$collisionOverr !== void 0 ? _layer$collisionOverr : [], collisionOverrideKinds, "collision override");
		let hasSpawn = false;
		const elements = items((_layer$elements = layer.elements) !== null && _layer$elements !== void 0 ? _layer$elements : [], (entry) => {
			const kind = entry.kind;
			if (!isKeyOf(elementKinds, kind)) throw Error("Invalid blockout element kind");
			const bounds = area(entry);
			if (elementKinds[kind].point && (bounds.width !== 1 || bounds.height !== 1)) throw Error("Blockout markers use one tile");
			if (kind === "player-spawn") {
				if (hasSpawn) throw Error("A scene can have one player spawn");
				hasSpawn = true;
			}
			return {
				id: str(entry.id, id),
				kind,
				...bounds,
				label: entry.label === void 0 ? void 0 : str(entry.label)
			};
		});
		if (elements.length > 4096) throw Error("Too many blockout elements");
		return {
			profile,
			terrain,
			elements,
			...collisionOverrides.length && { collisionOverrides }
		};
	}
	function decodePlaytestRoutes(value) {
		if (value === void 0) return;
		return items(value, (route) => {
			var _expect$transitions;
			const routeId = str(route.id, id);
			let total = 0;
			function direction(value) {
				if (value === void 0) return;
				if (value === "left" || value === "right" || value === "up" || value === "down") return value;
				throw Error("Invalid playtest direction");
			}
			if (!Array.isArray(route.inputs)) throw Error("Invalid playtest route inputs");
			const inputs = route.inputs.map((value) => {
				const span = record(value);
				const ticks = integer(span.ticks, 1, 36e3 - total);
				total += ticks;
				if (span.jump !== void 0 && typeof span.jump !== "boolean") throw Error("Invalid playtest jump input");
				return {
					ticks,
					direction: direction(span.direction),
					secondary: direction(span.secondary),
					jump: span.jump
				};
			});
			if (!inputs.length) throw Error("Empty playtest route inputs");
			const expect = record(route.expect);
			const records = (_expect$transitions = expect.transitions) !== null && _expect$transitions !== void 0 ? _expect$transitions : [];
			if (!Array.isArray(records)) throw Error("Invalid playtest route transitions");
			const transitions = records.map((value) => {
				const transition = record(value);
				const destination = record(transition.destination);
				return {
					sceneId: str(transition.sceneId, id),
					exitId: str(transition.exitId, id),
					destination: {
						sceneId: str(destination.sceneId, id),
						entranceId: str(destination.entranceId, id)
					}
				};
			});
			const destination = expect.destinationSceneId === void 0 ? void 0 : str(expect.destinationSceneId, id);
			if (Boolean(destination) === Boolean(transitions.length) || transitions.length > total) throw Error("Invalid playtest expectation");
			return {
				id: routeId,
				name: str(route.name),
				sceneId: str(route.sceneId, id),
				entranceId: route.entranceId === void 0 ? void 0 : str(route.entranceId, id),
				inputs,
				expect: destination ? { destinationSceneId: destination } : { transitions }
			};
		});
	}
	function decodeActor(a, width, height) {
		var _raw$x, _raw$y;
		const w = integer(a.width, 1, width * 8), h = integer(a.height, 1, height * 8);
		const raw = a.footprint == null ? void 0 : record(a.footprint);
		return {
			id: str(a.id, id),
			name: str(a.name),
			width: w,
			height: h,
			sprite: isArtworkReference("sprite", a.sprite) ? a.sprite : str(a.sprite, asset),
			x: integer(a.x, 0, width * 8 - w),
			y: integer(a.y, 0, height * 8 - h),
			...raw && { footprint: {
				x: integer((_raw$x = raw.x) !== null && _raw$x !== void 0 ? _raw$x : 0, -maxFootprintPixels, maxFootprintPixels),
				y: integer((_raw$y = raw.y) !== null && _raw$y !== void 0 ? _raw$y : 0, -maxFootprintPixels, maxFootprintPixels),
				width: integer(raw.width, 1, maxFootprintPixels),
				height: integer(raw.height, 1, maxFootprintPixels)
			} }
		};
	}
	function decodeActorReceipts(value) {
		const hash = /^[0-9a-f]{64}$/;
		return items(value, (receipt) => {
			const effects = items(receipt.effects, (effect) => {
				const actorId = str(effect.actorId, id);
				const actor = (raw) => {
					if (raw === void 0) return;
					const result = decodeActor(record(raw), maxSceneTilesPerAxis, maxSceneTilesPerAxis);
					if (result.id !== actorId) throw Error("Mismatched actor receipt");
					return result;
				};
				const before = actor(effect.before), after = actor(effect.after);
				if (sameActor(before, after)) throw Error("Missing actor difference");
				return {
					id: actorId,
					before,
					after
				};
			});
			const operation = str(receipt.operation, /^(edit-actors|move-actor|edit-actor|place-sprite|remove-actor|restore-actor|revert)$/);
			const reverts = receipt.reverts === void 0 ? void 0 : str(receipt.reverts, id);
			if (!effects.length || operation === "revert" !== !!reverts) throw Error("Invalid actor receipt");
			return {
				id: str(receipt.id, id),
				sceneId: str(receipt.sceneId, id),
				baseRevision: str(receipt.baseRevision, hash),
				revision: str(receipt.revision, hash),
				origin: str(receipt.origin, /^(MCP|Live MCP|Editor)$/),
				operation,
				effects,
				reverts,
				blocked: receipt.blocked === void 0 ? void 0 : str(receipt.blocked)
			};
		});
	}
	function decode(value) {
		const snapshot = record(value), p = record(snapshot.project);
		if (p.version !== 1) throw Error("Unsupported project version");
		const scenes = items(p.scenes, (s) => {
			const sceneID = str(s.id, id);
			const width = integer(s.width, 1, maxSceneTilesPerAxis), height = integer(s.height, 1, maxSceneTilesPerAxis);
			const actors = items(s.actors, (a) => decodeActor(a, width, height));
			return {
				id: sceneID,
				...s.options != null && { options: s.options },
				name: str(s.name),
				art: s.art === "" ? "" : str(s.art, asset),
				color: s.color === void 0 || s.color === "" ? void 0 : str(s.color, sceneColor),
				width,
				height,
				world: worldPosition(s.world, sceneID),
				actors,
				blockout: decodeBlockout(s.blockout, width, height),
				tileLayers: decodeTileLayers(s.tileLayers, width, height),
				entrances: items(s.entrances === void 0 ? [] : s.entrances, (entry) => ({
					id: str(entry.id, id),
					...entry.facing !== void 0 && { facing: entry.facing },
					name: str(entry.name),
					x: integer(entry.x, 0, width - 1),
					y: integer(entry.y, 0, height - 1)
				})),
				exits: items(s.exits === void 0 ? [] : s.exits, (entry) => {
					const x = integer(entry.x, 0, width - 1);
					const y = integer(entry.y, 0, height - 1);
					checkVelocity(entry.velocity);
					checkFacing(entry.facing);
					const destination = record(entry.destination);
					return {
						id: str(entry.id, id),
						name: str(entry.name),
						x,
						y,
						width: integer(entry.width, 1, width - x),
						height: integer(entry.height, 1, height - y),
						...entry.facing !== void 0 && { facing: entry.facing },
						...entry.velocity !== void 0 && { velocity: entry.velocity },
						destination: {
							sceneId: str(destination.sceneId, id),
							entranceId: str(destination.entranceId, id)
						}
					};
				})
			};
		});
		const settings = p.settings;
		validateWorld(settings, scenes);
		for (const scene of scenes) for (const entrance of scene.entrances) checkFacing(entrance.facing);
		const entrancesByScene = new Map(scenes.map((scene) => [scene.id, new Set(scene.entrances.map((entry) => entry.id))]));
		for (const scene of scenes) for (const exit of scene.exits) {
			var _entrancesByScene$get;
			const { sceneId, entranceId } = exit.destination;
			if (sceneId === scene.id || !((_entrancesByScene$get = entrancesByScene.get(sceneId)) === null || _entrancesByScene$get === void 0 ? void 0 : _entrancesByScene$get.has(entranceId))) throw Error(`Invalid destination for exit ${exit.name}`);
		}
		const artworkImportIDs = /* @__PURE__ */ new Set();
		const terrainSets = [];
		const tileImageVersions = /* @__PURE__ */ new Map();
		if (Array.isArray(p.artworkImports)) for (const pack of p.artworkImports) {
			if (isArtworkImportID(pack === null || pack === void 0 ? void 0 : pack.id)) artworkImportIDs.add(pack.id);
			if (!Array.isArray(pack === null || pack === void 0 ? void 0 : pack.assets)) continue;
			if (pack.terrainSets !== void 0) {
				const assets = pack.assets;
				const stamps = new Map(assets.map(record).filter((entry) => typeof entry.id === "string").map((entry) => [str(entry.id), entry.tiled]));
				const decoded = items(pack.terrainSets, (set) => {
					const setId = str(set.id, id);
					const size = integer(set.size, 1, 2);
					if (!isArtworkImportID(pack.id) || !setId.startsWith(pack.id + "-") || !Array.isArray(set.colors) || set.colors.length < 1 || set.colors.length > 255 || set.type !== "edge" && set.type !== "corner" && set.type !== "mixed" || !Array.isArray(set.variants) || !set.variants.length) throw Error("Invalid Tiled terrain set");
					const colors = set.colors.map((name) => str(name));
					const probabilities = set.colorProbabilities;
					if (probabilities !== void 0 && probabilities !== null && (!Array.isArray(probabilities) || probabilities.length !== 0 && probabilities.length !== colors.length || !probabilities.every((value) => value !== void 0 && validTiledProbability(value)))) throw Error("Invalid Tiled terrain probabilities");
					const seen = /* @__PURE__ */ new Set();
					for (const value of set.variants) {
						const variant = record(value);
						const tile = str(variant.tile);
						const stamp = record(stamps.get(tile));
						if (stamp.width !== size || stamp.height !== size || !Array.isArray(stamp.cells) || stamp.cells.length !== size * size || stamp.cells[0] !== tile || seen.has(tile) || !Array.isArray(variant.wang) || variant.wang.length !== 8 || variant.excluded !== void 0 && typeof variant.excluded !== "boolean") throw Error("Invalid Tiled terrain variant");
						for (const [slot, value] of variant.wang.entries()) if (integer(value, 0, colors.length) && (set.type === "edge" && slot % 2 === 1 || set.type === "corner" && slot % 2 === 0)) throw Error("Invalid Tiled terrain slot");
						seen.add(tile);
					}
					return {
						id: setId,
						name: str(set.name),
						packName: str(pack.name),
						size,
						colors,
						...(probabilities === null || probabilities === void 0 ? void 0 : probabilities.length) && { colorProbabilities: probabilities }
					};
				});
				terrainSets.push(...decoded);
			}
			for (const entry of pack.assets) {
				var _entry$tiled;
				if (!validTiledProbability(entry === null || entry === void 0 || (_entry$tiled = entry.tiled) === null || _entry$tiled === void 0 ? void 0 : _entry$tiled.probability)) throw Error("Invalid Tiled tile probability");
				if (typeof (entry === null || entry === void 0 ? void 0 : entry.id) === "string" && typeof entry.image === "string" && entry.id.startsWith("tile:") && /^[0-9a-f]{64}$/.test(entry.image)) tileImageVersions.set(entry.id, entry.image);
			}
		}
		if (new Set(terrainSets.map(({ id }) => id)).size !== terrainSets.length) throw Error("Duplicate Tiled terrain set");
		return {
			...snapshot.actorReceipts !== void 0 && { actorReceipts: decodeActorReceipts(snapshot.actorReceipts) },
			...terrainSets.length > 0 && { terrainSets },
			...p.artworkImports !== void 0 && { artworkCatalogKey: JSON.stringify(p.artworkImports) },
			...artworkImportIDs.size > 0 && { artworkImportIDs },
			...tileImageVersions.size > 0 && { tileImageVersions },
			revision: str(snapshot.revision, /^[0-9a-f]{64}$/),
			project: {
				playtestRoutes: decodePlaytestRoutes(p.playtestRoutes),
				...settings && { settings },
				version: 1,
				id: str(p.id, id),
				name: str(p.name),
				scenes
			}
		};
	}
	function approach(current, target, rate, control = 1) {
		if (control === 0) return current;
		if (!rate) return control === 1 ? target : current + (target - current) * control;
		const change = rate * control / 3600;
		return current + Math.sign(target - current) * Math.min(Math.abs(target - current), change);
	}
	function jumpLayout(m) {
		const seconds = m.launchSpeed / m.gravity + .5 / 60;
		return {
			seconds,
			tiles: m.gravity * seconds ** 2 / 16
		};
	}
	function platformerVerticalStep(movement) {
		return {
			gravity: movement.gravity / 3600,
			jumpSpeed: movement.launchSpeed / 60,
			maxFallSpeed: movement.maxFallSpeed / 60
		};
	}
	function levelJumpTicks(movement) {
		const { gravity, jumpSpeed, maxFallSpeed } = platformerVerticalStep(movement);
		const ascent = Math.ceil(jumpSpeed / gravity);
		const height = ascent * (jumpSpeed - gravity * (ascent - 1) / 2);
		const apexVelocity = -jumpSpeed + gravity * (ascent - 1);
		const ramp = Math.max(0, Math.ceil((maxFallSpeed - apexVelocity) / gravity) - 1);
		const rampDistance = ramp * (apexVelocity + gravity * (ramp + 1) / 2);
		if (rampDistance >= height) return Math.ceil(1 + 2 * jumpSpeed / gravity);
		return ascent + ramp + Math.ceil((height - rampDistance) / maxFallSpeed);
	}
	function cameraAxis(profile, position, start, length, view, dead, previous) {
		const center = Math.round(position) + 4 - view / 2;
		const fixed = start + Math.min(0, (length - view) / 2);
		if (profile.mode === "fixed" || profile.clamp && length <= view) return fixed;
		const origin = Math.max(center - dead / 2, Math.min(center + dead / 2, previous !== null && previous !== void 0 ? previous : center));
		return Math.round(profile.clamp ? Math.max(start, Math.min(start + length - view, origin)) : origin);
	}
	function gameplayCamera(scene, settings) {
		var _scene$options$bounds, _scene$options;
		const { camera } = resolveProfiles(settings, scene.options);
		const bounds = (_scene$options$bounds = (_scene$options = scene.options) === null || _scene$options === void 0 ? void 0 : _scene$options.bounds) !== null && _scene$options$bounds !== void 0 ? _scene$options$bounds : {
			x: 0,
			y: 0,
			width: scene.width,
			height: scene.height
		};
		let position;
		return (player) => {
			position = {
				x: cameraAxis(camera, player.x, bounds.x * 8, bounds.width * 8, gbcViewportTiles.width * 8, camera.deadX, position === null || position === void 0 ? void 0 : position.x),
				y: cameraAxis(camera, player.y, bounds.y * 8, bounds.height * 8, gbcViewportTiles.height * 8, camera.deadY, position === null || position === void 0 ? void 0 : position.y)
			};
			return position;
		};
	}
	// web/src/connections.ts
	function sceneConnections(project) {
		const scenes = new Map(project.scenes.map((scene) => [scene.id, scene]));
		return project.scenes.flatMap((source) => {
			var _source$exits;
			return ((_source$exits = source.exits) !== null && _source$exits !== void 0 ? _source$exits : []).flatMap((exit) => {
				const target = scenes.get(exit.destination.sceneId);
				const entrance = target === null || target === void 0 ? void 0 : target.entrances.find((entry) => entry.id === exit.destination.entranceId);
				return target && entrance ? [{
					source,
					exit,
					target,
					entrance
				}] : [];
			});
		});
	}
	// web/src/exit-trigger.ts
	function playerCenterTile(player) {
		return {
			x: Math.floor((player.x + 4) / 8),
			y: Math.floor((player.y + 4) / 8)
		};
	}
	function firstCrossedExit(before, after, candidates, areaFor) {
		if (!candidates.length) return;
		const tile = { ...before };
		for (const axis of ["x", "y"]) while (tile[axis] !== after[axis]) {
			const previous = { ...tile };
			tile[axis] += Math.sign(after[axis] - tile[axis]);
			for (const candidate of candidates) {
				const exit = areaFor(candidate);
				if (containsTile(exit, tile.x, tile.y) && !containsTile(exit, previous.x, previous.y)) return candidate;
			}
		}
	}
	// web/src/terrain-collision.ts
	function indexCollisionTerrain(width, height, terrain, profile) {
		const indices = new Uint8Array(width * height);
		const code = (kind) => kind === "blocked" ? 1 : kind === "one-way" && profile === "platformer" ? 2 : kind === "climb" && profile === "platformer" ? 3 : 0;
		for (const region of terrain) {
			const value = code(region.kind);
			if (!value) continue;
			for (let y = region.y; y < region.y + region.height; y++) {
				const start = y * width + region.x;
				indices.fill(value, start, start + region.width);
			}
		}
		return (x, y, preview) => {
			const value = preview === void 0 ? indices[y * width + x] : code(preview);
			return value === 1 ? "blocked" : value === 2 ? "one-way" : value === 3 ? "climb" : void 0;
		};
	}
	function withCollisionOverrides(width, height, overrides, underlying) {
		const overrideAt = (overrides === null || overrides === void 0 ? void 0 : overrides.length) ? new Uint8Array(width * height) : void 0;
		if (overrideAt && overrides) for (const region of overrides) for (let y = region.y; y < region.y + region.height; y++) {
			const start = y * width + region.x;
			overrideAt.fill(region.kind === "open" ? 1 : 2, start, start + region.width);
		}
		return (x, y, preview) => {
			if (x < 0 || y < 0 || x >= width || y >= height) return;
			const cell = underlying(x, y, preview);
			const saved = overrideAt === null || overrideAt === void 0 ? void 0 : overrideAt[y * width + x];
			const override = (preview === null || preview === void 0 ? void 0 : preview.override) !== void 0 ? preview.override : saved === 1 ? "open" : saved === 2 ? "blocked" : void 0;
			return override ? {
				...cell,
				override,
				blocked: override === "blocked"
			} : cell;
		};
	}
	function isLandingOnly(cell) {
		return (cell === null || cell === void 0 ? void 0 : cell.terrain) === "one-way" && !cell.override;
	}
	// web/src/platformer-collision.ts
	function resolvePlatformerCollision(width, height, terrain, overrides) {
		const terrainAt = indexCollisionTerrain(width, height, terrain, "platformer");
		return {
			width,
			height,
			cellAt: withCollisionOverrides(width, height, overrides, (x, y, preview) => {
				const terrain = terrainAt(x, y, preview === null || preview === void 0 ? void 0 : preview.terrain);
				if (terrain) return {
					terrain,
					blocked: terrain === "blocked"
				};
			})
		};
	}
	function sweepPlatformerAxis(collision, bounds, axis, delta) {
		if (delta === 0) return 0;
		const vertical = axis === "y";
		const forward = delta > 0;
		const extent = vertical ? bounds.height : bounds.width;
		const crossStart = vertical ? bounds.x : bounds.y;
		const crossExtent = vertical ? bounds.width : bounds.height;
		const leading = bounds[axis] + (forward ? extent : 0);
		const limit = (vertical ? collision.height : collision.width) * 8;
		const end = forward ? Math.min(limit, leading + delta) : Math.max(0, leading + delta);
		const startCrossCell = Math.floor(crossStart / 8);
		const endCrossCell = Math.ceil((crossStart + crossExtent) / 8);
		const startFace = forward ? Math.ceil(leading / 8) * 8 : Math.floor(leading / 8) * 8;
		const step = forward ? 8 : -8;
		for (let face = startFace; forward ? face < end : face > end; face += step) {
			const cell = face / 8 - (forward ? 0 : 1);
			for (let cross = startCrossCell; cross < endCrossCell; cross++) {
				const hit = vertical ? collision.cellAt(cross, cell) : collision.cellAt(cell, cross);
				if ((hit === null || hit === void 0 ? void 0 : hit.blocked) || vertical && forward && isLandingOnly(hit)) return face - leading;
			}
		}
		return end === leading + delta ? delta : end - leading;
	}
	// web/src/playtest-spawn.ts
	function playerBounds(position, footprint) {
		return {
			...footprint,
			x: position.x + footprint.x,
			y: position.y + footprint.y
		};
	}
	var PlayerSpawnError = class extends Error {
		constructor(reason, message) {
			super(message);
			this.reason = reason;
		}
	};
	function playtestSpawn(blockout, blockerAt, entrance, width, height, footprint = standardFootprint) {
		const spawn = entrance !== null && entrance !== void 0 ? entrance : blockout.elements.find((element) => element.kind === "player-spawn");
		if (!spawn) throw new PlayerSpawnError("missing", "In Blockout, use Markers and guides to add a Player spawn on an open tile.");
		const result = checkSpawnTile(spawn, blockerAt, width, height, footprint);
		if (result.position) return result.position;
		const detail = (entrance ? `${entrance.name} is on a blocked tile.` : "The player spawn is on a blocked tile. Move the spawn or remove the blocker before playing.") + (result.outside ? " Keep the whole player footprint inside the room." : "");
		if (entrance) throw Error(detail);
		throw new PlayerSpawnError("blocked", detail);
	}
	function checkSpawnTile(spawn, blockerAt, width, height, footprint = standardFootprint) {
		const position = {
			x: spawn.x * 8,
			y: spawn.y * 8
		};
		const b = playerBounds(position, footprint);
		if (b.x < 0 || b.y < 0 || b.x + b.width > width * 8 || b.y + b.height > height * 8) return { outside: true };
		for (let y = Math.floor(b.y / 8); y < Math.ceil((b.y + b.height) / 8); y++) for (let x = Math.floor(b.x / 8); x < Math.ceil((b.x + b.width) / 8); x++) {
			const cell = blockerAt(x, y);
			if (cell === null || cell === void 0 ? void 0 : cell.blocked) return { blocker: {
				x,
				y,
				cell
			} };
		}
		return { position };
	}
	// web/src/platformer.ts
	function startPlatformer(scene, entrance, settings) {
		var _scene$options;
		const collision = resolvePlatformerCollision(scene.width, scene.height, scene.blockout.terrain, scene.blockout.collisionOverrides);
		const { movement, footprint } = resolveProfiles(settings, scene.options);
		const { gravity, jumpSpeed, maxFallSpeed } = platformerVerticalStep(movement);
		const start = playtestSpawn(scene.blockout, collision.cellAt, entrance, scene.width, scene.height, footprint);
		const player = {
			...start,
			width: 8,
			height: 8
		};
		const velocity = {
			x: 0,
			y: 0
		};
		const initialFacing = (entrance === null || entrance === void 0 ? void 0 : entrance.facing) || ((_scene$options = scene.options) === null || _scene$options === void 0 ? void 0 : _scene$options.facing) || "down";
		return {
			profile: "platformer",
			facing: initialFacing,
			scene,
			player,
			velocity,
			step({ horizontal, vertical, jump }) {
				const grounded = velocity.y >= 0 && sweepPlatformerAxis(collision, playerBounds(player, footprint), "y", 1) === 0;
				const canJump = jump && grounded;
				if (horizontal) this.facing = horizontal;
				const target = (horizontal === "left" ? -1 : horizontal === "right" ? 1 : 0) * movement.speed / 60;
				velocity.x = approach(velocity.x, target, target ? movement.acceleration : movement.braking, grounded ? 1 : movement.airControl);
				const dx = sweepPlatformerAxis(collision, playerBounds(player, footprint), "x", velocity.x);
				player.x += dx;
				if (dx !== velocity.x) velocity.x = 0;
				const bounds = playerBounds(player, footprint);
				const column = Math.floor((bounds.x + bounds.width / 2) / 8);
				const top = Math.floor(bounds.y / 8);
				const bottom = Math.ceil((bounds.y + bounds.height) / 8);
				let climbing = false;
				if (vertical && !canJump) for (let row = top; row < bottom; row++) {
					const cell = collision.cellAt(column, row);
					if ((cell === null || cell === void 0 ? void 0 : cell.terrain) === "climb" && !cell.blocked) {
						climbing = true;
						break;
					}
				}
				if (canJump) velocity.y = -jumpSpeed;
				else if (climbing) {
					velocity.y = (vertical === "up" ? -1 : 1) * movement.speed / 60;
					this.facing = vertical !== null && vertical !== void 0 ? vertical : this.facing;
				} else velocity.y = Math.min(maxFallSpeed, velocity.y + gravity);
				const dy = sweepPlatformerAxis(collision, bounds, "y", velocity.y);
				player.y += dy;
				if (climbing || dy !== velocity.y) velocity.y = 0;
			},
			restart() {
				Object.assign(player, start);
				velocity.x = 0;
				this.facing = initialFacing;
				velocity.y = 0;
			}
		};
	}
	// web/src/top-down-collision.ts
	function hasFootprint(actor) {
		return actor.footprint !== void 0;
	}
	function visitFootprintRows(width, height, physicalActors, visit) {
		for (const [index, actor] of physicalActors.entries()) {
			const { footprint } = actor;
			if (!footprint) continue;
			const x = actor.x + footprint.x;
			const y = actor.y + footprint.y;
			const left = Math.max(0, Math.floor(x / 8));
			const top = Math.max(0, Math.floor(y / 8));
			const right = Math.min(width, Math.ceil((x + footprint.width) / 8));
			const bottom = Math.min(height, Math.ceil((y + footprint.height) / 8));
			if (left >= right) continue;
			for (let row = top; row < bottom; row++) visit(row, left, right, index);
		}
	}
	function resolveTopDownCollision(width, height, terrain, actors, overrides) {
		const terrainAt = indexCollisionTerrain(width, height, terrain, "top-down");
		const physicalActors = actors.filter(hasFootprint);
		const actorAt = physicalActors.length ? new Uint32Array(width * height) : void 0;
		if (actorAt) visitFootprintRows(width, height, physicalActors, (row, left, right, index) => {
			actorAt.fill(index + 1, row * width + left, row * width + right);
		});
		return withCollisionOverrides(width, height, overrides, (x, y, preview) => {
			const terrain = terrainAt(x, y, preview === null || preview === void 0 ? void 0 : preview.terrain);
			const actor = (preview === null || preview === void 0 ? void 0 : preview.actorAt) ? preview.actorAt(x, y) : actorAt && physicalActors[actorAt[y * width + x] - 1];
			if (terrain || actor) return {
				blocked: true,
				terrain,
				actor
			};
		});
	}
	// web/src/top-down.ts
	var directionSteps = {
		up: {
			x: 0,
			y: -1
		},
		down: {
			x: 0,
			y: 1
		},
		left: {
			x: -1,
			y: 0
		},
		right: {
			x: 1,
			y: 0
		}
	};
	function startTopDown(scene, entrance, settings) {
		var _scene$actors, _scene$options;
		if (scene.blockout.profile !== "top-down") throw Error("This preview supports top-down movement. Choose Top-down in Blockout → Setup to play this scene.");
		const { movement, footprint } = resolveProfiles(settings, scene.options);
		const { width, height } = scene;
		const cellAt = resolveTopDownCollision(width, height, scene.blockout.terrain, (_scene$actors = scene.actors) !== null && _scene$actors !== void 0 ? _scene$actors : [], scene.blockout.collisionOverrides);
		const collision = {
			width,
			height,
			cellAt
		};
		const start = playtestSpawn(scene.blockout, cellAt, entrance, width, height, footprint);
		const player = { ...start }, velocity = {
			x: 0,
			y: 0
		};
		const initialFacing = (entrance === null || entrance === void 0 ? void 0 : entrance.facing) || ((_scene$options = scene.options) === null || _scene$options === void 0 ? void 0 : _scene$options.facing) || "down";
		let ticks = 0;
		return {
			profile: "top-down",
			player,
			velocity,
			facing: initialFacing,
			step(direction, second) {
				ticks++;
				if (direction) this.facing = direction;
				const a = direction && directionSteps[direction], b = movement.directions === 8 && second && directionSteps[second];
				if (a && movement.directions === 4) velocity[a.x ? "y" : "x"] = 0;
				const diagonal = a && b && a.x !== b.x && a.y !== b.y;
				const scale = movement.speed / 60 / (diagonal && movement.normalize ? Math.SQRT2 : 1);
				for (const axis of ["x", "y"]) {
					var _a$axis;
					const target = (((_a$axis = a === null || a === void 0 ? void 0 : a[axis]) !== null && _a$axis !== void 0 ? _a$axis : 0) + (diagonal ? b[axis] : 0)) * scale;
					velocity[axis] = approach(velocity[axis], target, target ? movement.acceleration : movement.braking);
					const d = sweepPlatformerAxis(collision, playerBounds(player, footprint), axis, velocity[axis]);
					player[axis] += d;
					if (d !== velocity[axis]) velocity[axis] = 0;
				}
			},
			get seconds() {
				return ticks / 60;
			},
			restart() {
				Object.assign(player, start);
				velocity.x = velocity.y = ticks = 0;
				this.facing = initialFacing;
			}
		};
	}
	// web/src/top-down-playtest.ts
	function startConnectedPlaytest(snapshot, entrance) {
		const initialScene = snapshot.scene;
		const links = sceneConnections(snapshot);
		const byScene = /* @__PURE__ */ new Map();
		for (const link of links) {
			const exits = byScene.get(link.source.id);
			if (exits) exits.push(link);
			else byScene.set(link.source.id, [link]);
		}
		function start(scene, entrance) {
			return scene.blockout.profile === "platformer" ? startPlatformer(scene, entrance, snapshot.settings) : startTopDown(scene, entrance, snapshot.settings);
		}
		const initialRun = start(initialScene, entrance);
		let scene = initialScene;
		let run = initialRun;
		return {
			get profile() {
				return run.profile;
			},
			get scene() {
				return scene;
			},
			get facing() {
				return run.facing;
			},
			get player() {
				return run.player;
			},
			step(direction, secondary, jump = false) {
				var _byScene$get;
				const before = playerCenterTile(run.player);
				if (run.profile === "platformer") run.step({
					horizontal: [direction, secondary].find((value) => value === "right" || value === "left"),
					vertical: [direction, secondary].find((value) => value === "up" || value === "down"),
					jump
				});
				else run.step(direction, secondary);
				const link = firstCrossedExit(before, playerCenterTile(run.player), (_byScene$get = byScene.get(scene.id)) !== null && _byScene$get !== void 0 ? _byScene$get : [], ({ exit }) => exit);
				if (!link) return;
				const { source, exit, target, entrance } = link;
				if (!supportsTraversal(target)) return {
					kind: "blocked",
					message: `${target.name} is a Logo scene and has no player movement.`
				};
				try {
					var _snapshot$settings, _snapshot$settings2;
					const destination = start(target, entrance);
					destination.facing = exit.facing || ((_snapshot$settings = snapshot.settings) === null || _snapshot$settings === void 0 ? void 0 : _snapshot$settings.facing) || destination.facing;
					if ((exit.velocity || ((_snapshot$settings2 = snapshot.settings) === null || _snapshot$settings2 === void 0 ? void 0 : _snapshot$settings2.velocity)) === "carry") Object.assign(destination.velocity, run.velocity);
					scene = target;
					run = destination;
					return {
						kind: "arrival",
						message: `${exit.name} → ${target.name} · ${entrance.name}`,
						sceneId: source.id,
						exitId: exit.id,
						destination: exit.destination,
						sourceName: source.name,
						exitName: exit.name,
						entranceName: entrance.name
					};
				} catch (error) {
					return {
						kind: "blocked",
						message: `Cannot enter ${target.name}. ${error.message}`
					};
				}
			},
			restart() {
				initialRun.restart();
				scene = initialScene;
				run = initialRun;
			}
		};
	}
	// web/src/playtest.ts
	function capturePlaytest(scene, sceneFor, entranceId, settings) {
		return structuredClone({
			scene,
			scenes: playtestScenes(scene, sceneFor),
			entranceId,
			settings
		});
	}
	function playtestScenes(scene, sceneFor) {
		const scenes = [scene];
		const visited = /* @__PURE__ */ new Set([scene.id]);
		for (let index = 0; index < scenes.length; index++) {
			var _room$exits;
			const room = scenes[index];
			if (!supportsTraversal(room)) continue;
			for (const exit of (_room$exits = room.exits) !== null && _room$exits !== void 0 ? _room$exits : []) {
				const { destination } = exit;
				if (visited.has(destination.sceneId)) continue;
				visited.add(destination.sceneId);
				scenes.push(sceneFor(destination.sceneId));
			}
		}
		return scenes;
	}
	function canReplay(scene, recording) {
		return Boolean((recording === null || recording === void 0 ? void 0 : recording.sceneId) === scene.id && recording.profile === scene.blockout.profile && recording.inputs.length);
	}
	function startPlaytest(snapshot) {
		const { scene } = snapshot;
		function createRun(entranceId) {
			const entrance = entranceId === void 0 ? void 0 : scene.entrances.find((entry) => entry.id === entranceId);
			if (entranceId !== void 0 && !entrance) throw Error("The recorded entrance is no longer in this scene.");
			return startConnectedPlaytest(snapshot, entrance);
		}
		const liveRun = createRun(snapshot.entranceId);
		const liveRunInitialProfile = liveRun.profile;
		let run = liveRun;
		let follow = gameplayCamera(run.scene, snapshot.settings);
		let camera = follow(run.player);
		function resetCamera() {
			follow = gameplayCamera(run.scene, snapshot.settings);
			camera = follow(run.player);
		}
		let ticks = 0;
		let liveTicks = 0;
		let captured;
		let replay;
		function restart() {
			run = liveRun;
			run.restart();
			resetCamera();
			ticks = 0;
			liveTicks = 0;
			captured = void 0;
			replay = void 0;
		}
		return {
			get profile() {
				return run.profile;
			},
			get camera() {
				return camera;
			},
			get scene() {
				return run.scene;
			},
			get facing() {
				return run.facing;
			},
			get player() {
				return run.player;
			},
			get ticks() {
				return ticks;
			},
			get elapsedTicks() {
				return captured || replay ? ticks : liveTicks;
			},
			get replayTicks() {
				return replay === null || replay === void 0 ? void 0 : replay.ticks;
			},
			get mode() {
				if (replay) return replay.index < replay.inputs.length ? "replaying" : "complete";
				return captured ? "recording" : "live";
			},
			restart,
			startRecording() {
				restart();
				captured = [];
			},
			stopRecording() {
				const inputs = captured;
				captured = void 0;
				if (inputs === null || inputs === void 0 ? void 0 : inputs.length) {
					liveTicks = ticks;
					return {
						sceneId: scene.id,
						profile: liveRunInitialProfile,
						entranceId: snapshot.entranceId,
						inputs
					};
				}
			},
			startReplay(recording) {
				if (!canReplay(scene, recording)) throw Error("This recording uses a different scene or movement profile.");
				const playbackRun = recording.entranceId === snapshot.entranceId ? liveRun : createRun(recording.entranceId);
				restart();
				run = playbackRun;
				resetCamera();
				replay = {
					inputs: recording.inputs,
					index: 0,
					offset: 0,
					ticks: recording.inputs.reduce((total, span) => total + span.ticks, 0)
				};
			},
			step(input = {}) {
				if (replay) {
					const span = replay.inputs[replay.index];
					if (!span) return;
					input = span;
					if (++replay.offset === span.ticks) {
						replay.index++;
						replay.offset = 0;
					}
				}
				const { direction, secondary } = input;
				const jump = run.profile === "platformer" && Boolean(input.jump);
				if (run.profile === "top-down" && ticks === 0 && !direction) return;
				ticks++;
				if (!captured && !replay && (liveTicks > 0 || direction || jump)) liveTicks++;
				if (captured) {
					const last = captured.at(-1);
					if (last && last.direction === direction && last.secondary === secondary && last.jump === jump) last.ticks++;
					else captured.push({
						direction,
						secondary,
						jump,
						ticks: 1
					});
				}
				const event = run.step(direction, secondary, jump);
				if ((event === null || event === void 0 ? void 0 : event.kind) === "arrival") resetCamera();
				else camera = follow(run.player);
				return event;
			}
		};
	}
	// web/src/playtest-route.ts
	function runSavedPlaytestRoute({ revision, project }, routeId) {
		var _project$playtestRout;
		const route = (_project$playtestRout = project.playtestRoutes) === null || _project$playtestRout === void 0 ? void 0 : _project$playtestRout.find(({ id }) => id === routeId);
		if (!route) throw Error(`Unknown playtest route "${routeId}".`);
		const result = {
			revision,
			routeId
		};
		const fail = (message) => ({
			...result,
			passed: false,
			message
		});
		const scenes = new Map(project.scenes.map((scene) => [scene.id, scene]));
		const start = scenes.get(route.sceneId);
		if (!start) return fail(`Missing start scene "${route.sceneId}".`);
		if (route.entranceId && !start.entrances.some(({ id }) => id === route.entranceId)) return fail(`Missing start entrance "${route.entranceId}" in ${start.name}.`);
		if (!supportsTraversal(start)) return fail(`Cannot start Play in ${start.name}.`);
		const expected = route.expect;
		if ("destinationSceneId" in expected && !scenes.has(expected.destinationSceneId)) return fail(`Missing expected destination "${expected.destinationSceneId}".`);
		function mismatch(index, expected, actual, tick) {
			function transitionLabel(transition) {
				if (!transition) return "none";
				const { sceneId, exitId, destination } = transition;
				return `${sceneId}/${exitId} to ${destination.sceneId}/${destination.entranceId}`;
			}
			return {
				...fail(`Transition ${index + 1} expected ${transitionLabel(expected)}. Observed ${transitionLabel(actual)}.`),
				transition: {
					index,
					expected,
					actual,
					tick
				}
			};
		}
		function missingTarget({ sceneId, exitId, destination }) {
			var _scenes$get;
			const target = scenes.get(destination.sceneId);
			if (!target) return `Missing expected destination "${destination.sceneId}".`;
			if (!target.entrances.some(({ id }) => id === destination.entranceId)) return `Missing expected entrance "${destination.entranceId}" in ${target.name}.`;
			if (!((_scenes$get = scenes.get(sceneId)) === null || _scenes$get === void 0 ? void 0 : _scenes$get.exits.some(({ id }) => id === exitId))) return `Missing expected exit "${exitId}" in "${sceneId}".`;
		}
		try {
			var _scenes$get2;
			const game = startPlaytest(capturePlaytest(start, (id) => {
				const scene = scenes.get(id);
				if (!scene) throw Error(`Missing connected scene "${id}".`);
				return scene;
			}, route.entranceId, project.settings));
			let index = 0;
			for (const span of route.inputs) for (let i = 0; i < span.ticks; i++) {
				const event = game.step(span);
				if (!("transitions" in expected) || (event === null || event === void 0 ? void 0 : event.kind) !== "arrival") continue;
				const { sceneId, exitId, destination } = event;
				const next = expected.transitions[index];
				const missing = next && missingTarget(next);
				if (missing) return {
					...fail(missing),
					transition: {
						index,
						expected: next
					}
				};
				if (!next || next.sceneId !== sceneId || next.exitId !== exitId || next.destination.sceneId !== destination.sceneId || next.destination.entranceId !== destination.entranceId) return mismatch(index, next, {
					sceneId,
					exitId,
					destination
				}, game.ticks);
				index++;
			}
			if ("transitions" in expected && index < expected.transitions.length) {
				const next = expected.transitions[index];
				const missing = missingTarget(next);
				if (missing) return {
					...fail(missing),
					transition: {
						index,
						expected: next
					}
				};
				return mismatch(index, next);
			}
			if ("destinationSceneId" in expected && game.scene.id !== expected.destinationSceneId) return {
				...fail(`Expected to finish in ${(_scenes$get2 = scenes.get(expected.destinationSceneId)) === null || _scenes$get2 === void 0 ? void 0 : _scenes$get2.name}. Finished in ${game.scene.name}.`),
				sceneId: game.scene.id,
				expectedSceneId: expected.destinationSceneId,
				ticks: game.ticks
			};
			return {
				...result,
				passed: true,
				message: `Passed. Finished in ${game.scene.name}.`,
				sceneId: game.scene.id,
				ticks: game.ticks
			};
		} catch (error) {
			return fail(error.message);
		}
	}
	// web/src/platformer-reachability.ts
	var maxTicks = 24e3;
	function overlaps(a, b) {
		return a.x < b.x + b.width && b.x < a.x + a.width && a.y < b.y + b.height && b.y < a.y + a.height;
	}
	function markerBranch(left, right) {
		const a = left.bounds;
		const b = right.bounds;
		const x = Math.min(a.x, b.x);
		const y = Math.min(a.y, b.y);
		return {
			bounds: {
				x,
				y,
				width: Math.max(a.x + a.width, b.x + b.width) - x,
				height: Math.max(a.y + a.height, b.y + b.height) - y
			},
			left,
			right
		};
	}
	function indexMarkers(markers) {
		const first = markers[0];
		let minX = first.x;
		let maxX = first.x;
		let minY = first.y;
		let maxY = first.y;
		for (const { x, y } of markers) {
			minX = Math.min(minX, x);
			maxX = Math.max(maxX, x);
			minY = Math.min(minY, y);
			maxY = Math.max(maxY, y);
		}
		if (minX === maxX && minY === maxY) return {
			bounds: {
				x: minX * 8,
				y: minY * 8,
				width: 8,
				height: 8
			},
			markers
		};
		const axis = maxX - minX >= maxY - minY ? "x" : "y";
		const middle = axis === "x" ? (minX + maxX) / 2 : (minY + maxY) / 2;
		const left = [];
		const right = [];
		for (const marker of markers) (marker[axis] <= middle ? left : right).push(marker);
		return markerBranch(indexMarkers(left), indexMarkers(right));
	}
	function platformerReachability(scene, settings, entranceId) {
		if (scene.blockout.profile !== "platformer") return;
		const entrance = scene.entrances.find(({ id }) => id === entranceId);
		if (entranceId && !entrance) throw Error("Unknown platformer entrance ID.");
		const collision = resolvePlatformerCollision(scene.width, scene.height, scene.blockout.terrain, scene.blockout.collisionOverrides);
		const { movement, footprint } = resolveProfiles(settings, scene.options);
		const markers = scene.blockout.elements.filter(({ kind }) => kind === "reward" || kind === "stage-exit" || kind === "boss-entrance").map((element) => ({
			...element,
			name: element.label || element.kind
		}));
		const solid = new Set(markers.filter(({ x, y }) => {
			var _collision$cellAt;
			return (_collision$cellAt = collision.cellAt(x, y)) === null || _collision$cellAt === void 0 ? void 0 : _collision$cellAt.blocked;
		}));
		const openMarkers = markers.filter((marker) => !solid.has(marker));
		let remainingMarkers = openMarkers.length ? indexMarkers(openMarkers) : void 0;
		const visitedMarkers = /* @__PURE__ */ new Set();
		const visitedExits = /* @__PURE__ */ new Set();
		const flightTicks = levelJumpTicks(movement);
		const platforms = [];
		const platformRows = /* @__PURE__ */ new Map();
		for (let y = 0; y < scene.height; y++) {
			const row = [];
			for (let x = 0; x < scene.width; x++) {
				var _collision$cellAt2;
				const cell = collision.cellAt(x, y);
				if (!(cell === null || cell === void 0 ? void 0 : cell.blocked) && !isLandingOnly(cell) || y > 0 && ((_collision$cellAt2 = collision.cellAt(x, y - 1)) === null || _collision$cellAt2 === void 0 ? void 0 : _collision$cellAt2.blocked)) continue;
				const previous = row.at(-1);
				if ((previous === null || previous === void 0 ? void 0 : previous.end) === x) previous.end++;
				else row.push({
					x,
					y,
					end: x + 1,
					reached: false
				});
			}
			if (row.length) platformRows.set(y, row);
			platforms.push(...row);
		}
		let startError;
		let ticks = 0;
		let markerChecks = 0;
		const seeds = [];
		const sampled = /* @__PURE__ */ new Set();
		function collectMarkers(node, bounds) {
			markerChecks++;
			if (!overlaps(bounds, node.bounds)) return node;
			if ("markers" in node) {
				for (const marker of node.markers) visitedMarkers.add(marker);
				return;
			}
			const left = collectMarkers(node.left, bounds);
			const right = collectMarkers(node.right, bounds);
			if (!left || !right) return left !== null && left !== void 0 ? left : right;
			return left === node.left && right === node.right ? node : markerBranch(left, right);
		}
		try {
			const game = startPlatformer(scene, entrance, settings);
			function record() {
				var _platformRows$get;
				const bounds = playerBounds(game.player, footprint);
				if (remainingMarkers) remainingMarkers = collectMarkers(remainingMarkers, bounds);
				if (game.velocity.y < 0 || sweepPlatformerAxis(collision, bounds, "y", 1) !== 0) return;
				const floor = bounds.y + bounds.height;
				for (const platform of (_platformRows$get = platformRows.get(Math.round(floor / 8))) !== null && _platformRows$get !== void 0 ? _platformRows$get : []) if (Math.abs(platform.y * 8 - floor) < .01 && bounds.x + bounds.width > platform.x * 8 && bounds.x < platform.end * 8) platform.reached = true;
				const key = `${Math.round(game.player.x / 4)}:${Math.round(game.player.y)}:${Math.round(game.velocity.x * 2)}`;
				if (!sampled.has(key)) {
					sampled.add(key);
					seeds.push({
						position: { ...game.player },
						velocity: { ...game.velocity }
					});
				}
			}
			seeds.push({
				position: { ...game.player },
				velocity: { ...game.velocity }
			});
			record();
			const patterns = [
				{ input: {} },
				{ input: { horizontal: "left" } },
				{ input: { horizontal: "right" } },
				{ input: { jump: true } },
				{ input: {
					jump: true,
					horizontal: "left"
				} },
				{ input: {
					jump: true,
					horizontal: "right"
				} },
				{
					input: {
						jump: true,
						horizontal: "left"
					},
					switchAfter: 12
				},
				{
					input: {
						jump: true,
						horizontal: "right"
					},
					switchAfter: 12
				}
			];
			const duration = Math.min(360, Math.max(24, flightTicks + 12));
			for (let index = 0; index < seeds.length && ticks < maxTicks; index++) {
				const seed = seeds[index];
				for (const { input, switchAfter } of patterns) {
					Object.assign(game.player, seed.position);
					Object.assign(game.velocity, seed.velocity);
					for (let tick = 0; tick < (input.jump ? duration : 24) && ticks < maxTicks; tick++, ticks++) {
						const x = game.player.x;
						const y = game.player.y;
						const before = playerCenterTile(game.player);
						game.step({
							horizontal: switchAfter === void 0 || tick < switchAfter ? input.horizontal : void 0,
							jump: tick === 0 && input.jump
						});
						const exit = firstCrossedExit(before, playerCenterTile(game.player), scene.exits, (candidate) => candidate);
						if (exit) {
							visitedExits.add(exit);
							ticks++;
							break;
						}
						record();
						if (x === game.player.x && y === game.player.y && !game.velocity.x && !game.velocity.y) {
							ticks++;
							break;
						}
					}
				}
			}
		} catch (error) {
			startError = error.message;
		}
		const rise = jumpLayout(movement).tiles;
		const equalHeightRange = movement.speed * flightTicks / 480;
		const findings = markers.filter((target) => !visitedMarkers.has(target)).map((target) => ({
			...target,
			certainty: solid.has(target) ? "definite" : "uncertain",
			message: solid.has(target) ? "The target is entirely inside solid tiles." : "No sampled trajectory reached this target."
		}));
		for (const exit of scene.exits) if (!visitedExits.has(exit)) findings.push({
			...exit,
			kind: "exit",
			certainty: "uncertain",
			message: "No sampled trajectory triggered this exit."
		});
		for (const platform of platforms) if (!platform.reached) findings.push({
			id: `platform-${platform.x}-${platform.y}`,
			kind: "platform",
			name: "Landing surface",
			x: platform.x,
			y: platform.y,
			width: platform.end - platform.x,
			height: 1,
			certainty: "uncertain",
			message: "No sampled trajectory landed on this surface."
		});
		const transfers = [];
		for (const row of platformRows.values()) for (let i = 1; i < row.length; i++) {
			const a = row[i - 1], b = row[i];
			const gap = b.x - a.end;
			if (gap > equalHeightRange + footprint.width / 8) transfers.push({
				from: {
					x: a.end - 1,
					y: a.y
				},
				to: {
					x: b.x,
					y: b.y
				},
				kind: "gap",
				tiles: gap
			});
		}
		const nextSurface = Array(scene.width).fill(void 0);
		for (const row of [...platformRows.values()].reverse()) for (const platform of row) {
			let closest = 1e400;
			let column = platform.x;
			for (let x = platform.x; x < platform.end; x++) {
				const below = nextSurface[x];
				if (below !== void 0 && below < closest) {
					closest = below;
					column = x;
				}
				nextSurface[x] = platform.y;
			}
			const height = closest - platform.y;
			if (Number.isFinite(height) && height > rise) transfers.push({
				from: {
					x: column,
					y: closest
				},
				to: {
					x: column,
					y: platform.y
				},
				kind: "rise",
				tiles: height
			});
		}
		return {
			startError,
			start: entrance !== null && entrance !== void 0 ? entrance : scene.blockout.elements.find(({ kind }) => kind === "player-spawn"),
			assumptions: {
				movement,
				footprint,
				ticksPerSecond: 60,
				simulatedTicks: ticks,
				tickLimit: maxTicks,
				markerChecks,
				jumpRiseTiles: rise,
				nominalLevelJumpTiles: equalHeightRange,
				method: "Sampled walking, jumps and released direction using the platformer simulation. Exit crossings end a room sample. Tile coordinates are zero-based. Direct-transfer estimates allow alternate routes and do not prove scene-wide unreachability."
			},
			reachedPlatforms: platforms.length - findings.filter(({ kind }) => kind === "platform").length,
			reachedTargets: [...markers.filter((marker) => visitedMarkers.has(marker)).map(({ id, kind, x, y }) => ({
				id,
				kind,
				x,
				y
			})), ...scene.exits.filter((exit) => visitedExits.has(exit)).map(({ id, x, y }) => ({
				id,
				kind: "exit",
				x,
				y
			}))],
			findings,
			transfers
		};
	}
	// web/src/world-checks.ts
	function worldChecks(project) {
		const findings = [];
		const start = startingScene(project);
		if (!start) return findings;
		const byId = new Map(project.scenes.map((s) => [s.id, s]));
		const reached = /* @__PURE__ */ new Set([start.id]);
		for (const id of reached) {
			const source = byId.get(id);
			if (!source || !supportsTraversal(source)) continue;
			for (const exit of source.exits) {
				const target = byId.get(exit.destination.sceneId);
				if (target && supportsTraversal(target)) reached.add(target.id);
			}
		}
		for (const s of project.scenes) {
			var _s$options;
			if (!reached.has(s.id) && !((_s$options = s.options) === null || _s$options === void 0 ? void 0 : _s$options.isolated)) findings.push({
				sceneId: s.id,
				message: `${s.name} is unreachable from ${start.name}.`
			});
			if (!s.entrances.length || s.blockout.profile === "logo") continue;
			const cellAt = s.blockout.profile === "platformer" ? resolvePlatformerCollision(s.width, s.height, s.blockout.terrain, s.blockout.collisionOverrides).cellAt : resolveTopDownCollision(s.width, s.height, s.blockout.terrain, s.actors, s.blockout.collisionOverrides);
			for (const e of s.entrances) try {
				var _project$settings;
				playtestSpawn(s.blockout, cellAt, e, s.width, s.height, (_project$settings = project.settings) === null || _project$settings === void 0 ? void 0 : _project$settings.footprint);
			} catch (error) {
				findings.push({
					sceneId: s.id,
					entranceId: e.id,
					message: `${s.name} · ${error.message}`
				});
			}
		}
		return findings;
	}
	// web/src/gbc-diagnostics.ts
	function gbcCameraBounds(scene) {
		return {
			x: Math.max(0, scene.width - gbcViewportTiles.width) * 8,
			y: Math.max(0, scene.height - gbcViewportTiles.height) * 8
		};
	}
	function estimateGbcSprites(actors, origin) {
		const width = gbcViewportTiles.width * 8;
		const height = gbcViewportTiles.height * 8;
		const rows = new Int32Array(height + 1);
		let onscreen = 0;
		const visible = [];
		for (const actor of actors) {
			const left = Math.max(0, Math.floor((origin.x - actor.x) / 8));
			const right = Math.min(Math.ceil(actor.width / 8), Math.ceil((origin.x + width - actor.x) / 8));
			const top = Math.max(0, Math.floor((origin.y - actor.y) / 8));
			const bottom = Math.min(Math.ceil(actor.height / 8), Math.ceil((origin.y + height - actor.y) / 8));
			if (left >= right || top >= bottom) continue;
			const columns = right - left;
			onscreen += columns * (bottom - top);
			const start = Math.max(0, actor.y + top * 8 - origin.y);
			const end = Math.min(height, actor.y + bottom * 8 - origin.y);
			rows[start] += columns;
			rows[end] -= columns;
			visible.push({
				actor,
				start,
				end
			});
		}
		let current = 0;
		let peak = 0;
		let scanline = 0;
		for (const [row, change] of rows.entries()) {
			current += change;
			if (current > peak) {
				peak = current;
				scanline = row;
			}
		}
		const contributors = visible.filter(({ start, end }) => start <= scanline && scanline < end).map(({ actor }) => actor);
		return {
			onscreen,
			peak,
			scanline,
			contributors
		};
	}
	// web/src/mcp-runtime.ts
	function run(raw, options) {
		var _options$routeId, _options$entranceId, _project$settings, _options$inputs;
		const { project, revision } = decode(raw);
		if (options.operation === "playtest-route") return runSavedPlaytestRoute({
			project,
			revision
		}, (_options$routeId = options.routeId) !== null && _options$routeId !== void 0 ? _options$routeId : "");
		const scene = options.sceneId ? project.scenes.find((s) => s.id === options.sceneId) : startingScene(project);
		if (options.sceneId && !scene) throw Error("Unknown scene ID.");
		if (options.operation === "collision") {
			if (!scene || scene.blockout.profile === "logo") throw Error("Logo scenes have no Play collision grid.");
			const { width, height, actors, blockout } = scene;
			const { profile, terrain, collisionOverrides } = blockout;
			const cellAt = profile === "platformer" ? resolvePlatformerCollision(width, height, terrain, collisionOverrides).cellAt : resolveTopDownCollision(width, height, terrain, actors, collisionOverrides);
			const rows = [];
			for (let y = 0; y < height; y++) {
				let row = "";
				for (let x = 0; x < width; x++) {
					const cell = cellAt(x, y);
					row += (cell === null || cell === void 0 ? void 0 : cell.blocked) ? "#" : isLandingOnly(cell) ? "=" : ".";
				}
				rows.push(row);
			}
			return { rows };
		}
		if (options.operation === "diagnostics") {
			var _options$camera;
			const origin = (_options$camera = options.camera) !== null && _options$camera !== void 0 ? _options$camera : {
				x: 0,
				y: 0
			};
			if (scene) {
				const bounds = gbcCameraBounds(scene);
				if (origin.x < 0 || origin.y < 0 || origin.x > bounds.x || origin.y > bounds.y) throw Error("GBC camera is outside the scene.");
			}
			return {
				revision,
				findings: worldChecks(project),
				sceneId: scene === null || scene === void 0 ? void 0 : scene.id,
				reachability: scene && platformerReachability(scene, project.settings, options.entranceId),
				sprites: scene && estimateGbcSprites(scene.actors, origin)
			};
		}
		if (!scene) throw Error("Create a scene to play the World.");
		const game = startPlaytest(capturePlaytest(scene, (id) => {
			const target = project.scenes.find((s) => s.id === id);
			if (!target) throw Error("Unknown destination.");
			return target;
		}, (_options$entranceId = options.entranceId) !== null && _options$entranceId !== void 0 ? _options$entranceId : options.sceneId ? void 0 : (_project$settings = project.settings) === null || _project$settings === void 0 || (_project$settings = _project$settings.start) === null || _project$settings === void 0 ? void 0 : _project$settings.entranceId, project.settings));
		game.startRecording();
		const events = [];
		let total = 0;
		for (const span of (_options$inputs = options.inputs) !== null && _options$inputs !== void 0 ? _options$inputs : []) {
			for (const direction of [span.direction, span.secondary]) if (direction !== void 0 && ![
				"left",
				"right",
				"up",
				"down"
			].includes(direction)) throw Error("Unknown movement direction.");
			total += span.ticks;
			if (!Number.isSafeInteger(span.ticks) || span.ticks < 1 || total > 36e3) throw Error("Use positive spans totaling at most 36000 ticks.");
			for (let i = 0; i < span.ticks; i++) {
				const event = game.step(span);
				if ((event === null || event === void 0 ? void 0 : event.kind) === "arrival") {
					const { kind, message, sourceName, exitName, entranceName } = event;
					events.push({
						tick: game.ticks,
						kind,
						message,
						sourceName,
						exitName,
						entranceName
					});
				} else if (event) events.push({
					tick: game.ticks,
					...event
				});
			}
		}
		const recording = game.stopRecording();
		if (options.replay && recording) {
			var _game$replayTicks;
			game.startReplay(recording);
			for (let i = 0; i < ((_game$replayTicks = game.replayTicks) !== null && _game$replayTicks !== void 0 ? _game$replayTicks : 0); i++) game.step();
		}
		return {
			revision,
			sceneId: game.scene.id,
			player: game.player,
			camera: game.camera,
			profile: game.profile,
			ticks: game.ticks,
			events,
			recording
		};
	}
	exports.run = run;
	return exports;
})({});
