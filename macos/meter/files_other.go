//go:build !unix

package meter

import "os"

// The non-Unix build is for running the fixture tests on Windows.
const nonblock = 0

func regular(info os.FileInfo) bool { return info.Mode().IsRegular() }
