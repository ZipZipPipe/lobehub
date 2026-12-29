package contextengine

import (
	"testing"

	"github.com/lobehub/lobehub/go/pkg/js"
)

func TestVoiceAndGeneratedImages(t *testing.T) {
	e := &engine{params: params{capabilities: js.Obj("isCanUseVision", true, "isCanUseAudio", true)}}
	recording := js.Obj("role", "user", "content", "Transcript", "metadata", js.Obj("transcribedVoiceFileIds", []any{"file_voice"}), "audioList", []any{js.Obj("id", "file_voice", "url", "https://files.example/f/file_voice")})
	tool := func(url string) object {
		asset := js.Obj("type", "image", "url", url)
		return js.Obj("role", "tool", "content", "Result", "plugin", js.Obj("identifier", "lobe-image-generation", "apiName", "generateImage"), "pluginState", js.Obj("generations", []any{js.Obj("asset", asset, "status", "success")}))
	}
	s := &state{metadata: js.Obj(), messages: []any{tool("https://files.example/f/file_older"), tool("https://files.example/f/file_new"), recording}}
	result := e.messageContents(s)
	if obj(result.messages[0]).Get("content") != "Result" || len(partsOfType(obj(result.messages[1]).Get("content"), "image_url")) != 1 {
		t.Error("only the last generated batch should reach the model as image parts")
	}
	if obj(result.messages[2]).Get("content") != "Transcript" || len(list(recording.Get("audioList"))) != 1 {
		t.Error("send only the transcript and retain the source recording")
	}
}
