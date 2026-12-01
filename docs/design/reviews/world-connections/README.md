# World map and connection review

The captures use temporary copies of Lockkeeper’s Crossing on the production Go service. The baseline is draft PR #23 at `3ae3cac`. Both builds use Fit world before capture. The connected comparison adds the same Pump House and 64 × 18 tile Spillway, with Sluice Walk → Pump House → Spillway and a return exit from Spillway to Pump House.

| View | 1440 × 900 before | 1440 × 900 after | 1024 × 768 before | 1024 × 768 after |
| --- | --- | --- | --- | --- |
| Sluice Walk | [Before](before-world-1440x900.png) | [After](after-world-1440x900.png) | [Before](before-world-1024x768.png) | [After](after-world-1024x768.png) |
| New scene | [Before](before-dialog-1440x900.png) | [After](after-dialog-1440x900.png) | [Before](before-dialog-1024x768.png) | [After](after-dialog-1024x768.png) |
| Connected world | [Before](before-connected-1440x900.png) | [After](after-connected-1440x900.png) | [Before](before-connected-1024x768.png) | [After](after-connected-1024x768.png) |

The sidebar opens **New scene**. The Exits action opens **New destination scene** and names the source. The new destination prompts for its entrance and continues directly to the source scene’s exit form.

[Destination dialog at 1440 × 900](after-destination-1440x900.png) · [Destination dialog at 1024 × 768](after-destination-1024x768.png)

[World at 390 px](after-world-390x844.png) · [New scene at 390 px](after-dialog-390x844.png) · [Destination dialog at 390 px](after-destination-390x844.png) · [Create and follow the first connection](connect.mp4)

The Chromium workflow verifies Enter to create, card selection and reveal at the current zoom, a named destination entrance, exit persistence by ID, following the exit, and camera and selection restoration after returning from Scene. The destination flow verifies Escape returns focus to Create destination scene. The narrow test verifies focus, dialog width, live pixel dimensions, rejected-save recovery, and Escape returning focus to the sidebar’s New scene button. The capture also checks the rendered preview aspect ratios for Sluice Walk and Spillway.

## Scene placement

Drag a card to arrange the map. For keyboard placement, choose **Move on map** from Scene actions. The arrow keys preview placement, Enter saves once, and Escape restores the starting position. The service-backed test reopens the project after both drag and keyboard placement and checks that the connection records and unrelated scene data are intact.

[Keyboard move mode at 1024 × 768](after-move-mode-1024x768.png) · [Keyboard move mode at 390 px](after-move-mode-390x844.png)

[World toolbar and Scene actions at 1024 × 768](after-controls-1024x768.png) shows the Fit tooltip, the compact Open control, the scene actions popover, and Switch project in the shared header.

## Empty worlds and new card placement

Create first scene is centered in the empty map. After saving, the map reveals and focuses the new card. New rooms are placed in visible free space near the selection when possible, or near the center of the current view when no anchor is visible. The placement is saved with the scene.

[Empty map at 1024 × 768](empty-1024x768.png) · [Empty map at 390 px](empty-390x844.png) · [Pump House placed beside Sluice Walk](adjacent-new-scene-1440x900.png)
