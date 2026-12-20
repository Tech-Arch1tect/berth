package e2e

import (
	"berth/internal/domain/auth"
	"berth/internal/domain/server"
	"berth/internal/pkg/response"
	"testing"

	e2etesting "berth/e2e/internal/harness"
	"github.com/stretchr/testify/assert"
	"github.com/stretchr/testify/require"
)

type ServerInfo = server.ServerInfo

func TestServerEndpointsJWT(t *testing.T) {
	t.Parallel()
	app := SetupTestApp(t)

	user := &e2etesting.TestUser{
		Username: "serversjwtuser",
		Email:    "serversjwtuser@example.com",
		Password: "password123",
	}
	app.CreateAdminTestUser(t, user)

	loginResp, err := app.HTTPClient.Post("/api/v1/auth/login", auth.AuthLoginRequest{
		Username: user.Username,
		Password: user.Password,
	})
	require.NoError(t, err)
	require.Equal(t, 200, loginResp.StatusCode)

	var login response.Response[auth.AuthLoginData]
	require.NoError(t, loginResp.GetJSON(&login))
	token := login.Data.AccessToken

	mockAgent, testServer := app.CreateTestServerWithAgent(t, "test-server-jwt")
	mockAgent.RegisterJSONHandler("/api/health", map[string]string{"status": "ok"})
	mockAgent.RegisterJSONHandler("/api/stacks", []map[string]any{
		{"name": "stack1", "status": "healthy", "is_healthy": true},
		{"name": "stack2", "status": "starting", "is_healthy": false},
		{"name": "stack3", "status": "unhealthy", "is_healthy": false},
		{"name": "stack4", "status": "down", "is_healthy": false},
		{"name": "stack5", "status": "degraded", "is_healthy": true},
	})

	t.Run("GET /api/v1/servers returns servers list", func(t *testing.T) {
		TagTest(t, "GET", "/api/v1/servers", e2etesting.CategoryHappyPath, e2etesting.ValueMedium)
		resp, err := app.HTTPClient.Request(&e2etesting.RequestOptions{
			Method: "GET",
			Path:   "/api/v1/servers",
			Headers: map[string]string{
				"Authorization": "Bearer " + token,
			},
		})
		require.NoError(t, err)
		assert.Equal(t, 200, resp.StatusCode)

		var serversResp response.Response[server.ListServersData]
		require.NoError(t, resp.GetJSON(&serversResp))
		assert.True(t, serversResp.Success)
		assert.NotEmpty(t, serversResp.Data.Servers)

		var found bool
		for _, s := range serversResp.Data.Servers {
			if s.Name == "test-server-jwt" {
				found = true
				assert.Equal(t, testServer.ID, s.ID)
				break
			}
		}
		assert.True(t, found, "test server should be in the list")
	})

	t.Run("GET /api/v1/servers/:serverid returns the server", func(t *testing.T) {
		TagTest(t, "GET", "/api/v1/servers/:serverid", e2etesting.CategoryHappyPath, e2etesting.ValueHigh)
		resp, err := app.HTTPClient.Request(&e2etesting.RequestOptions{
			Method: "GET",
			Path:   "/api/v1/servers/" + Itoa(testServer.ID),
			Headers: map[string]string{
				"Authorization": "Bearer " + token,
			},
		})
		require.NoError(t, err)
		assert.Equal(t, 200, resp.StatusCode)

		var serverResp response.Response[server.GetServerData]
		require.NoError(t, resp.GetJSON(&serverResp))
		assert.True(t, serverResp.Success)
		assert.Equal(t, testServer.ID, serverResp.Data.Server.ID)
		assert.Equal(t, "test-server-jwt", serverResp.Data.Server.Name)
	})

	t.Run("GET /api/v1/servers/:serverid returns 404 for non-existent server", func(t *testing.T) {
		TagTest(t, "GET", "/api/v1/servers/:serverid", e2etesting.CategoryErrorHandler, e2etesting.ValueMedium)
		resp, err := app.HTTPClient.Request(&e2etesting.RequestOptions{
			Method: "GET",
			Path:   "/api/v1/servers/99999",
			Headers: map[string]string{
				"Authorization": "Bearer " + token,
			},
		})
		require.NoError(t, err)
		assert.Equal(t, 404, resp.StatusCode)
	})

	t.Run("GET /api/v1/servers/:serverid returns 400 for non-numeric id", func(t *testing.T) {
		TagTest(t, "GET", "/api/v1/servers/:serverid", e2etesting.CategoryErrorHandler, e2etesting.ValueLow)
		resp, err := app.HTTPClient.Request(&e2etesting.RequestOptions{
			Method: "GET",
			Path:   "/api/v1/servers/not-a-number",
			Headers: map[string]string{
				"Authorization": "Bearer " + token,
			},
		})
		require.NoError(t, err)
		assert.Equal(t, 400, resp.StatusCode)
	})

	t.Run("GET /api/v1/servers/:id/statistics returns 404 for unknown server", func(t *testing.T) {
		TagTest(t, "GET", "/api/v1/servers/:serverid/statistics", e2etesting.CategoryErrorHandler, e2etesting.ValueMedium)
		resp, err := app.HTTPClient.Request(&e2etesting.RequestOptions{
			Method: "GET",
			Path:   "/api/v1/servers/99999/statistics",
			Headers: map[string]string{
				"Authorization": "Bearer " + token,
			},
		})
		require.NoError(t, err)
		assert.Equal(t, 404, resp.StatusCode)
	})

	t.Run("GET /api/v1/servers/:id/statistics returns statistics", func(t *testing.T) {
		TagTest(t, "GET", "/api/v1/servers/:serverid/statistics", e2etesting.CategoryHappyPath, e2etesting.ValueMedium)
		resp, err := app.HTTPClient.Request(&e2etesting.RequestOptions{
			Method: "GET",
			Path:   "/api/v1/servers/" + Itoa(testServer.ID) + "/statistics",
			Headers: map[string]string{
				"Authorization": "Bearer " + token,
			},
		})
		require.NoError(t, err)
		assert.Equal(t, 200, resp.StatusCode)

		var statsResp response.Response[server.ServerStatisticsData]
		require.NoError(t, resp.GetJSON(&statsResp))
		assert.True(t, statsResp.Success)
		assert.Equal(t, server.StackStatistics{TotalStacks: 5, HealthyStacks: 1, StartingStacks: 1, UnhealthyStacks: 3}, statsResp.Data.Statistics, "an unknown status counts as unhealthy even when is_healthy says otherwise")
	})

	t.Run("GET /api/v1/admin/servers returns all servers", func(t *testing.T) {
		TagTest(t, "GET", "/api/v1/admin/servers", e2etesting.CategoryHappyPath, e2etesting.ValueMedium)
		resp, err := app.HTTPClient.Request(&e2etesting.RequestOptions{
			Method: "GET",
			Path:   "/api/v1/admin/servers",
			Headers: map[string]string{
				"Authorization": "Bearer " + token,
			},
		})
		require.NoError(t, err)
		assert.Equal(t, 200, resp.StatusCode)

		var serversResp response.Response[server.AdminListServersData]
		require.NoError(t, resp.GetJSON(&serversResp))
		assert.True(t, serversResp.Success)
		assert.NotEmpty(t, serversResp.Data.Servers)
	})

	t.Run("GET /api/v1/admin/servers/:id returns single server", func(t *testing.T) {
		TagTest(t, "GET", "/api/v1/admin/servers/:id", e2etesting.CategoryHappyPath, e2etesting.ValueMedium)
		resp, err := app.HTTPClient.Request(&e2etesting.RequestOptions{
			Method: "GET",
			Path:   "/api/v1/admin/servers/" + Itoa(testServer.ID),
			Headers: map[string]string{
				"Authorization": "Bearer " + token,
			},
		})
		require.NoError(t, err)
		assert.Equal(t, 200, resp.StatusCode)

		var serverResp response.Response[server.GetServerData]
		require.NoError(t, resp.GetJSON(&serverResp))
		assert.True(t, serverResp.Success)
		assert.Equal(t, testServer.ID, serverResp.Data.Server.ID)
		assert.Equal(t, "test-server-jwt", serverResp.Data.Server.Name)
	})

	t.Run("GET /api/v1/admin/servers/:id returns 404 for non-existent server", func(t *testing.T) {
		TagTest(t, "GET", "/api/v1/admin/servers/:id", e2etesting.CategoryErrorHandler, e2etesting.ValueMedium)
		resp, err := app.HTTPClient.Request(&e2etesting.RequestOptions{
			Method: "GET",
			Path:   "/api/v1/admin/servers/99999",
			Headers: map[string]string{
				"Authorization": "Bearer " + token,
			},
		})
		require.NoError(t, err)
		assert.Equal(t, 404, resp.StatusCode)
	})
}

func TestServerCRUDOperations(t *testing.T) {
	t.Parallel()
	app := SetupTestApp(t)

	user := &e2etesting.TestUser{
		Username: "serverscruduser",
		Email:    "serverscruduser@example.com",
		Password: "password123",
	}
	app.CreateAdminTestUser(t, user)

	loginResp, err := app.HTTPClient.Post("/api/v1/auth/login", auth.AuthLoginRequest{
		Username: user.Username,
		Password: user.Password,
	})
	require.NoError(t, err)
	require.Equal(t, 200, loginResp.StatusCode)

	var login response.Response[auth.AuthLoginData]
	require.NoError(t, loginResp.GetJSON(&login))
	token := login.Data.AccessToken

	var createdServerID uint

	crudAgent := NewMockAgent()
	t.Cleanup(crudAgent.Close)
	crudHost, crudPort, err := AgentHostAndPort(crudAgent.URL)
	require.NoError(t, err)

	t.Run("POST /api/v1/admin/servers creates a new server", func(t *testing.T) {
		TagTest(t, "POST", "/api/v1/admin/servers", e2etesting.CategoryHappyPath, e2etesting.ValueHigh)
		resp, err := app.HTTPClient.Request(&e2etesting.RequestOptions{
			Method: "POST",
			Path:   "/api/v1/admin/servers",
			Headers: map[string]string{
				"Authorization": "Bearer " + token,
				"Content-Type":  "application/json",
			},
			Body: map[string]interface{}{
				"name":                  "new-test-server",
				"description":           "A test server",
				"host":                  crudHost,
				"port":                  crudPort,
				"skip_ssl_verification": true,
				"access_token":          "test-token",
				"is_active":             true,
			},
		})
		require.NoError(t, err)
		assert.Equal(t, 201, resp.StatusCode)

		var serverResp response.Response[server.AdminCreateServerData]
		require.NoError(t, resp.GetJSON(&serverResp))
		assert.True(t, serverResp.Success)
		assert.Equal(t, "new-test-server", serverResp.Data.Server.Name)
		assert.Equal(t, "A test server", serverResp.Data.Server.Description)
		createdServerID = serverResp.Data.Server.ID
		app.SignMockAgentResponsesForServer(t, crudAgent, createdServerID)
	})

	t.Run("PUT /api/v1/admin/servers/:id updates a server", func(t *testing.T) {
		TagTest(t, "PUT", "/api/v1/admin/servers/:id", e2etesting.CategoryHappyPath, e2etesting.ValueHigh)
		require.NotZero(t, createdServerID, "server must be created first")

		resp, err := app.HTTPClient.Request(&e2etesting.RequestOptions{
			Method: "PUT",
			Path:   "/api/v1/admin/servers/" + Itoa(createdServerID),
			Headers: map[string]string{
				"Authorization": "Bearer " + token,
				"Content-Type":  "application/json",
			},
			Body: map[string]interface{}{
				"name":                  "updated-test-server",
				"description":           "Updated description",
				"host":                  crudHost,
				"port":                  crudPort,
				"skip_ssl_verification": true,
				"is_active":             false,
			},
		})
		require.NoError(t, err)
		assert.Equal(t, 200, resp.StatusCode)

		var serverResp response.Response[server.AdminUpdateServerData]
		require.NoError(t, resp.GetJSON(&serverResp))
		assert.True(t, serverResp.Success)
		assert.Equal(t, "updated-test-server", serverResp.Data.Server.Name)
		assert.Equal(t, "Updated description", serverResp.Data.Server.Description)
		assert.Equal(t, crudPort, serverResp.Data.Server.Port)
	})

	t.Run("DELETE /api/v1/admin/servers/:id deletes a server", func(t *testing.T) {
		TagTest(t, "DELETE", "/api/v1/admin/servers/:id", e2etesting.CategoryHappyPath, e2etesting.ValueHigh)
		require.NotZero(t, createdServerID, "server must be created first")

		resp, err := app.HTTPClient.Request(&e2etesting.RequestOptions{
			Method: "DELETE",
			Path:   "/api/v1/admin/servers/" + Itoa(createdServerID),
			Headers: map[string]string{
				"Authorization": "Bearer " + token,
			},
		})
		require.NoError(t, err)
		assert.Equal(t, 200, resp.StatusCode)

		var deleteResp response.Response[server.MessageData]
		require.NoError(t, resp.GetJSON(&deleteResp))
		assert.True(t, deleteResp.Success)
		assert.Equal(t, "Server deleted successfully", deleteResp.Data.Message)

		getResp, err := app.HTTPClient.Request(&e2etesting.RequestOptions{
			Method: "GET",
			Path:   "/api/v1/admin/servers/" + Itoa(createdServerID),
			Headers: map[string]string{
				"Authorization": "Bearer " + token,
			},
		})
		require.NoError(t, err)
		assert.Equal(t, 404, getResp.StatusCode)
	})
}

func TestServerTestConnection(t *testing.T) {
	t.Parallel()
	app := SetupTestApp(t)

	user := &e2etesting.TestUser{
		Username: "servertestuser",
		Email:    "servertestuser@example.com",
		Password: "password123",
	}
	app.CreateAdminTestUser(t, user)

	loginResp, err := app.HTTPClient.Post("/api/v1/auth/login", auth.AuthLoginRequest{
		Username: user.Username,
		Password: user.Password,
	})
	require.NoError(t, err)
	var login response.Response[auth.AuthLoginData]
	require.NoError(t, loginResp.GetJSON(&login))
	token := login.Data.AccessToken

	t.Run("POST /api/v1/admin/servers/:id/test succeeds with healthy agent", func(t *testing.T) {
		TagTest(t, "POST", "/api/v1/admin/servers/:id/test", e2etesting.CategoryHappyPath, e2etesting.ValueHigh)
		mockAgent, testServer := app.CreateTestServerWithAgent(t, "test-connection-server")
		mockAgent.RegisterJSONHandler("/api/health", map[string]string{"status": "ok"})

		resp, err := app.HTTPClient.Request(&e2etesting.RequestOptions{
			Method: "POST",
			Path:   "/api/v1/admin/servers/" + Itoa(testServer.ID) + "/test",
			Headers: map[string]string{
				"Authorization": "Bearer " + token,
			},
		})
		require.NoError(t, err)
		assert.Equal(t, 200, resp.StatusCode)
	})

	t.Run("POST /api/v1/admin/servers/:id/test fails with unhealthy agent", func(t *testing.T) {
		TagTest(t, "POST", "/api/v1/admin/servers/:id/test", e2etesting.CategoryErrorHandler, e2etesting.ValueMedium)
		mockAgent, testServer := app.CreateTestServerWithAgent(t, "test-connection-fail-server")
		mockAgent.SetError(500, "Internal Server Error")

		resp, err := app.HTTPClient.Request(&e2etesting.RequestOptions{
			Method: "POST",
			Path:   "/api/v1/admin/servers/" + Itoa(testServer.ID) + "/test",
			Headers: map[string]string{
				"Authorization": "Bearer " + token,
			},
		})
		require.NoError(t, err)
		assert.Equal(t, 503, resp.StatusCode)
	})
}

func TestServerEndpointsSessionAuth(t *testing.T) {
	t.Parallel()
	app := SetupTestApp(t)

	user := &e2etesting.TestUser{
		Username: "serverssessionuser",
		Email:    "serverssessionuser@example.com",
		Password: "password123",
	}
	app.CreateAdminTestUser(t, user)

	sessionClient := app.SessionHelper.SimulateLogin(t, app.AuthHelper, user.Username, user.Password)
	app.CreateTestServerWithAgent(t, "test-server-session")

	t.Run("GET /api/v1/servers works with session auth", func(t *testing.T) {
		TagTest(t, "GET", "/api/v1/servers", e2etesting.CategoryHappyPath, e2etesting.ValueMedium)
		resp, err := sessionClient.Get("/api/v1/servers")
		require.NoError(t, err)
		assert.Equal(t, 200, resp.StatusCode)

		var serversResp response.Response[server.ListServersData]
		require.NoError(t, resp.GetJSON(&serversResp))
		assert.True(t, serversResp.Success)
		assert.NotEmpty(t, serversResp.Data.Servers)
	})

	t.Run("GET /api/v1/admin/servers works with session auth", func(t *testing.T) {
		TagTest(t, "GET", "/api/v1/admin/servers", e2etesting.CategoryHappyPath, e2etesting.ValueMedium)
		resp, err := sessionClient.Get("/api/v1/admin/servers")
		require.NoError(t, err)
		assert.Equal(t, 200, resp.StatusCode)

		var serversResp response.Response[server.AdminListServersData]
		require.NoError(t, resp.GetJSON(&serversResp))
		assert.True(t, serversResp.Success)
		assert.NotEmpty(t, serversResp.Data.Servers)
	})
}

func TestServerEndpointsNoAuth(t *testing.T) {
	t.Parallel()
	app := SetupTestApp(t)

	t.Run("GET /api/v1/servers requires authentication", func(t *testing.T) {
		TagTest(t, "GET", "/api/v1/servers", e2etesting.CategoryNoAuth, e2etesting.ValueLow)
		resp, err := app.HTTPClient.Get("/api/v1/servers")
		require.NoError(t, err)
		assert.Equal(t, 401, resp.StatusCode)
	})

	t.Run("GET /api/v1/servers/:serverid requires authentication", func(t *testing.T) {
		TagTest(t, "GET", "/api/v1/servers/:serverid", e2etesting.CategoryNoAuth, e2etesting.ValueLow)
		resp, err := app.HTTPClient.Get("/api/v1/servers/1")
		require.NoError(t, err)
		assert.Equal(t, 401, resp.StatusCode)
	})

	t.Run("GET /api/v1/admin/servers requires authentication", func(t *testing.T) {
		TagTest(t, "GET", "/api/v1/admin/servers", e2etesting.CategoryNoAuth, e2etesting.ValueLow)
		resp, err := app.HTTPClient.Get("/api/v1/admin/servers")
		require.NoError(t, err)
		assert.Equal(t, 401, resp.StatusCode)
	})
}

func TestUserGetServerNonAdmin(t *testing.T) {
	t.Parallel()
	app := SetupTestApp(t)

	user := &e2etesting.TestUser{
		Username: "userserveraccessdenied",
		Email:    "userserveraccessdenied@example.com",
		Password: "password123",
	}
	app.AuthHelper.CreateTestUser(t, user)

	loginResp, err := app.HTTPClient.Post("/api/v1/auth/login", auth.AuthLoginRequest{
		Username: user.Username,
		Password: user.Password,
	})
	require.NoError(t, err)
	require.Equal(t, 200, loginResp.StatusCode)

	var login response.Response[auth.AuthLoginData]
	require.NoError(t, loginResp.GetJSON(&login))
	token := login.Data.AccessToken

	mockAgent, testServer := app.CreateTestServerWithAgent(t, "test-server-denied")
	mockAgent.RegisterJSONHandler("/api/health", map[string]string{"status": "ok"})

	t.Run("GET /api/v1/servers/:serverid returns 403 when user lacks access to an existing server", func(t *testing.T) {
		TagTest(t, "GET", "/api/v1/servers/:serverid", e2etesting.CategoryAuthorization, e2etesting.ValueHigh)
		resp, err := app.HTTPClient.Request(&e2etesting.RequestOptions{
			Method: "GET",
			Path:   "/api/v1/servers/" + Itoa(testServer.ID),
			Headers: map[string]string{
				"Authorization": "Bearer " + token,
			},
		})
		require.NoError(t, err)
		assert.Equal(t, 403, resp.StatusCode)
	})
}
