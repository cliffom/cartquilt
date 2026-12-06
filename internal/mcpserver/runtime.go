package mcpserver

import (
	"context"
	_ "embed"
	"encoding/json"
	"fmt"
	"sync"

	"cartquilt/internal/project"

	"github.com/dop251/goja"
	"github.com/modelcontextprotocol/go-sdk/mcp"
)

//go:embed runtimejs/runtime.js
var runtimeModule string

var runtimeProgram = sync.OnceValues(func() (*goja.Program, error) {
	// The captured playtest contains only decoded JSON project data.
	return goja.Compile("cartquilt-runtime", "const structuredClone=value=>JSON.parse(JSON.stringify(value));\n"+runtimeModule+
		"\nfunction runProject(snapshot,options){return JSON.stringify(CartquiltRuntime.run(JSON.parse(snapshot),JSON.parse(options)))}", true)
})

type inputSpan struct {
	Direction string `json:"direction,omitempty" jsonschema:"left, right, up, or down"`
	Secondary string `json:"secondary,omitempty" jsonschema:"left, right, up, or down"`
	Jump      bool   `json:"jump,omitempty"`
	Ticks     int    `json:"ticks"`
}
type runtimeInput struct {
	project.OpenInput
	BaseRevision string         `json:"baseRevision"`
	SceneID      string         `json:"sceneId,omitempty"`
	EntranceID   string         `json:"entranceId,omitempty"`
	Inputs       []inputSpan    `json:"inputs,omitempty"`
	Replay       bool           `json:"replay,omitempty"`
	Camera       *project.Point `json:"camera,omitempty"`
}

func addRuntimeTools(server *mcp.Server) {
	for name, description := range map[string]string{"playtest": "Start at the configured World start, a scene, or an entrance. Run tick spans and optionally replay the recording. Arrival events include the source scene, exit and entrance names.", "diagnostics": "Run World checks, platformer reachability from the spawn or selected entrance, and estimate GBC sprite usage at a pixel camera position."} {
		addTool(server, &mcp.Tool{Name: name, Description: description, Annotations: &mcp.ToolAnnotations{ReadOnlyHint: true}}, func(ctx context.Context, _ *mcp.CallToolRequest, in runtimeInput) (*mcp.CallToolResult, map[string]any, error) {
			saved, err := project.Open(in.OpenInput)
			if err != nil {
				return nil, nil, err
			}
			if saved.Revision != in.BaseRevision {
				return nil, nil, project.ErrStaleRevision
			}
			program, err := runtimeProgram()
			if err != nil {
				return nil, nil, err
			}
			vm := goja.New()
			stop := context.AfterFunc(ctx, func() { vm.Interrupt(ctx.Err()) })
			defer stop()
			if _, err = vm.RunProgram(program); err != nil {
				return nil, nil, err
			}
			run, ok := goja.AssertFunction(vm.Get("runProject"))
			if !ok {
				return nil, nil, fmt.Errorf("missing Cartquilt runtime")
			}
			snapshot, err := json.Marshal(saved.Snapshot)
			if err != nil {
				return nil, nil, err
			}
			options, err := json.Marshal(struct {
				runtimeInput
				Operation string `json:"operation"`
			}{in, name})
			if err != nil {
				return nil, nil, err
			}
			value, err := run(goja.Undefined(), vm.ToValue(string(snapshot)), vm.ToValue(string(options)))
			if err != nil {
				return nil, nil, err
			}
			output := []byte(value.String())
			var result map[string]any
			err = json.Unmarshal(output, &result)
			return nil, result, err
		})
	}
}
