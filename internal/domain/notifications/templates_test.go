package notifications

import (
	"bytes"
	htmlTemplate "html/template"
	"path/filepath"
	"testing"
	textTemplate "text/template"
	"time"

	"github.com/stretchr/testify/assert"
	"github.com/stretchr/testify/require"
)

func TestNotificationEmailTemplatesRenderEveryEvent(t *testing.T) {
	dir := filepath.Join("..", "..", "..", "templates", "mail")
	html, err := htmlTemplate.ParseFiles(filepath.Join(dir, emailTemplate+".html"))
	require.NoError(t, err)
	text, err := textTemplate.ParseFiles(filepath.Join(dir, emailTemplate+".txt"))
	require.NoError(t, err)

	finished := time.Date(2026, 12, 13, 3, 4, 5, 0, time.UTC)
	messages := map[string]Message{
		EventRunFinished: {Event: EventRunFinished, JobName: "patch <core>", StackName: "core", Outcome: "failed", Reason: "command exited with code 1",
			Server: "edge-2", Step: "Command in service db", FinishedAt: &finished, URL: "https://berth.example/schedules/4?run=9"},
		EventJobPaused: {Event: EventJobPaused, JobName: "patch core", StackName: "core", Reason: "the job's owner was deleted"},
		EventTest:      {Event: EventTest, Reason: "test notification sent by admin"},
	}
	for event, message := range messages {
		data := map[string]any{"Subject": "Berth: " + event, "Message": message}
		var htmlOut, textOut bytes.Buffer
		require.NoError(t, html.Execute(&htmlOut, data), event)
		require.NoError(t, text.Execute(&textOut, data), event)
		assert.Contains(t, textOut.String(), message.Reason, event)
		assert.Contains(t, htmlOut.String(), htmlTemplate.HTMLEscapeString(message.Reason), event)
	}

	var run bytes.Buffer
	require.NoError(t, html.Execute(&run, map[string]any{"Subject": "s", "Message": messages[EventRunFinished]}))
	assert.Contains(t, run.String(), "patch &lt;core&gt;", "job names are escaped in the HTML email")
	assert.Contains(t, run.String(), "2026-12-13 03:04:05 UTC")
	assert.Contains(t, run.String(), `href="https://berth.example/schedules/4?run=9"`)
}
