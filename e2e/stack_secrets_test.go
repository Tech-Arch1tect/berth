package e2e

import (
	"fmt"
	"io"
	"net/http"
	"strings"
	"testing"

	"berth/internal/domain/security"
	"berth/internal/pkg/response"

	e2etesting "berth/e2e/internal/harness"

	"github.com/stretchr/testify/assert"
	"github.com/stretchr/testify/require"
)

func TestStackSecretValuesReachTheAgentButNothingElse(t *testing.T) {
	t.Parallel()
	app := SetupTestApp(t)
	token := jwtLogin(t, app, "secretsflow", "secretsflow@example.com", "password123", true)
	agent, srv := app.CreateTestServerWithAgent(t, "secrets-flow-server")
	const value = "never-shown-7Hq2"

	TagTest(t, "PUT", "/api/v1/servers/:serverid/stacks/:stackname/secrets/:name", e2etesting.CategoryHappyPath, e2etesting.ValueHigh)

	received := make(chan string, 1)
	agent.RegisterHandler("/api/stacks/web/secrets/db_password", func(w http.ResponseWriter, r *http.Request) {
		body, _ := io.ReadAll(r.Body)
		received <- r.Method + " " + string(body)
		w.WriteHeader(http.StatusNoContent)
	})
	agent.RegisterJSONHandler("/api/stacks/web/secrets", map[string]any{"secrets": []map[string]any{
		{"name": "db_password", "updated_at": "2026-11-30T20:00:00Z", "path": "/var/lib/berth/secrets/web/db_password"},
	}})

	request := func(method, path string, body any) *e2etesting.Response {
		resp, err := app.HTTPClient.Request(&e2etesting.RequestOptions{
			Method: method, Path: fmt.Sprintf("/api/v1/servers/%d/stacks/web/secrets%s", srv.ID, path),
			Body: body, Headers: map[string]string{"Authorization": "Bearer " + token},
		})
		require.NoError(t, err)
		return resp
	}

	set := request(http.MethodPut, "/db_password", map[string]any{"value": value})
	require.Equal(t, http.StatusNoContent, set.StatusCode, set.GetString())
	assert.Equal(t, `PUT {"value":"`+value+`"}`, strings.TrimSpace(<-received))
	assert.NotContains(t, set.GetString(), value)

	list := request(http.MethodGet, "", nil)
	require.Equal(t, http.StatusOK, list.StatusCode, list.GetString())
	var listed response.Response[struct {
		Secrets []struct {
			Name string `json:"name"`
			Path string `json:"path"`
		} `json:"secrets"`
	}]
	require.NoError(t, list.GetJSON(&listed))
	require.Len(t, listed.Data.Secrets, 1)
	assert.Equal(t, "/var/lib/berth/secrets/web/db_password", listed.Data.Secrets[0].Path)

	var logs []security.SecurityAuditLog
	require.NoError(t, app.DB.Where("event_type = ?", security.EventStackSecretSet).Find(&logs).Error)
	require.Len(t, logs, 1)
	assert.Equal(t, "db_password", logs[0].TargetName)
	var all []security.SecurityAuditLog
	require.NoError(t, app.DB.Find(&all).Error)
	for _, entry := range all {
		assert.NotContains(t, fmt.Sprintf("%+v", entry), value, "an audit record contains the secret value")
	}

	generated := make(chan string, 2)
	agent.RegisterHandler("/api/stacks/web/secrets/token/generate", func(w http.ResponseWriter, r *http.Request) {
		body, _ := io.ReadAll(r.Body)
		generated <- strings.TrimSpace(string(body))
		w.WriteHeader(http.StatusNoContent)
	})
	withSettings := request(http.MethodPost, "/token/generate", map[string]any{"length": 12, "symbols": true, "uppercase": false})
	require.Equal(t, http.StatusNoContent, withSettings.StatusCode, withSettings.GetString())
	assert.JSONEq(t, `{"length":12,"symbols":true,"uppercase":false}`, <-generated)
	withDefaults := request(http.MethodPost, "/token/generate", nil)
	require.Equal(t, http.StatusNoContent, withDefaults.StatusCode, withDefaults.GetString())
	assert.JSONEq(t, `{}`, <-generated)

	agent.SetError(http.StatusBadRequest, `{"error":"secret name must be 1 to 128 letters"}`)
	rejected := request(http.MethodPost, "/.bad/generate", nil)
	assert.Equal(t, http.StatusBadRequest, rejected.StatusCode)
	assert.Contains(t, rejected.GetString(), "secret name must be")
}
