//go:build !darwin && !windows

package clients

import "os/exec"

// No native clients on non-macOS hosts. Tests use their own fake executable.
func platformSetup(*Clients) {}
func isolate(*exec.Cmd)      {}
