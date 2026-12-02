package e2e

import (
	"net/http"
	"testing"

	e2etesting "berth/e2e/internal/harness"

	"github.com/stretchr/testify/assert"
	"github.com/stretchr/testify/require"
)

func TestRegistryCredentialsForOneRegistryCanBeSplitByImagePattern(t *testing.T) {
	t.Parallel()
	app := SetupTestApp(t)
	admin := &e2etesting.TestUser{Username: "registry-scope-admin", Email: "registry-scope-admin@example.com", Password: "password123"}
	app.CreateAdminTestUser(t, admin)
	client := app.SessionHelper.SimulateLogin(t, app.AuthHelper, admin.Username, admin.Password)
	_, srv := app.CreateTestServerWithAgent(t, "registry-scope-server")
	path := "/api/v1/servers/" + Itoa(srv.ID) + "/registries"
	TagTest(t, "POST", "/api/v1/servers/:serverid/registries", e2etesting.CategoryValidation, e2etesting.ValueHigh)
	TagTest(t, "PUT", "/api/v1/servers/:serverid/registries/:id", e2etesting.CategoryValidation, e2etesting.ValueHigh)

	create := func(imagePattern string) (int, uint) {
		body := map[string]any{"stack_pattern": "*", "registry_url": "ghcr.io", "username": "u", "password": "p"}
		if imagePattern != "" {
			body["image_pattern"] = imagePattern
		}
		resp, err := client.Post(path, body)
		require.NoError(t, err)
		var created SingleRegistryCredentialResponse
		if resp.StatusCode == http.StatusCreated {
			require.NoError(t, resp.GetJSON(&created))
		}
		return resp.StatusCode, created.Data.Credential.ID
	}
	update := func(id uint, imagePattern, username string) int {
		resp, err := client.Put(path+"/"+Itoa(id), map[string]any{"stack_pattern": "*", "registry_url": "ghcr.io", "image_pattern": imagePattern, "username": username})
		require.NoError(t, err)
		return resp.StatusCode
	}

	status, acmeID := create("ghcr.io/acme/*")
	assert.Equal(t, http.StatusCreated, status)
	status, _ = create("ghcr.io/other/*")
	assert.Equal(t, http.StatusCreated, status)
	status, _ = create("")
	assert.Equal(t, http.StatusCreated, status)
	status, _ = create("ghcr.io/acme/*")
	assert.Equal(t, http.StatusBadRequest, status, "same stack pattern, registry and image pattern")
	status, _ = create("")
	assert.Equal(t, http.StatusBadRequest, status, "a second credential without an image pattern")

	assert.Equal(t, http.StatusBadRequest, update(acmeID, "ghcr.io/other/*", "u"), "update onto another credential's image pattern")
	assert.Equal(t, http.StatusOK, update(acmeID, "ghcr.io/acme/*", "acme-bot"), "update that keeps its own image pattern")
	assert.Equal(t, http.StatusOK, update(acmeID, "ghcr.io/third/*", "acme-bot"), "update to an unused image pattern")

	list, err := client.Get(path)
	require.NoError(t, err)
	var stored RegistryCredentialsListResponse
	require.NoError(t, list.GetJSON(&stored))
	assert.Len(t, stored.Data.Credentials, 3)
}
