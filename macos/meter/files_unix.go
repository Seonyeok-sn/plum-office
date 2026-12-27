//go:build unix

package meter

import (
	"os"
	"syscall"
)

// Avoid blocking on a replaced FIFO. A hard link could name a file whose
// original location is outside the Codex profile.
const nonblock = syscall.O_NONBLOCK

func regular(info os.FileInfo) bool {
	st, ok := info.Sys().(*syscall.Stat_t)
	return info.Mode().IsRegular() && ok && st.Nlink == 1
}
