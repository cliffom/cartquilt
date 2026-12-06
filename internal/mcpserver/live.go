package mcpserver

import (
	"context"
	"crypto/rand"
	"encoding/json"
	"errors"
	"fmt"
	"net/http"
	"sync"

	"cartquilt/internal/project"

	"github.com/modelcontextprotocol/go-sdk/mcp"
)

// Live belongs to one desktop host. Paths are canonical manifest paths supplied by the loader.
type Live struct {
	mu                                  sync.Mutex
	register                            func(project.Saved) string
	openURL, openID, openPath, openName string
	projects                            map[string]*liveProject
}
type liveProject struct {
	Change   string `json:"change"`
	last     decisionResult
	Proposal *proposal `json:"proposal,omitempty"`
}
type proposal struct {
	ID        string `json:"id"`
	Kind      string `json:"kind"`
	Revision  string `json:"revision"`
	Candidate any    `json:"candidate"`
	Stale     bool   `json:"stale,omitempty"`
	seen      bool
	apply     func() (string, error)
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
func (l *Live) changed(path string, err error) {
	if l == nil || err != nil {
		return
	}
	l.mu.Lock()
	defer l.mu.Unlock()
	l.entry(path).Change = rand.Text()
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

var errDesktopReview = errors.New("accept the preview in the desktop window or call review_proposal with its proposalId")

type decisionResult struct {
	ID       string `json:"proposalId"`
	Decision string `json:"decision"`
	Revision string `json:"revision"`
}

func (l *Live) decide(path, id, action string, fromDesktop bool) (decisionResult, error) {
	l.mu.Lock()
	defer l.mu.Unlock()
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
		if !fromDesktop && !proposal.seen {
			return decisionResult{}, errors.New("open the matching project and wait for the desktop preview")
		}
		var err error
		revision, err = proposal.apply()
		if err != nil {
			if errors.Is(err, project.ErrStaleRevision) {
				proposal.Stale = true
				p.Change = rand.Text()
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
	addTool(server, &mcp.Tool{Name: "review_proposal", Description: "Accept or dismiss the exact desktop preview by proposalId. Acceptance rechecks its base revision."}, func(_ context.Context, _ *mcp.CallToolRequest, in decisionInput) (*mcp.CallToolResult, decisionResult, error) {
		saved, err := project.Open(in.OpenInput)
		if err != nil {
			return nil, decisionResult{}, err
		}
		result, err := l.decide(saved.Path, in.ProposalID, in.Decision, false)
		return nil, result, err
	})
}

// Handler is mounted behind the desktop origin and request-header checks.
func (l *Live) Handler(resolve func(string) (string, bool)) http.Handler {
	mux := http.NewServeMux()
	mux.HandleFunc("GET /desktop/live", func(w http.ResponseWriter, r *http.Request) {
		l.mu.Lock()
		defer l.mu.Unlock()
		path, _ := resolve(r.URL.Query().Get("slug"))
		w.Header().Set("Cache-Control", "no-store")
		p := l.projects[path]
		version := l.openID + "/"
		if p != nil {
			version += p.Change
			if p.Proposal != nil {
				version += p.Proposal.ID
			}
		}
		if r.URL.Query().Get("version") == version {
			w.WriteHeader(http.StatusNoContent)
			return
		}
		w.Header().Set("Content-Type", "application/json")
		json.NewEncoder(w).Encode(struct {
			Version string       `json:"version"`
			URL     string       `json:"url"`
			Path    string       `json:"path"`
			Name    string       `json:"name"`
			OpenID  string       `json:"openId"`
			Project *liveProject `json:"project"`
		}{version, l.openURL, l.openPath, l.openName, l.openID, p})
	})
	mux.HandleFunc("POST /desktop/live/{slug}/{id}/{decision}", func(w http.ResponseWriter, r *http.Request) {
		path, ok := resolve(r.PathValue("slug"))
		if !ok {
			http.NotFound(w, r)
			return
		}
		if _, err := l.decide(path, r.PathValue("id"), r.PathValue("decision"), true); err != nil {
			http.Error(w, err.Error(), 409)
			return
		}
		w.WriteHeader(204)
	})
	return mux
}
