package clients

// These tests never call platformSetup, a user CLI, a login flow or a
// provider. The only child executable is this test binary. Its HOME and
// working directory are disposable, and all protocol data is synthetic.

import (
	"bufio"
	"context"
	"encoding/json"
	"fmt"
	"io"
	"os"
	"path/filepath"
	"slices"
	"strings"
	"testing"
	"time"
)

func TestMain(m *testing.M) {
	if len(os.Args) > 1 {
		switch os.Args[1] {
		case "login", "auth", "models", "usage", "--no-daemon", "--print", "--no-server":
			os.Exit(fakeClient(os.Args[1:]))
		}
	}
	os.Exit(m.Run())
}

func fixture(t *testing.T) *Clients {
	t.Helper()
	exe, err := os.Executable()
	if err != nil {
		t.Fatal(err)
	}
	path, err := filepath.EvalSymlinks(exe)
	if err != nil {
		t.Fatal(err)
	}
	c := &Clients{home: t.TempDir(), verify: func(_ context.Context, _ provider, p string) bool { return p == path }}
	for p := range c.candidates {
		c.candidates[p] = []string{path}
	}
	return c
}

func mode(t *testing.T, c *Clients, name string) {
	t.Helper()
	if err := os.WriteFile(filepath.Join(c.home, "fixture"), []byte(name), 0600); err != nil {
		t.Fatal(err)
	}
}

func connected(t *testing.T) *Clients {
	t.Helper()
	c := fixture(t)
	status := c.Probe(t.Context(), false)
	if status["codex"] != "ready" || status["claude"] != "ready" || status["antigravity"] != "ready" {
		t.Fatal(status)
	}
	c.Enable(true, true, true)
	return c
}

func printEvent(v any) { json.NewEncoder(os.Stdout).Encode(v) }

func fakeClient(args []string) int {
	fixture, _ := os.ReadFile(filepath.Join(os.Getenv("HOME"), "fixture"))
	mode := string(fixture)
	fmt.Fprintln(os.Stderr, "private_diagnostic")
	if strings.Contains(strings.Join(args, " "), "private_request") {
		return 73
	}
	switch args[0] {
	case "login", "auth":
		if !slices.Equal(args, []string{"login", "status"}) && !slices.Equal(args, []string{"auth", "status"}) && !slices.Equal(args, []string{"login", "--status"}) {
			return 74
		}
		fmt.Println("private_login")
		switch mode {
		case "signedOut":
			return 1
		case "bad":
			return 2
		}
		return 0
	case "models":
		if len(args) != 1 || os.Getenv("AGY_CLI_DISABLE_AUTO_UPDATE") != "true" {
			return 75
		}
		if mode == "oversize" {
			fmt.Print(strings.Repeat("x", maxListing+1))
		}
		fmt.Println("private_label gemini-4-hydrogen-medium")
		fmt.Println("gemini-4-hydrogen-low\ngemini-4-hydrogen-high")
		if mode != "noModels" {
			for _, model := range []string{"gemini-4-neon", "gemini-4-carbon", "gemini-helium", "gemini-private_label"} {
				for _, effort := range []string{"low", "medium", "high"} {
					fmt.Println(model + "-" + effort + "\tprivate_label")
				}
			}
		}
		return 0
	case "usage":
		if !slices.Equal(args, []string{"usage", "--json"}) {
			return 76
		}
		fmt.Println(`{"status":"SUCCESS","private_account":"private_identity","command":{"name":"usage","data":{"groups":[{"name":"Gemini Models","buckets":[{"window":"5h","remaining_fraction":0.75,"reset_time":"2026-12-27T09:00:00Z"},{"window":"weekly","remaining_amount":0}]},{"name":"Claude and GPT models","buckets":[{"window":"daily","disabled":true}]}]}}}`)
		return 0
	case "--no-daemon":
		if slices.Contains(args, "app-server") {
			return fakeRPC(args, mode)
		}
		if mode == "verbose" {
			fmt.Println(strings.Repeat(" ", 180000))
		}
	case "--no-server":
		return fakeGoogle(args, mode)
	}
	input, err := io.ReadAll(os.Stdin)
	if err != nil || len(input) == 0 {
		return 77
	}
	if args[0] == "--print" {
		return fakeClaude(args, string(input))
	}
	return fakeCodex(args, string(input))
}

func fakeRPC(args []string, mode string) int {
	if !slices.Equal(args, strings.Fields("--no-daemon --disable hooks --disable plugins --disable apps -c mcp_servers={} app-server --stdio")) {
		return 80
	}
	in := bufio.NewReader(os.Stdin)
	line, err := in.ReadString('\n')
	if err != nil || line != initialize {
		return 81
	}
	fmt.Println(`{"id":1,"result":{"userAgent":"private_agent"}}`)
	var data string
	for range 3 {
		line, err = in.ReadString('\n')
		if err != nil {
			return 82
		}
		data += line
	}
	if data != accountReads {
		return 83
	}
	fmt.Println(`{"id":3,"result":{"summary":{"lifetimeTokens":4242,"peakDailyTokens":91},"dailyUsageBuckets":[{"startDate":"2026-12-27","tokens":91},{"startDate":"2026-02-29","tokens":99}],"accountId":"private_id"}}`)
	if mode == "partial" {
		return 0
	}
	if mode == "busy" {
		time.Sleep(30 * time.Second)
		return 93
	}
	fmt.Println(`{"method":"account/updated","params":{"email":"private_account"}}`)
	fmt.Println(`{"id":2,"result":{"rateLimitsByLimitId":{"codex":{"limitName":"Codex","primary":{"usedPercent":7.5,"windowDurationMins":300,"resetsAt":1800000000},"secondary":{"usedPercent":101},"payment":"private_payment"}}}}`)
	if _, err = in.ReadByte(); err != io.EOF {
		return 84
	}
	if mode == "linger" {
		time.Sleep(30 * time.Second)
	}
	return 0
}

func hasPair(args []string, key, value string) bool {
	for i, s := range args {
		if s == key && i+1 < len(args) && args[i+1] == value {
			return true
		}
	}
	return false
}

func fakeCodex(args []string, input string) int {
	if !hasPair(args, "--sandbox", "read-only") || !hasPair(args, "-a", "never") ||
		!slices.Contains(args, "--ephemeral") || !slices.Contains(args, "--ignore-user-config") ||
		!hasPair(args, "-c", "mcp_servers={}") || !hasPair(args, "--disable", "shell_tool") ||
		!hasPair(args, "--enable", "skip_host_skill_discovery") || args[len(args)-1] != "-" {
		return 85
	}
	if strings.Contains(input, "default-route") && slices.Contains(args, "--model") {
		return 86
	}
	fmt.Println(`{"type":"thread.started","thread_id":"private_id"}`)
	fmt.Println(`{"type":"item.completed","item":{"type":"error","message":"Code Mode is unavailable because code-mode host is disabled. private_note"}}`)
	fmt.Println(`{"type":"turn.started","usage":{"input_tokens":999999}}`)
	switch strings.TrimSpace(strings.SplitN(input, "\n\n", 2)[1]) {
	case "stall":
		time.Sleep(30 * time.Second)
		return 87
	case "tool":
		fmt.Println(`{"type":"item.started","item":{"type":"command_execution","command":"private_command"}}`)
		return 0
	case "invalid":
		fmt.Println("private_invalid_json")
		return 0
	case "empty":
		input = " "
	case "large":
		input = strings.Repeat("😀", 150001)
	case "huge":
		fmt.Print(strings.Repeat("x", maxEvent+1))
		return 0
	case "missing":
		return 0
	}
	fmt.Println(`{"type":"item.completed","item":{"type":"agent_message","phase":"commentary","text":"private_note"}}`)
	printEvent(object{"type": "item.completed", "item": object{"type": "agent_message", "phase": "final_answer", "text": input}})
	fmt.Println(`{"type":"turn.completed","model":"gpt-5-codex","usage":{"input_tokens":123,"cached_input_tokens":100,"output_tokens":19,"reasoning_output_tokens":3,"cost_usd":0.02,"hidden":"private_secret"}}`)
	if strings.Contains(input, "trailing") {
		fmt.Println("{}")
	}
	if strings.Contains(input, "fail") {
		return 3
	}
	return 0
}

func fakeClaude(args []string, input string) int {
	if !hasPair(args, "--tools", "") || !hasPair(args, "--disallowedTools", "mcp__*") || !slices.Contains(args, "--safe-mode") ||
		!slices.Contains(args, "--no-session-persistence") || !slices.Contains(args, "--strict-mcp-config") ||
		!hasPair(args, "--permission-mode", "dontAsk") || os.Getenv("CLAUDE_CODE_SAFE_MODE") != "1" {
		return 88
	}
	fmt.Println(`{"type":"system","subtype":"init","session_id":"private_id"}`)
	if strings.Contains(input, "tool") {
		fmt.Println(`{"type":"assistant","message":{"content":[{"type":"tool_use"}]}}`)
		return 0
	}
	fmt.Println(`{"type":"assistant","message":{"content":[{"type":"thinking","text":"private_reasoning"}]}}`)
	printEvent(object{"type": "result", "subtype": "success", "is_error": false, "result": input,
		"usage":      object{"input_tokens": 50, "cache_read_input_tokens": 40, "cache_creation_input_tokens": 10, "output_tokens": 8},
		"modelUsage": object{"claude-sonnet-4-6": object{"private": "private_cost"}}, "total_cost_usd": 9})
	return 0
}

func fakeGoogle(args []string, mode string) int {
	md, err := os.ReadFile(filepath.Join(".agents", "agents", "plum-text.md"))
	if err != nil || !strings.Contains(string(md), "excludeDefaultComponents: true\ntools: []") ||
		!strings.Contains(string(md), "mcpServers: []") || !hasPair(args, "--settings", googleSettings) ||
		!slices.Contains(args, "--no-server") {
		return 89
	}
	i := slices.Index(args, "--model")
	if i < 0 || i+1 >= len(args) {
		return 90
	}
	model := args[i+1]
	if mode == "wrongModel" {
		model = "gemini-private-high"
	}
	printEvent(object{"event": "init", "init": object{"agent": "plum-text", "permission_mode": "strict", "model": model}})
	line, err := io.ReadAll(os.Stdin)
	var prompt object
	if err != nil || json.Unmarshal(line, &prompt) != nil || prompt["event"] != "user" {
		return 91
	}
	task := str(child(prompt, "message"), "content")
	if strings.Contains(task, "tool") {
		fmt.Println(`{"event":"step_update","step_update":{"tool_info":{}}}`)
		return 0
	}
	fmt.Println(`{"event":"step_update","step_update":{"step_type":"text","usage":{"input_tokens":999999}}}`)
	printEvent(object{"event": "result", "result": object{"status": "SUCCESS", "response": task, "usage": object{
		"input_tokens": 100, "output_tokens": 12, "cache_read_tokens": 60, "thinking_tokens": 7, "source": "private_history"}}})
	return 0
}
