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
	Change   string `json:"change"`
	last     decisionResult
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
	ready chan string
	done  chan struct{}
}

func liveWrite[T any](ctx context.Context, l *Live, path string, apply func() (T, error)) (result T, err error) {
	if l == nil {
		return apply()
	}
	l.mu.Lock()
	p := l.entry(path)
	if p.pending != nil {
		l.mu.Unlock()
		return result, errors.New("another live edit is in progress")
	}
	w := &desktopWrite{ready: make(chan string, 1), done: make(chan struct{})}
	p.pending, p.WriteID = w, rand.Text()
	l.mu.Unlock()
	defer func() {
		l.mu.Lock()
		p.pending, p.WriteID = nil, ""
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
		if blocker != "" {
			if blocker != "busy" {
				return result, errors.New(blocker)
			}
			return result, errors.New("desktop has unsaved changes or an edit in progress; finish or save the human edit and inspect the scene again")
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
	if err != nil || revision == "" {
		return
	}

	l.mu.Lock()
	defer l.mu.Unlock()
	if p.Proposal != candidate {
		return
	}
	candidate.checkedFile = info
	if revision != candidate.Revision {
		p.invalidatePreview()
	}
}

func (p *liveProject) invalidatePreview() {
	if !p.Proposal.Stale {
		p.Proposal.Stale = true
		p.Change = rand.Text()
	}
}

var errDesktopReview = errors.New("use review_proposal in chat with the displayed proposalId")

type decisionResult struct {
	ID       string `json:"proposalId"`
	Decision string `json:"decision"`
	Revision string `json:"revision"`
}

func (l *Live) decide(path, id, action string, fromDesktop bool) (decisionResult, error) {
	l.mu.Lock()
	defer l.mu.Unlock()
	return l.decideLocked(path, id, action, fromDesktop)
}
func (l *Live) decideLocked(path, id, action string, fromDesktop bool) (decisionResult, error) {
	p := l.projects[path]
	if p != nil && id != "" && p.last.ID == id && p.last.Decision == action {
		return p.last, nil
	}
	if p == nil || p.Proposal == nil || p.Proposal.ID != id {
		return decisionResult{}, errors.New("proposal changed. Review the current preview")
	}
	proposal := p.Proposal
	revision := proposal.Revision
	switch action {
	case "seen":
		if !fromDesktop {
			return decisionResult{}, errDesktopReview
		}
		proposal.seen = true
		return decisionResult{}, nil
	case "accept":
		if proposal.Stale {
			return decisionResult{}, project.ErrStaleRevision
		}
		if fromDesktop && proposal.Kind != "Blockout" {
			return decisionResult{}, errDesktopReview
		}
		if !fromDesktop && !proposal.seen {
			return decisionResult{}, errors.New("open the matching project and wait for the desktop preview")
		}
		var err error
		revision, err = proposal.apply()
		if err != nil {
			if errors.Is(err, project.ErrStaleRevision) {
				p.invalidatePreview()
			}
			return decisionResult{}, err
		}
		p.Change = rand.Text()
	case "dismiss":
	default:
		return decisionResult{}, fmt.Errorf("unknown review decision %q", action)
	}
	p.Proposal = nil
	p.last = decisionResult{id, action, revision}
	return p.last, nil
}

type decisionInput struct {
	project.OpenInput
	ProposalID string `json:"proposalId"`
	Decision   string `json:"decision" jsonschema:"accept or dismiss"`
}

func (l *Live) addReviewTool(server *mcp.Server) {
	addTool(server, &mcp.Tool{Name: "review_proposal", Description: "Accept or dismiss the exact desktop preview by proposalId. Acceptance rechecks its base revision."}, func(ctx context.Context, _ *mcp.CallToolRequest, in decisionInput) (*mcp.CallToolResult, decisionResult, error) {
		saved, err := project.Open(in.OpenInput)
		if err != nil {
			return nil, decisionResult{}, err
		}
		decide := func() (decisionResult, error) { return l.decide(saved.Path, in.ProposalID, in.Decision, false) }
		l.mu.Lock()
		p := l.projects[saved.Path]
		current := p != nil && p.Proposal != nil && p.Proposal.ID == in.ProposalID
		if current && in.Decision == "accept" && saved.Revision != p.Proposal.Revision {
			p.invalidatePreview()
			l.mu.Unlock()
			return nil, decisionResult{}, project.ErrStaleRevision
		}
		guard := in.Decision == "accept" && current && p.Proposal.seen
		if !guard {
			result, err := l.decideLocked(saved.Path, in.ProposalID, in.Decision, false)
			l.mu.Unlock()
			return nil, result, err
		}
		l.mu.Unlock()
		result, err := liveWrite(ctx, l, saved.Path, decide)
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
		version := l.openID + "/"
		if p != nil {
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
			Version string          `json:"version"`
			URL     string          `json:"url"`
			Path    string          `json:"path"`
			Name    string          `json:"name"`
			OpenID  string          `json:"openId"`
			Project *liveProject    `json:"project"`
			Command *desktopCommand `json:"command,omitempty"`
		}{version, l.openURL, l.openPath, l.openName, l.openID, p, command})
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
		if state == "clean" {
			state = ""
		} else if state == "" {
			state = "busy"
		}
		select {
		case pending.ready <- state:
		default:
		}
		l.mu.Unlock()
		<-pending.done
		w.WriteHeader(http.StatusNoContent)
	})
	mux.HandleFunc("POST /desktop/live/{slug}/{id}/save-blockout", func(w http.ResponseWriter, r *http.Request) {
		path, ok := resolve(r.PathValue("slug"))
		if !ok {
			http.NotFound(w, r)
			return
		}
		if _, err := l.decide(path, r.PathValue("id"), "accept", true); err != nil {
			http.Error(w, err.Error(), http.StatusConflict)
			return
		}
		w.WriteHeader(http.StatusNoContent)
	})
	mux.HandleFunc("POST /desktop/live/{slug}/{id}/seen", func(w http.ResponseWriter, r *http.Request) {
		path, ok := resolve(r.PathValue("slug"))
		if !ok {
			http.NotFound(w, r)
			return
		}
		if _, err := l.decide(path, r.PathValue("id"), "seen", true); err != nil {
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
