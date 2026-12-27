package clients

import (
	"os/exec"
	"syscall"
)

// Keep offline test processes hidden. Production Windows uses the C# host.
func platformSetup(*Clients) {}
func isolate(cmd *exec.Cmd)  { cmd.SysProcAttr = &syscall.SysProcAttr{HideWindow: true} }
