package clients

import (
	"context"
	"io"
	"os"
	"path/filepath"
	"testing"
	"time"
)

// A local build, even a signed Go test binary, isn't a provider's CLI.
// Exercise the real codesign boundary on macOS using disposable files only.
func TestRejectImpostors(t *testing.T) {
	exe, err := os.Executable()
	if err != nil {
		t.Fatal(err)
	}
	in, err := os.Open(exe)
	if err != nil {
		t.Fatal(err)
	}
	defer in.Close()
	dir, err := filepath.EvalSymlinks(t.TempDir())
	if err != nil {
		t.Fatal(err)
	}
	path := filepath.Join(dir, "agy")
	out, err := os.OpenFile(path, os.O_CREATE|os.O_EXCL|os.O_WRONLY, 0700)
	if err != nil {
		t.Fatal(err)
	}
	_, err = io.Copy(out, in)
	if closeErr := out.Close(); err != nil || closeErr != nil {
		t.Fatal(err, closeErr)
	}
	ctx, cancel := context.WithTimeout(t.Context(), 10*time.Second)
	defer cancel()
	for p := codex; p < providerCount; p++ {
		if verifySigned(ctx, p, path) {
			t.Fatalf("accepted test program as %s", labels[p])
		}
	}
	if ctx.Err() != nil {
		t.Fatal(ctx.Err())
	}
	script := filepath.Join(dir, "codex")
	if err = os.WriteFile(script, []byte("#!/bin/sh\nexit 0\n"), 0700); err != nil {
		t.Fatal(err)
	}
	if verifySigned(ctx, codex, script) {
		t.Fatal("accepted wrapper script")
	}
}
