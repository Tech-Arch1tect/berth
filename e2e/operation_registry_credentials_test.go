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

	for _, credential := range []map[string]any{
		{"stack_pattern": "*", "registry_url": "ghcr.io", "username": "any-stack", "password": "stored-secret"},
		{"stack_pattern": "app", "registry_url": "ghcr.io", "image_pattern": "ghcr.io/acme/*", "username": "acme-bot", "password": "stored-secret"},
		{"stack_pattern": "other-*", "registry_url": "ghcr.io", "username": "other-bot", "password": "stored-secret"},
	} {
		created, err := adminClient.Post("/api/v1/servers/"+Itoa(srv.ID)+"/registries", credential)
		require.NoError(t, err)
		require.Equal(t, http.StatusCreated, created.StatusCode, created.GetString())
	}

	for _, command := range []string{"up", "pull"} {
		credentials, ok := start(command)["registry_credentials"].([]any)
		require.True(t, ok, "stored credentials not sent for %s", command)
		require.Len(t, credentials, 2)
		byUser := map[string]map[string]any{}
		for _, credential := range credentials {
			byUser[credential.(map[string]any)["username"].(string)] = credential.(map[string]any)
		}
		require.Contains(t, byUser, "acme-bot")
		require.Contains(t, byUser, "any-stack")
		assert.Equal(t, "app", byUser["acme-bot"]["stack_pattern"])
		assert.Equal(t, "ghcr.io/acme/*", byUser["acme-bot"]["image_pattern"])
		assert.Equal(t, "stored-secret", byUser["acme-bot"]["password"])
		assert.Equal(t, "*", byUser["any-stack"]["stack_pattern"])
		assert.NotContains(t, byUser["any-stack"], "image_pattern")
	}
	assert.NotContains(t, start("restart"), "registry_credentials")
}
