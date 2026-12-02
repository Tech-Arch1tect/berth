package e2e

import (
	"encoding/json"
	"io"
	"net/http"
	"testing"

	e2etesting "berth/e2e/internal/harness"

	"github.com/stretchr/testify/assert"
	"github.com/stretchr/testify/require"
)

func TestOperationsSendOnlyStoredRegistryCredentials(t *testing.T) {
	t.Parallel()
	app := SetupTestApp(t)
	admin := &e2etesting.TestUser{Username: "op-registry-admin", Email: "op-registry-admin@example.com", Password: "password123"}
	app.CreateAdminTestUser(t, admin)
	adminClient := app.SessionHelper.SimulateLogin(t, app.AuthHelper, admin.Username, admin.Password)
	token := app.AuthHelper.JWTLogin(t, admin.Username, admin.Password)
	mockAgent, srv := app.CreateTestServerWithAgent(t, "op-registry-server")
	mockAgent.RegisterJSONHandler("/api/stacks/app/files/read", map[string]any{
		"path": "docker-compose.yml", "content": "services:\n  web:\n    image: ghcr.io/acme/web:1\n", "size": 1,
	})
	bodies := make(chan map[string]any, 4)
	mockAgent.RegisterHandler("/api/stacks/app/operations", func(w http.ResponseWriter, r *http.Request) {
		raw, _ := io.ReadAll(r.Body)
		var body map[string]any
		_ = json.Unmarshal(raw, &body)
		bodies <- body
		w.Header().Set("Content-Type", "application/json")
		_, _ = w.Write([]byte(`{"operationId":"op-1"}`))
	})
	start := func(command string) map[string]any {
		resp, err := app.HTTPClient.Request(&e2etesting.RequestOptions{
			Method: http.MethodPost, Path: "/api/v1/servers/" + Itoa(srv.ID) + "/stacks/app/operations",
			Body: map[string]any{
				"command":              command,
				"registry_credentials": []map[string]string{{"registry": "attacker.example:443", "username": "--config=/tmp", "password": "x"}},
			},
			Headers: map[string]string{"Authorization": "Bearer " + token},
		})
		require.NoError(t, err)
		require.Equal(t, http.StatusOK, resp.StatusCode, resp.GetString())
		return <-bodies
	}
	TagTest(t, "POST", "/api/v1/servers/:serverid/stacks/:stackname/operations", e2etesting.CategorySecurity, e2etesting.ValueHigh)

	assert.NotContains(t, start("restart"), "registry_credentials")
	assert.NotContains(t, start("up"), "registry_credentials")

	created, err := adminClient.Post("/api/v1/servers/"+Itoa(srv.ID)+"/registries", map[string]any{
		"stack_pattern": "*", "registry_url": "ghcr.io", "username": "ci-bot", "password": "stored-secret",
	})
	require.NoError(t, err)
	require.Equal(t, http.StatusCreated, created.StatusCode, created.GetString())

	credentials, ok := start("up")["registry_credentials"].([]any)
	require.True(t, ok, "stored credential not sent for up")
	require.Len(t, credentials, 1)
	assert.Equal(t, "ghcr.io", credentials[0].(map[string]any)["registry"])
	assert.Equal(t, "ci-bot", credentials[0].(map[string]any)["username"])
	assert.NotContains(t, start("restart"), "registry_credentials")
}
