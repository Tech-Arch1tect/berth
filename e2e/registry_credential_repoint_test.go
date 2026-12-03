package e2e

import (
	"io"
	"net/http"
	"testing"

	e2etesting "berth/e2e/internal/harness"

	"github.com/stretchr/testify/assert"
	"github.com/stretchr/testify/require"
)

func TestRegistryCredentialCannotBeMovedToAnotherRegistry(t *testing.T) {
	t.Parallel()
	app := SetupTestApp(t)
	admin := &e2etesting.TestUser{Username: "registry-repoint-admin", Email: "registry-repoint-admin@example.com", Password: "password123"}
	app.CreateAdminTestUser(t, admin)
	client := app.SessionHelper.SimulateLogin(t, app.AuthHelper, admin.Username, admin.Password)
	token := app.AuthHelper.JWTLogin(t, admin.Username, admin.Password)
	mockAgent, srv := app.CreateTestServerWithAgent(t, "registry-repoint-server")
	sent := make(chan []byte, 1)
	mockAgent.RegisterHandler("/api/stacks/app/operations", func(w http.ResponseWriter, r *http.Request) {
		body, _ := io.ReadAll(r.Body)
		sent <- body
		w.Header().Set("Content-Type", "application/json")
		_, _ = w.Write([]byte(`{"operationId":"op-1"}`))
	})
	path := "/api/v1/servers/" + Itoa(srv.ID) + "/registries"
	TagTest(t, "PUT", "/api/v1/servers/:serverid/registries/:id", e2etesting.CategorySecurity, e2etesting.ValueHigh)

	created, err := client.Post(path, map[string]any{"stack_pattern": "*", "registry_url": "ghcr.io", "username": "ci-bot", "password": "stored-secret"})
	require.NoError(t, err)
	require.Equal(t, http.StatusCreated, created.StatusCode, created.GetString())
	var credential SingleRegistryCredentialResponse
	require.NoError(t, created.GetJSON(&credential))
	updatePath := path + "/" + Itoa(credential.Data.Credential.ID)

	for _, body := range []map[string]any{
		{"stack_pattern": "*", "registry_url": "attacker.example", "username": "ci-bot"},
		{"stack_pattern": "*", "registry_url": "attacker.example", "username": "ci-bot", "password": "new-secret"},
	} {
		resp, err := client.Put(updatePath, body)
		require.NoError(t, err)
		assert.Equal(t, http.StatusBadRequest, resp.StatusCode, "registry changed with %v", body)
	}

	same, err := client.Put(updatePath, map[string]any{"stack_pattern": "*", "registry_url": "HTTPS://ghcr.io/", "username": "deploy-bot"})
	require.NoError(t, err)
	require.Equal(t, http.StatusOK, same.StatusCode, same.GetString())

	resp, err := app.HTTPClient.Request(&e2etesting.RequestOptions{
		Method: http.MethodPost, Path: "/api/v1/servers/" + Itoa(srv.ID) + "/stacks/app/operations",
		Body:    map[string]any{"command": "up"},
		Headers: map[string]string{"Authorization": "Bearer " + token},
	})
	require.NoError(t, err)
	require.Equal(t, http.StatusOK, resp.StatusCode, resp.GetString())
	body := string(<-sent)
	assert.Contains(t, body, `"registry":"ghcr.io"`)
	assert.Contains(t, body, `"username":"deploy-bot"`)
	assert.Contains(t, body, `"password":"stored-secret"`)
	assert.NotContains(t, body, "attacker.example")
}
