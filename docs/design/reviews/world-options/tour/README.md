# PR #107 screenshot tour

These annotated captures show the running Cartquilt editor on the milestone branch. Threadvale illustrates the inspector change. Lockkeeper’s Crossing supplies the named rooms, entrances, profiles and presets in the remaining examples. The phone capture uses a 390 × 844 viewport.

[Inspector](#inspector) · [World defaults and play](#world-defaults-and-play) · [Scene overrides and profiles](#scene-overrides-and-profiles) · [Room creation](#room-creation) · [Navigation and connections](#navigation-and-connections)

## Inspector

![The World map toolbar groups the World settings gear and Play World triangle after the zoom controls. The inspector switches between World overview and the selected scene’s settings and connections.](inspector.png)

## World defaults and play

![World defaults set Sluice Walk and West landing as the start, assign shared movement and camera profiles, and set the player's collision footprint.](world-defaults.png)

![At phone width Play World opens Sluice Walk at West landing facing left, with the direction pad, face buttons and Start visible.](play-world.png)

## Scene overrides and profiles

![Pump House uses Low gravity and the Interior camera, with camera bounds specified in tiles.](scene-overrides.png)

![Movement profiles expose air control, maximum fall speed, jump height and time to apex. The example jump rises four tiles in 0.32 seconds.](movement.png)

![The Canal follow camera profile uses scrolling follow mode, a 16 by 8 pixel dead zone and clamping at the scene edges.](cameras.png)

## Room creation

![The Cabin preset starts new scenes at 12 by 10 tiles with Low gravity movement and Floor and Lights artwork layers.](presets.png)

## Navigation and connections

![World overview groups region and floor filters, map display options, traversal findings and the World connection list.](world-view.png)

![A directed exit targets Pump House's Dock, overrides facing and carries velocity. Its return route leads to West landing.](exits.png)

![The arrow next to Play in the Scene desk offers Dock as a starting entrance for a single run.](scene-play.png)
