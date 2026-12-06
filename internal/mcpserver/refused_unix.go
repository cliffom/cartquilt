//go:build !windows

package mcpserver

import "syscall"

const connectionRefused = syscall.ECONNREFUSED
