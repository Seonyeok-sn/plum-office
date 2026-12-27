package clients

import (
	"context"
	"encoding/binary"
	"os"
	"os/exec"
	"path/filepath"
	"runtime"
	"strings"
	"syscall"
)

func platformSetup(c *Clients) {
	home, err := os.UserHomeDir()
	if err != nil || !filepath.IsAbs(home) || home == "/" {
		return
	}
	c.home = home
	c.verify = verifySigned
	c.candidates = macPaths(home, runtime.GOARCH)
}

// Each child gets a private process group. Cancellation must never address
// an interactive session or another team's process.
func isolate(cmd *exec.Cmd) {
	cmd.SysProcAttr = &syscall.SysProcAttr{Setpgid: true}
	cmd.Cancel = func() error {
		if err := syscall.Kill(-cmd.Process.Pid, syscall.SIGKILL); err != nil {
			return cmd.Process.Kill()
		}
		return nil
	}
}

// Require Apple's Developer ID chain and the corresponding organization.
// Verify the binary itself, including all slices of a universal executable.
// OpenAI's CLI has used both codex and com.openai.codex.cli identifiers.
// Anthropic documents its team ID on the Claude Code setup page. Google
// distributes agy under various CLI identifiers, so bind it to the Google
// team and a fixed native agy path instead of guessing an identifier.
var requirements = [...]string{
	codex:       `certificate leaf[subject.OU] = "2DC432GLL2" and (identifier "codex" or identifier "com.openai.codex.cli")`,
	claude:      `certificate leaf[subject.OU] = "Q6L2SF6YDW" and identifier "com.anthropic.claude-code"`,
	antigravity: `certificate leaf[subject.OU] = "EQHXZ8M8AV"`,
}

func verifySigned(ctx context.Context, p provider, path string) bool {
	// Do not follow an agy shim to a different signed Google application.
	if p == antigravity && !strings.EqualFold(filepath.Base(path), "agy") &&
		!(filepath.Base(path) == "antigravity" && agyCask(filepath.Dir(path))) {
		return false
	}
	info, err := os.Lstat(path)
	if err != nil || !info.Mode().IsRegular() || info.Mode()&0111 == 0 || info.Mode()&0002 != 0 || info.Mode()&(os.ModeSetuid|os.ModeSetgid) != 0 {
		return false
	}
	if st, ok := info.Sys().(*syscall.Stat_t); !ok || (st.Uid != 0 && st.Uid != uint32(os.Getuid())) {
		return false
	}
	// Reject signed wrapper scripts. Never invoke node, npm or a shell.
	file, err := os.Open(path)
	if err != nil {
		return false
	}
	defer file.Close()
	var head [4]byte
	if _, err = file.ReadAt(head[:], 0); err != nil {
		return false
	}
	switch binary.BigEndian.Uint32(head[:]) {
	case 0xcffaedfe, 0xcafebabe, 0xcafebabf: // 64-bit Mach-O, fat, fat64
	default:
		return false
	}
	requirement := "=anchor apple generic and certificate leaf[field.1.2.840.113635.100.6.1.13] and " + requirements[p]
	check := exec.CommandContext(ctx, "/usr/bin/codesign", "--verify", "--strict", "--all-architectures", "-R", requirement, path)
	check.Dir = "/"
	check.Env = []string{systemPath, "LANG=en_US.UTF-8"}
	return check.Run() == nil && sameBinary(path, info)
}
