package e2e

import (
	"net/http"
	"testing"

	"berth/internal/domain/imageupdates"
	"berth/internal/pkg/response"

	e2etesting "berth/e2e/internal/harness"

	"github.com/stretchr/testify/assert"
	"github.com/stretchr/testify/require"
)

func TestImageUpdatesNoAuth(t *testing.T) {
	t.Parallel()
	app := SetupTestApp(t)

	t.Run("GET /api/v1/image-updates requires authentication", func(t *testing.T) {
		TagTest(t, "GET", "/api/v1/image-updates", e2etesting.CategoryNoAuth, e2etesting.ValueLow)
		resp, err := app.HTTPClient.Get("/api/v1/image-updates")
		require.NoError(t, err)
		assert.Equal(t, 401, resp.StatusCode)
	})

	t.Run("GET /api/v1/servers/:id/image-updates requires authentication", func(t *testing.T) {
		TagTest(t, "GET", "/api/v1/servers/:id/image-updates", e2etesting.CategoryNoAuth, e2etesting.ValueLow)
		resp, err := app.HTTPClient.Get("/api/v1/servers/1/image-updates")
		require.NoError(t, err)
		assert.Equal(t, 401, resp.StatusCode)
	})
}

func TestImageUpdatesWithAuth(t *testing.T) {
	t.Parallel()
	app := SetupTestApp(t)

	user := &e2etesting.TestUser{
		Username: "imageupdateuser",
		Email:    "imageupdateuser@example.com",
		Password: "password123",
	}
	app.CreateAdminTestUser(t, user)
	sessionClient := app.SessionHelper.SimulateLogin(t, app.AuthHelper, user.Username, user.Password)

	t.Run("GET /api/v1/image-updates returns empty list when no updates", func(t *testing.T) {
		TagTest(t, "GET", "/api/v1/image-updates", e2etesting.CategoryHappyPath, e2etesting.ValueMedium)
		resp, err := sessionClient.Get("/api/v1/image-updates")
		require.NoError(t, err)
		assert.Equal(t, 200, resp.StatusCode)

		var result response.Response[imageupdates.ImageUpdatesData]
		require.NoError(t, resp.GetJSON(&result))
		assert.True(t, result.Success)
		assert.NotNil(t, result.Data.Updates)
	})

	t.Run("GET /api/v1/servers/1/image-updates returns 200 with empty list when server doesn't exist", func(t *testing.T) {
		TagTest(t, "GET", "/api/v1/servers/:id/image-updates", e2etesting.CategoryHappyPath, e2etesting.ValueMedium)
		resp, err := sessionClient.Get("/api/v1/servers/1/image-updates")
		require.NoError(t, err)
		assert.Equal(t, 200, resp.StatusCode)

		var result response.Response[imageupdates.ImageUpdatesData]
		require.NoError(t, resp.GetJSON(&result))
		assert.True(t, result.Success)
		assert.Empty(t, result.Data.Updates)
	})

	t.Run("GET /api/v1/servers/invalid/image-updates returns 400 for invalid server ID", func(t *testing.T) {
		TagTest(t, "GET", "/api/v1/servers/:id/image-updates", e2etesting.CategoryValidation, e2etesting.ValueMedium)
		resp, err := sessionClient.Get("/api/v1/servers/invalid/image-updates")
		require.NoError(t, err)
		assert.Equal(t, 400, resp.StatusCode)
	})
}

func TestServerImageUpdatesTellCheckedImagesApart(t *testing.T) {
	t.Parallel()
	app := SetupTestApp(t)
	user := &e2etesting.TestUser{Username: "checked", Email: "checked@example.com", Password: "password123"}
	app.CreateAdminTestUser(t, user)
	client := app.SessionHelper.SimulateLogin(t, app.AuthHelper, user.Username, user.Password)
	agent, server := app.CreateTestServerWithAgent(t, "checked-server")

	for name, row := range map[string]imageupdates.ContainerImageUpdate{
		"current": {LatestRepoDigest: "sha256:new"},
		"old":     {LatestRepoDigest: "sha256:new", UpdateAvailable: true},
		"pulled":  {LatestRepoDigest: "sha256:new", UpdateAvailable: true},
		"broken":  {CheckError: "registry refused"},
	} {
		row.ServerID, row.StackName, row.ContainerName, row.CurrentImageName = server.ID, "web", name, "ghcr.io/acme/"+name+":1"
		require.NoError(t, app.DB.Create(&row).Error)
	}
	names := func(updates []imageupdates.ImageUpdate) []string {
		found := []string{}
		for _, update := range updates {
			found = append(found, update.ContainerName)
		}
		return found
	}
	list := func() imageupdates.ImageUpdatesData {
		resp, err := client.Get("/api/v1/servers/" + Itoa(server.ID) + "/image-updates")
		require.NoError(t, err)
		require.Equal(t, 200, resp.StatusCode)
		var result response.Response[imageupdates.ImageUpdatesData]
		require.NoError(t, resp.GetJSON(&result))
		return result.Data
	}

	digest := func(container, digest string) map[string]any {
		return map[string]any{"stack_name": "web", "container_name": container, "repo_digests": []string{"x@" + digest}}
	}
	agent.RegisterJSONHandler("/api/images/running", []map[string]any{
		digest("current", "sha256:new"), digest("old", "sha256:old"), digest("pulled", "sha256:new"),
	})
	live := list()
	assert.ElementsMatch(t, []string{"old", "broken"}, names(live.Updates))
	assert.ElementsMatch(t, []string{"current", "pulled"}, names(live.UpToDate))
	assert.False(t, live.ChecksEnabled)

	agent.RegisterHandler("/api/images/running", func(w http.ResponseWriter, _ *http.Request) {
		w.WriteHeader(http.StatusInternalServerError)
	})
	stored := list()
	assert.ElementsMatch(t, []string{"old", "pulled", "broken"}, names(stored.Updates))
	assert.ElementsMatch(t, []string{"current"}, names(stored.UpToDate))
}

func TestImageUpdatesNonAdmin(t *testing.T) {
	t.Parallel()
	app := SetupTestApp(t)

	user := &e2etesting.TestUser{
		Username: "regularuser",
		Email:    "regularuser@example.com",
		Password: "password123",
	}
	app.AuthHelper.CreateTestUser(t, user)
	sessionClient := app.SessionHelper.SimulateLogin(t, app.AuthHelper, user.Username, user.Password)

	t.Run("GET /api/v1/image-updates returns 200 for user without server access", func(t *testing.T) {
		TagTest(t, "GET", "/api/v1/image-updates", e2etesting.CategoryHappyPath, e2etesting.ValueMedium)
		resp, err := sessionClient.Get("/api/v1/image-updates")
		require.NoError(t, err)
		assert.Equal(t, 200, resp.StatusCode)
	})

	t.Run("GET /api/v1/servers/1/image-updates returns 403 for user without server access", func(t *testing.T) {
		TagTest(t, "GET", "/api/v1/servers/:id/image-updates", e2etesting.CategoryAuthorization, e2etesting.ValueMedium)
		resp, err := sessionClient.Get("/api/v1/servers/1/image-updates")
		require.NoError(t, err)
		assert.Equal(t, 403, resp.StatusCode)
	})
}
