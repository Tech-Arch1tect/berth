package e2e

import (
	"net/http"
	"testing"

	e2etesting "berth/e2e/internal/harness"

	"github.com/stretchr/testify/assert"
	"github.com/stretchr/testify/require"
)

func TestRegistryCredentialsStoreTheRegistryHost(t *testing.T) {
	t.Parallel()
	app := SetupTestApp(t)
	admin := &e2etesting.TestUser{Username: "registry-url-admin", Email: "registry-url-admin@example.com", Password: "password123"}
	app.CreateAdminTestUser(t, admin)
	client := app.SessionHelper.SimulateLogin(t, app.AuthHelper, admin.Username, admin.Password)
	_, srv := app.CreateTestServerWithAgent(t, "registry-url-server")
	path := "/api/v1/servers/" + Itoa(srv.ID) + "/registries"
	TagTest(t, "POST", "/api/v1/servers/:serverid/registries", e2etesting.CategoryValidation, e2etesting.ValueHigh)
	TagTest(t, "PUT", "/api/v1/servers/:serverid/registries/:id", e2etesting.CategoryValidation, e2etesting.ValueHigh)

	created, err := client.Post(path, map[string]any{"stack_pattern": "*", "registry_url": "HTTPS://GHCR.io/", "username": "ci-bot", "password": "secret"})
	require.NoError(t, err)
	require.Equal(t, http.StatusCreated, created.StatusCode, created.GetString())
	var credential SingleRegistryCredentialResponse
	require.NoError(t, created.GetJSON(&credential))
	assert.Equal(t, "ghcr.io", credential.Data.Credential.RegistryURL)

	duplicate, err := client.Post(path, map[string]any{"stack_pattern": "*", "registry_url": "ghcr.io", "username": "other", "password": "secret"})
	require.NoError(t, err)
	assert.Equal(t, http.StatusBadRequest, duplicate.StatusCode, "the same registry in another spelling must count as a duplicate")

	for _, invalid := range []string{"ghcr.io/acme", "https://ghcr.io/acme", "--config=/tmp", "ghcr io"} {
		resp, err := client.Post(path, map[string]any{"stack_pattern": "app", "registry_url": invalid, "username": "ci-bot", "password": "secret"})
		require.NoError(t, err)
		assert.Equal(t, http.StatusBadRequest, resp.StatusCode, "create accepted %q", invalid)
	}

	updatePath := path + "/" + Itoa(credential.Data.Credential.ID)
	updated, err := client.Put(updatePath, map[string]any{"stack_pattern": "*", "registry_url": "http://Registry.Example.com:5000/", "username": "ci-bot"})
	require.NoError(t, err)
	require.Equal(t, http.StatusOK, updated.StatusCode, updated.GetString())
	require.NoError(t, updated.GetJSON(&credential))
	assert.Equal(t, "registry.example.com:5000", credential.Data.Credential.RegistryURL)

	refused, err := client.Put(updatePath, map[string]any{"stack_pattern": "*", "registry_url": "registry.example.com:5000/team", "username": "ci-bot"})
	require.NoError(t, err)
	assert.Equal(t, http.StatusBadRequest, refused.StatusCode)

	list, err := client.Get(path)
	require.NoError(t, err)
	var stored RegistryCredentialsListResponse
	require.NoError(t, list.GetJSON(&stored))
	require.Len(t, stored.Data.Credentials, 1)
	assert.Equal(t, "registry.example.com:5000", stored.Data.Credentials[0].RegistryURL)
}
