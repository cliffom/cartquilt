package main

import (
	"context"
	"flag"
	"fmt"
	"log"
	"net"
	"net/http"
	"os"
	"time"

	"cartquilt/internal/editor"
	"cartquilt/internal/mcpserver"
	"cartquilt/internal/project"
	"cartquilt/web"

	"github.com/modelcontextprotocol/go-sdk/mcp"
)

const (
	defaultHTTPPort   = 4173
	readHeaderTimeout = 5 * time.Second
)

func main() {
	path := flag.String("project", os.Getenv("CARTQUILT_PROJECT"), "saved project folder or file to open at startup")
	starter := flag.String("starter", "", "create and open a Threadvale starter in a new project folder")
	port := flag.Int("port", defaultHTTPPort, "local HTTP port")
	mcpMode := flag.Bool("mcp", false, "serve Cartquilt MCP over standard input and output")
	live := flag.Bool("live", false, "connect stdio MCP to the running Cartquilt desktop app")
	flag.Parse()
	if *live {
		if !*mcpMode {
			log.Fatal("-live requires -mcp")
		}
		if err := mcpserver.ForwardDesktop(os.Stdin, os.Stdout); err != nil {
			log.Fatal(err)
		}
		return
	}
	if *mcpMode {
		if err := mcpserver.New().Run(context.Background(), &mcp.StdioTransport{}); err != nil {
			log.Fatal(err)
		}
		return
	}
	if *starter != "" && *path != "" {
		log.Fatal("choose either -starter or -project (including CARTQUILT_PROJECT)")
	}
	files, err := web.Files()
	if err != nil {
		log.Fatal(err)
	}
	listener, err := net.Listen("tcp", fmt.Sprintf("127.0.0.1:%d", *port))
	if err != nil {
		log.Fatal(err)
	}
	var initial *project.Saved
	if *starter != "" {
		saved, err := project.CreateStarter(*starter)
		if err != nil {
			log.Fatal(err)
		}
		initial = &saved
	} else if *path != "" {
		saved, err := project.OpenPath(*path)
		if err != nil {
			log.Fatal(err)
		}
		initial = &saved
	}
	log.Printf("Cartquilt at http://%s", listener.Addr())
	server := http.Server{Handler: editor.New(initial, files), ReadHeaderTimeout: readHeaderTimeout}
	log.Fatal(server.Serve(listener))
}
