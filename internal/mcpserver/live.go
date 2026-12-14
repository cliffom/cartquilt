package mcpserver

import (
	"context"
	"crypto/rand"
	"encoding/json"
	"errors"
	"fmt"
	"net/http"
	"os"
	"sync"
	"time"

	"cartquilt/internal/project"

	"github.com/modelcontextprotocol/go-sdk/mcp"
)

// Live belongs to one desktop host. Paths are canonical manifest paths supplied by the loader.
type Live struct {
	mu                                  sync.Mutex
	register                            func(project.Saved) string
	openURL, openID, openPath, openName string
	projects                            map[string]*liveProject
	command                             *activeCommand
	capture                             func(context.Context, DesktopBounds) ([]byte, error)
}
type liveProject struct {
	WriteID  string `json:"writeId,omitempty"`
	pending  *desktopWrite
	Change   string          `json:"change"`
	Last     *decisionResult `json:"lastDecision,omitempty"`
	ReviewID string          `json:"reviewId,omitempty"`
	receipts []decisionResult
	Proposal *proposal `json:"proposal,omitempty"`
}
type proposal struct {
	ID          string `json:"id"`
	Kind        string `json:"kind"`
	Revision    string `json:"revision"`
	Candidate   any    `json:"candidate"`
	Stale       bool   `json:"stale,omitempty"`
	checkedFile os.FileInfo
	seen        bool
	apply       func() (string, error)
}

func NewLive(register func(project.Saved) string) *Live {
	return &Live{register: register, projects: make(map[string]*liveProject)}
}
func (l *Live) entry(path string) *liveProject {
	p := l.projects[path]
	if p == nil {
		p = &liveProject{}
		l.projects[path] = p
	}
	return p
}
func (l *Live) opened(saved project.Saved, err error) {
	if l == nil || err != nil {
		return
	}
	l.mu.Lock()
	defer l.mu.Unlock()
	l.openURL = l.register(saved)
	l.openPath, l.openName = saved.Path, saved.Project.Name
	l.openID = rand.Text()
	l.entry(saved.Path).Change = l.openID
}

// The active editor makes a fresh draft check and holds input until the write finishes.
type desktopWrite struct {
	ready chan error
	done  chan struct{}
}

func liveWrite[T any](ctx context.Context, l *Live, path string, apply func() (T, error)) (result T, err error) {
	return guardedWrite(ctx, l, path, "", apply)
}

// A decision needs a fresh display check in the same input hold as the draft check.
func guardedWrite[T any](ctx context.Context, l *Live, path, reviewID string, apply func() (T, error)) (result T, err error) {
	if l == nil {
		return apply()
	}
	l.mu.Lock()
	p := l.entry(path)
	if p.pending != nil {
		l.mu.Unlock()
		return result, errors.New("another live edit is in progress")
	}
	w := &desktopWrite{ready: make(chan error, 1), done: make(chan struct{})}
	p.pending, p.WriteID, p.ReviewID = w, rand.Text(), reviewID
	l.mu.Unlock()
	defer func() {
		l.mu.Lock()
		p.pending, p.WriteID, p.ReviewID = nil, "", ""
		if err == nil {
			p.Change = rand.Text()
		}
		close(w.done)
		l.mu.Unlock()
	}()
	timer := time.NewTimer(8 * time.Second)
	defer timer.Stop()
	select {
	case blocker := <-w.ready:
		if blocker != nil {
			return result, blocker
		}
		return apply()
	case <-ctx.Done():
		return result, ctx.Err()
	case <-timer.C:
		return result, errors.New("open the matching project in the desktop before saving")
	}
}
func (l *Live) preview(path, kind, revision string, candidate any, apply func() (string, error)) string {
	if l == nil {
		return ""
	}
	l.mu.Lock()
	defer l.mu.Unlock()
	p := l.entry(path)
	p.Change = rand.Text()
	p.Proposal = &proposal{ID: rand.Text(), Kind: kind, Revision: revision, Candidate: candidate, apply: apply}
	return p.Proposal.ID
}

// A headless save replaces the manifest without notifying this host. While a
// preview is open, validate its revision on the first poll and on file changes.
func (l *Live) checkPreview(path string) {
	l.mu.Lock()
	p := l.projects[path]
	if p == nil || p.Proposal == nil || p.Proposal.Stale {
		l.mu.Unlock()
		return
	}
	candidate := p.Proposal
	previous := candidate.checkedFile
	l.mu.Unlock()

	revision, info, err := project.ChangedManifestRevision(path, previous)
	if err == nil && revision == "" {
		return
	}

	l.mu.Lock()
	defer l.mu.Unlock()
	if p.Proposal != candidate {
		return
	}
	candidate.checkedFile = info
	if err != nil || revision != candidate.Revision {
		p.invalidatePreview()
	}
}

func (p *liveProject) invalidatePreview() {
	if !p.Proposal.Stale {
		p.Proposal.Stale = true
		p.Change = rand.Text()
	}
}

type decisionResult struct {
	ID       string `json:"proposalId"`
	Decision string `json:"decision"`
	Revision string `json:"revision"`
}

var errDesktopReview = errors.New("use review_proposal in chat with the displayed proposalId")
var errProposalChanged = errors.New("proposal changed. Review the current preview")
var errNotDisplayed = errors.New("open the matching project and wait for the desktop preview to be displayed; for Blockout or Terrain, use Inspect until all changed cells have been reviewed")

func (l *Live) acknowledge(path, id string) error {
	l.mu.Lock()
	defer l.mu.Unlock()
	p := l.projects[path]
	if p == nil || p.Proposal == nil || p.Proposal.ID != id || p.Proposal.Stale {
		return errProposalChanged
	}
	p.Proposal.seen = true
	return nil
}

// Review requests from either adapter use the same serialized decision and retry receipts.
// Never hold the mutex while waiting for the host to sample the displayed candidate.
func (l *Live) review(ctx context.Context, path, id, action string) (decisionResult, error) {
	l.mu.Lock()
	p := l.projects[path]
	if p != nil {
		for _, r := range p.receipts {
			if r.ID == id && r.Decision == action {
				l.mu.Unlock()
				return r, nil
			}
		}
	}
	if p == nil || p.Proposal == nil || p.Proposal.ID != id {
		l.mu.Unlock()
		return decisionResult{}, errProposalChanged
	}
	candidate := p.Proposal
	finish := func(revision string) decisionResult {
		result := decisionResult{id, action, revision}
		p.Proposal = nil
		p.Last = &result
		p.receipts = append(p.receipts, result)
		if len(p.receipts) > 32 {
			p.receipts = p.receipts[1:]
		}
		return result
	}
	switch action {
	case "dismiss":
		defer l.mu.Unlock()
		return finish(candidate.Revision), nil
	case "accept":
		if candidate.Stale {
			l.mu.Unlock()
			return decisionResult{}, project.ErrStaleRevision
		}
		if !candidate.seen {
			l.mu.Unlock()
			return decisionResult{}, errNotDisplayed
		}
	default:
		l.mu.Unlock()
		return decisionResult{}, fmt.Errorf("unknown review decision %q", action)
	}
	l.mu.Unlock()
	return guardedWrite(ctx, l, path, id, func() (decisionResult, error) {
		l.mu.Lock()
		defer l.mu.Unlock()
		if p.Proposal != candidate {
			return decisionResult{}, errProposalChanged
		}
		if candidate.Stale {
			return decisionResult{}, project.ErrStaleRevision
		}
		revision, err := candidate.apply()
		if err != nil {
			if errors.Is(err, project.ErrStaleRevision) {
				p.invalidatePreview()
			}
			return decisionResult{}, err
		}
		return finish(revision), nil
	})
}

type decisionInput struct {
	project.OpenInput
	ProposalID string `json:"proposalId"`
	Decision   string `json:"decision" jsonschema:"accept or dismiss"`
}

func (l *Live) addReviewTool(server *mcp.Server) {
	addTool(server, &mcp.Tool{Name: "review_proposal", Description: "Accept or dismiss the exact desktop preview by proposalId. For Blockout and Terrain use Inspect in the desktop preview to review all changed cells first. Acceptance requires the candidate still displayed on the matching desktop and rechecks its base revision. Only disjoint paint on an existing Artwork layer may remain unsaved during Blockout terrain approval. Retry the same decision and ID for the receipt."}, func(ctx context.Context, _ *mcp.CallToolRequest, in decisionInput) (*mcp.CallToolResult, decisionResult, error) {
		saved, err := project.Open(in.OpenInput)
		if err != nil {
			return nil, decisionResult{}, err
		}
		l.checkPreview(saved.Path)
		result, err := l.review(ctx, saved.Path, in.ProposalID, in.Decision)
		return nil, result, err
	})
}

// Handler is mounted behind the desktop origin and request-header checks.
func (l *Live) Handler(resolve func(string) (string, bool)) http.Handler {
	mux := http.NewServeMux()
	mux.HandleFunc("GET /desktop/live", func(w http.ResponseWriter, r *http.Request) {
		path, _ := resolve(r.URL.Query().Get("slug"))
		l.checkPreview(path)
		l.mu.Lock()
		defer l.mu.Unlock()
		w.Header().Set("Cache-Control", "no-store")
		p := l.projects[path]
		// A later decision can supersede Last between desktop polls.
		// Use only this project's existing bounded receipt cache.
		var reviewed *decisionResult
		version := l.openID + "/"
		if p != nil {
			if id := r.URL.Query().Get("presented"); id != "" {
				for i := range p.receipts {
					if p.receipts[i].ID == id {
						reviewed = &p.receipts[i]
						break
					}
				}
			}
			version += p.Change + p.WriteID
			if p.Proposal != nil {
				version += p.Proposal.ID
			}
		}
		var command *desktopCommand
		if l.command != nil {
			version += "/" + l.command.ID
			if l.command.path == "" || l.command.path == path {
				command = l.command.desktopCommand
			} else {
				select {
				case l.command.reply <- desktopReply{Error: "open the matching project in the desktop and retry"}:
				default:
				}
			}
		}
		if r.URL.Query().Get("version") == version {
			w.WriteHeader(http.StatusNoContent)
			return
		}
		w.Header().Set("Content-Type", "application/json")
		json.NewEncoder(w).Encode(struct {
			Version        string          `json:"version"`
			URL            string          `json:"url"`
			Path           string          `json:"path"`
			Name           string          `json:"name"`
			OpenID         string          `json:"openId"`
			Project        *liveProject    `json:"project"`
			Command        *desktopCommand `json:"command,omitempty"`
			ReviewDecision *decisionResult `json:"reviewDecision,omitempty"`
		}{version, l.openURL, l.openPath, l.openName, l.openID, p, command, reviewed})
	})
	mux.HandleFunc("POST /desktop/live/{slug}/{id}/write", func(w http.ResponseWriter, r *http.Request) {
		path, ok := resolve(r.PathValue("slug"))
		l.mu.Lock()
		p := l.projects[path]
		if !ok || p == nil || p.WriteID != r.PathValue("id") || p.pending == nil {
			l.mu.Unlock()
			http.Error(w, "write expired", http.StatusConflict)
			return
		}
		pending := p.pending
		state := r.URL.Query().Get("state")
		var blocker error
		switch state {
		case "independent":
			if p.ReviewID == "" || p.Proposal == nil || p.Proposal.ID != p.ReviewID || p.Proposal.Kind != "Blockout" {
				blocker = errProposalChanged
				break
			}
			fallthrough
		case "clean":
			if p.ReviewID != "" && r.URL.Query().Get("displayed") != p.ReviewID {
				blocker = errNotDisplayed
			}
		case "", "busy":
			blocker = errors.New("desktop has unsaved changes or an edit in progress; finish or save the human edit and inspect the scene again")
		default:
			blocker = errors.New(state)
		}
		select {
		case pending.ready <- blocker:
		default:
		}
		l.mu.Unlock()
		<-pending.done
		w.WriteHeader(http.StatusNoContent)
	})
	for _, action := range []string{"accept", "dismiss"} {
		mux.HandleFunc("POST /desktop/live/{slug}/{id}/"+action, func(w http.ResponseWriter, r *http.Request) {
			path, ok := resolve(r.PathValue("slug"))
			if !ok {
				http.NotFound(w, r)
				return
			}
			result, err := l.review(r.Context(), path, r.PathValue("id"), action)
			if err != nil {
				http.Error(w, err.Error(), http.StatusConflict)
				return
			}
			w.Header().Set("Content-Type", "application/json")
			json.NewEncoder(w).Encode(result)
		})
	}
	mux.HandleFunc("POST /desktop/live/{slug}/{id}/seen", func(w http.ResponseWriter, r *http.Request) {
		path, ok := resolve(r.PathValue("slug"))
		if !ok {
			http.NotFound(w, r)
			return
		}
		if err := l.acknowledge(path, r.PathValue("id")); err != nil {
			http.Error(w, err.Error(), 409)
			return
		}
		w.WriteHeader(204)
	})
	mux.HandleFunc("POST /desktop/live/command/{id}", func(w http.ResponseWriter, r *http.Request) {
		path, _ := resolve(r.URL.Query().Get("slug"))
		l.acknowledgeCommand(w, r, path)
	})
	return mux
}
