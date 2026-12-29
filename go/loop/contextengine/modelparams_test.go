package contextengine

import (
	"testing"

	"github.com/lobehub/lobehub/go/agent/js"
)

// The cases are those of LobeHub's modelExtendParams.test.ts.
func TestAClaudeThatAlwaysThinksHidesItsReasoningOnlyWhenAsked(t *testing.T) {
	const always, disabled = "claude-fable-5-2", `{"thinking":{"budget_tokens":0,"type":"disabled"}}`
	reasoning, both := []any{"enableReasoning"}, []any{"enableReasoning", "enableAdaptiveThinking"}
	for _, c := range []struct {
		model  string
		params []any
		chat   object
		want   string
	}{
		{always, reasoning, js.Obj(), `{}`},
		{"claude-opus-5-6", reasoning, js.Obj(), `{}`},
		{"claude-sonnet-5-5", reasoning, js.Obj(), `{}`},
		{"global.anthropic.claude-fable-5-2", reasoning, js.Obj(), `{}`},
		{"anthropic/claude-fable-5.2", reasoning, js.Obj(), `{}`},
		{always, reasoning, js.Obj("enableReasoning", nil), `{}`},
		{always, reasoning, js.Obj("enableReasoning", false), disabled},
		{always, reasoning, js.Obj("thinking", "disabled"), disabled},
		{always, reasoning, js.Obj("enableReasoning", true), `{"thinking":{"type":"enabled","budget_tokens":1024}}`},
		{always, both, js.Obj("enableAdaptiveThinking", false), `{"thinking":{"type":"disabled"}}`},
		{always, both, js.Obj("enableAdaptiveThinking", false, "enableReasoning", false), disabled},
		// Models that run without thinking today do not start to.
		{"claude-opus-5", reasoning, js.Obj(), disabled},
		{"claude-sonnet-5", reasoning, js.Obj(), disabled},
		{"claude-haiku-5-5", reasoning, js.Obj(), disabled},
		{"claude-opus-4-8", reasoning, js.Obj(), disabled},
		{"qwen3-max", reasoning, js.Obj(), disabled},
		{"glm-4.7", reasoning, js.Obj(), disabled},
	} {
		got := ModelParams(
			js.Obj("agent", js.Obj("chatConfig", c.chat), "model", c.model, "provider", "anthropic"),
			js.Obj("cards", []any{js.Obj("id", c.model, "providerId", "anthropic", "extendParams", c.params)}),
		)
		if sent := string(js.Stringify(got.Get("resolvedExtendParams"))); sent != c.want {
			t.Errorf("%s with %s gets %s, want %s", c.model, js.Stringify(c.chat), sent, c.want)
		}
	}
}

// Match resolveModelParams when a user overrides the card's tool support.
func TestUserFunctionCallOverride(t *testing.T) {
	for _, c := range []struct {
		model            string
		user, card, want bool
	}{
		{"gpt-4", false, true, false},
		{"plain", true, false, true},
		{"gemini-nano-banana-3", true, true, false},
	} {
		withTools := func(enabled bool) object {
			return js.Obj("abilities", js.Obj("functionCall", enabled))
		}
		got := modelCapabilities(js.Obj("model", c.model), withTools(c.user), withTools(c.card), nil)
		if got.Get("isCanUseFC") != c.want {
			t.Errorf("%s: got %v, want %v", c.model, got.Get("isCanUseFC"), c.want)
		}
	}
}
