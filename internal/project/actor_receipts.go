package project

import (
	"crypto/sha256"
	"encoding/json"
	"errors"
	"fmt"
	"os"
	"path/filepath"
	"reflect"
	"slices"
)

// ActorReceipt describes a committed difference. Only the private cache has
// the opaque records required to reverse it. A project cannot claim an origin.
type ActorReceipt struct {
	ID           string        `json:"id"`
	SceneID      string        `json:"sceneId"`
	Origin       string        `json:"origin"`
	Operation    string        `json:"operation"`
	BaseRevision string        `json:"baseRevision"`
	Revision     string        `json:"revision"`
	Effects      []ActorEffect `json:"effects"`
	Reverts      string        `json:"reverts,omitempty"`
	Blocked      string        `json:"blocked,omitempty"`
}
type ActorEffect struct {
	ActorID string `json:"actorId"`
	Before  *Actor `json:"before,omitempty"`
	After   *Actor `json:"after,omitempty"`
}
type RevertActorInput struct {
	BaseRevision string `json:"baseRevision"`
	SceneID      string `json:"sceneId"`
	ReceiptID    string `json:"receiptId"`
}

type actorCommit struct {
	ActorReceipt
	Inverse []ActorChange
}
type actorLog struct {
	Revision string
	Identity [2]uint64
	Commits  []actorCommit
}

const maxActorCommits = 8

func actorLogPath(path, projectID string) string {
	root, err := os.UserCacheDir()
	if err != nil {
		return ""
	}
	key := sha256.Sum256([]byte(path + "\x00" + projectID))
	return filepath.Join(root, "Cartquilt", "actor-changes", fmt.Sprintf("%x.json", key))
}

func readActorLog(path string, saved Snapshot) actorLog {
	data, err := os.ReadFile(actorLogPath(path, saved.Project.ID))
	if err != nil {
		return actorLog{}
	}
	var logs []actorLog
	if json.Unmarshal(data, &logs) != nil {
		return actorLog{}
	}
	state, err := statManifest(path)
	if err != nil {
		return actorLog{}
	}
	for _, log := range logs {
		if log.matches(saved.Revision, state.identity) {
			return log
		}
	}
	return actorLog{}
}

func (log actorLog) matches(revision string, identity [2]uint64) bool {
	return identity != [2]uint64{} && log.Revision == revision && log.Identity == identity
}

// Room bounds can change without touching any actor. Unlike an overlapping
// actor edit, a temporary shrink need not invalidate a receipt permanently.
func (c actorCommit) inverseBoundsProblem(p Project) string {
	index := sceneIndex(p, c.SceneID)
	if index < 0 {
		return "The original scene is unavailable."
	}
	for _, effect := range c.Effects {
		// Moves and removals need room for the original sprite. Undoing
		// an insertion removes the sprite and needs no space.
		if a := effect.Before; a != nil && !spriteFits(p.Scenes[index], a.Point, a.Width, a.Height) {
			return "The original sprite would not fit in this room."
		}
	}
	return ""
}

func (log actorLog) public(p Project) []ActorReceipt {
	if len(log.Commits) == 0 {
		return nil
	}
	result := make([]ActorReceipt, 0, len(log.Commits))
	for _, entry := range log.Commits {
		receipt := entry.ActorReceipt
		if receipt.Blocked == "" {
			receipt.Blocked = entry.inverseBoundsProblem(p)
		}
		result = append(result, receipt)
	}
	return result
}

// WithActorReceipts decorates a validated saved snapshot for a reader or retry.
// Never import provenance from JSON supplied by a project.
func WithActorReceipts(path string, saved Snapshot) Snapshot {
	if resolved, err := canonicalPath(path); err == nil {
		saved.ActorReceipts = readActorLog(resolved, saved).public(saved.Project)
	}
	return saved
}

func sceneActors(p Project, id string) []Actor {
	for _, scene := range p.Scenes {
		if scene.ID == id {
			return scene.Actors
		}
	}
	return nil
}

func actorEffects(before, after []Actor) []ActorEffect {
	previous := make(map[string]*Actor, len(before))
	for i := range before {
		previous[before[i].ID] = &before[i]
	}
	var effects []ActorEffect
	for i := range after {
		id := after[i].ID
		if !reflect.DeepEqual(previous[id], &after[i]) {
			effects = append(effects, ActorEffect{id, previous[id], &after[i]})
		}
		delete(previous, id)
	}
	for i := range before {
		if a := previous[before[i].ID]; a != nil {
			effects = append(effects, ActorEffect{a.ID, a, nil})
		}
	}
	return effects
}

func (c actorCommit) conflict(before, after Project) string {
	old, now := sceneActors(before, c.SceneID), sceneActors(after, c.SceneID)
	if now == nil {
		return "The original scene is unavailable."
	}
	byID := make(map[string]*Actor, len(now))
	for i := range now {
		byID[now[i].ID] = &now[i]
	}
	for _, effect := range c.Effects {
		if !reflect.DeepEqual(byID[effect.ActorID], effect.After) {
			return "A sprite changed since this edit."
		}
	}
	// Restores use positions in the original array. Never guess an insertion
	// point after a change to the surviving actors' order.
	if slices.ContainsFunc(c.Inverse, func(a ActorChange) bool { return a.Op == "restore" }) && !slices.EqualFunc(old, now, func(a, b Actor) bool { return a.ID == b.ID }) {
		return "The sprite draw order changed."
	}
	return ""
}

// Stage the log while holding the manifest lock. Keep the prior generation
// readable until the atomic rename publishes the new manifest. Failed writes
// and copied projects cannot acquire a receipt for a different file.
func stageActorLog(path, temp string, current, next Snapshot, entry *actorCommit) ([]ActorReceipt, error) {
	old := readActorLog(path, current)
	if len(old.Commits) == 0 && entry == nil {
		return nil, nil
	}
	updated := actorLog{Revision: next.Revision}
	if entry != nil {
		entry.Effects = actorEffects(sceneActors(current.Project, entry.SceneID), sceneActors(next.Project, entry.SceneID))
		if len(entry.Effects) > 0 {
			entry.ID, entry.BaseRevision, entry.Revision = newObjectID("change"), current.Revision, next.Revision
			if len(entry.Inverse) == 0 {
				entry.Blocked = "Only sprite batches have a guarded inverse."
			}
			updated.Commits = append(updated.Commits, *entry)
		}
	}
	for _, previous := range old.Commits {
		if len(updated.Commits) == maxActorCommits {
			break
		}
		if previous.Blocked == "" {
			if entry != nil && entry.Reverts == previous.ID {
				previous.Blocked = "Already reverted."
			} else {
				previous.Blocked = previous.conflict(current.Project, next.Project)
			}
		}
		updated.Commits = append(updated.Commits, previous)
	}
	if len(updated.Commits) == 0 {
		return nil, nil
	}
	name := actorLogPath(path, current.Project.ID)
	if name == "" {
		return nil, errors.New("actor change cache unavailable")
	}
	state, err := statManifest(temp)
	if err != nil {
		return nil, err
	}
	if state.identity == [2]uint64{} {
		return nil, errors.New("manifest identity unavailable")
	}
	updated.Identity = state.identity
	dir := filepath.Dir(name)
	if err := os.MkdirAll(dir, privateFolderMode); err != nil {
		return nil, err
	}
	data, err := json.Marshal([]actorLog{updated, old})
	if err != nil {
		return nil, err
	}
	candidate, err := writeCandidate(dir, data, privateFileMode)
	if err != nil {
		return nil, err
	}
	defer os.Remove(candidate)
	if err := os.Rename(candidate, name); err != nil {
		return nil, err
	}
	return updated.public(next.Project), nil
}

// ApplyAgentSceneAction identifies the adapter at the call site, never through client input.
func ApplyAgentSceneAction(path, id string, input SceneActionInput, live bool) (SceneResult, error) {
	if edit := input.Artwork; input.Action == "artwork" && edit != nil {
		switch edit.Op {
		case "edit-actors", "move-actor", "edit-actor", "place-sprite", "remove-actor", "restore-actor":
			copy := *edit
			copy.commit = &actorCommit{ActorReceipt: ActorReceipt{Origin: AgentOrigin(live), Operation: edit.Op, SceneID: id}}
			input.Artwork = &copy
		}
	}
	return ApplySceneAction(path, id, input)
}

func AgentOrigin(live bool) string {
	if live {
		return "Live MCP"
	}
	return "MCP"
}

// RevertActorChange binds one inverse to a saved commit. An identical retry
// retrieves its receipt even after an independent write advanced the file.
func RevertActorChange(path string, in RevertActorInput, origin string) (SceneResult, error) {
	saved, err := OpenPath(path)
	if err != nil {
		return SceneResult{}, err
	}
	if !idPattern.MatchString(in.ReceiptID) || !idPattern.MatchString(in.SceneID) || in.BaseRevision == "" {
		return SceneResult{}, artworkError("provide the receipt ID, scene and saved revision")
	}
	log := readActorLog(saved.Path, saved.Snapshot)
	for _, entry := range log.Commits {
		if entry.SceneID == in.SceneID && entry.Reverts == in.ReceiptID && entry.BaseRevision == in.BaseRevision {
			saved.ActorReceipts = log.public(saved.Project)
			return SceneResult{Snapshot: saved.Snapshot, SceneID: in.SceneID, ActorHistoryReplayed: true, ActorBatchUndo: entry.Inverse}, nil
		}
	}
	if saved.Revision != in.BaseRevision {
		return SceneResult{}, ErrStaleRevision
	}
	for _, entry := range log.Commits {
		if entry.SceneID != in.SceneID || entry.ID != in.ReceiptID {
			continue
		}
		if entry.Blocked != "" || len(entry.Inverse) == 0 {
			return SceneResult{}, ErrActorBatchChanged
		}
		if problem := entry.inverseBoundsProblem(saved.Project); problem != "" {
			return SceneResult{}, artworkError(problem)
		}
		commit := &actorCommit{ActorReceipt: ActorReceipt{Origin: origin, SceneID: in.SceneID, Operation: "revert", Reverts: entry.ID}}
		return applyArtwork(saved.Path, in.SceneID, in.BaseRevision, ArtworkEdit{Op: "edit-actors", ActorChanges: entry.Inverse, commit: commit, advanceRevision: true})
	}
	return SceneResult{}, artworkError("this sprite receipt is unavailable for the current project")
}
