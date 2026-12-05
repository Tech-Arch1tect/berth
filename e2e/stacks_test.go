package e2e

import (
	"testing"

	"berth/internal/domain/auth"
	"berth/internal/domain/stack"
	"berth/internal/pkg/response"

	e2etesting "berth/e2e/internal/harness"
	"github.com/stretchr/testify/assert"
	"github.com/stretchr/testify/require"
)

func TestStackEndpointsJWT(t *testing.T) {
	t.Parallel()
	app := SetupTestApp(t)

	user := &e2etesting.TestUser{
		Username: "stacksjwtuser",
		Email:    "stacksjwtuser@example.com",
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

	mockAgent, testServer := app.CreateTestServerWithAgent(t, "test-server-stacks")

	mockAgent.RegisterJSONHandler("/api/stacks", []map[string]interface{}{
		{
			"name":               "test-stack",
			"path":               "/opt/compose/test-stack",
			"compose_file":       "docker-compose.yml",
			"is_healthy":         true,
			"total_containers":   2,
			"running_containers": 2,
		},
	})

	mockAgent.RegisterJSONHandler("/api/stacks/test-stack", map[string]interface{}{
		"name":         "test-stack",
		"path":         "/opt/compose/test-stack",
		"compose_file": "docker-compose.yml",
		"services": []map[string]interface{}{
			{
				"name":  "web",
				"image": "nginx:latest",
				"containers": []map[string]interface{}{
					{"name": "test-stack-web-1", "state": "running"},
				},
			},
		},
	})

	mockAgent.RegisterJSONHandler("/api/stacks/test-stack/networks", []map[string]interface{}{
		{"name": "test-stack_default", "driver": "bridge", "exists": true},
	})

	mockAgent.RegisterJSONHandler("/api/stacks/test-stack/volumes", []map[string]interface{}{
		{"name": "test-stack_data", "driver": "local", "exists": true},
	})

	mockAgent.RegisterJSONHandler("/api/stacks/test-stack/environment", map[string]interface{}{
		"web": []map[string]interface{}{
			{
				"service_name": "web",
				"variables": []map[string]interface{}{
					{"key": "NODE_ENV", "value": "production", "is_sensitive": false},
				},
			},
		},
	})

	mockAgent.RegisterJSONHandler("/api/stacks/test-stack/images", []map[string]interface{}{
		{
			"container_name": "test-stack-web-1",
			"image_id":       "sha256:abc123",
			"image_name":     "nginx:latest",
		},
	})

	mockAgent.RegisterJSONHandler("/api/stacks/test-stack/stats", map[string]interface{}{
		"stack_name":            "test-stack",
		"collected_at":          "2026-07-28T12:00:00Z",
		"sample_window_seconds": 1.0,
		"host": map[string]interface{}{
			"memory_total_bytes":     8589934592,
			"memory_available_bytes": 4294967296,
			"cpu_cores":              4,
			"load_1":                 1.5,
			"load_5":                 nil,
		},
		"containers": []map[string]interface{}{
			{
				"name":                     "test-stack-web-1",
				"service_name":             "web",
				"state":                    "running",
				"started_at":               "2026-07-28T11:00:00Z",
				"cpu_usage_cores":          0.25,
				"cpu_limit_cores":          0.5,
				"cpu_percent_of_limit":     50.0,
				"cpu_user_seconds":         12.5,
				"memory_working_set_bytes": 52428800,
				"memory_limit_bytes":       268435456,
				"memory_percent_of_limit":  19.53,
				"oom_kills":                2,
			},
			{
				"name":                     "test-stack-worker-1",
				"service_name":             "worker",
				"state":                    "running",
				"cpu_usage_cores":          0.1,
				"memory_working_set_bytes": 10485760,
				"memory_limit_bytes":       nil,
				"network_rx_bytes":         0,
			},
			{
				"name":         "test-stack-cron-1",
				"service_name": "cron",
				"state":        "exited",
			},
		},
	})

	t.Run("GET /api/v1/servers/:id/stacks returns stacks list", func(t *testing.T) {
		TagTest(t, "GET", "/api/v1/servers/:id/stacks", e2etesting.CategoryHappyPath, e2etesting.ValueMedium)
		resp, err := app.HTTPClient.Request(&e2etesting.RequestOptions{
			Method: "GET",
			Path:   "/api/v1/servers/" + Itoa(testServer.ID) + "/stacks",
			Headers: map[string]string{
				"Authorization": "Bearer " + token,
			},
		})
		require.NoError(t, err)
		assert.Equal(t, 200, resp.StatusCode)

		var stacksResp response.Response[stack.ListStacksData]
		require.NoError(t, resp.GetJSON(&stacksResp))
		assert.True(t, stacksResp.Success)
		assert.NotEmpty(t, stacksResp.Data.Stacks)
		assert.Equal(t, "test-stack", stacksResp.Data.Stacks[0].Name)
	})

	t.Run("GET /api/v1/servers/:serverid/stacks/:stackname returns stack details", func(t *testing.T) {
		TagTest(t, "GET", "/api/v1/servers/:serverid/stacks/:stackname", e2etesting.CategoryHappyPath, e2etesting.ValueMedium)
		resp, err := app.HTTPClient.Request(&e2etesting.RequestOptions{
			Method: "GET",
			Path:   "/api/v1/servers/" + Itoa(testServer.ID) + "/stacks/test-stack",
			Headers: map[string]string{
				"Authorization": "Bearer " + token,
			},
		})
		require.NoError(t, err)
		assert.Equal(t, 200, resp.StatusCode)
	})

	t.Run("GET /api/v1/servers/:serverid/stacks/:stackname/permissions returns permissions", func(t *testing.T) {
		TagTest(t, "GET", "/api/v1/servers/:serverid/stacks/:stackname/permissions", e2etesting.CategoryHappyPath, e2etesting.ValueMedium)
		resp, err := app.HTTPClient.Request(&e2etesting.RequestOptions{
			Method: "GET",
			Path:   "/api/v1/servers/" + Itoa(testServer.ID) + "/stacks/test-stack/permissions",
			Headers: map[string]string{
				"Authorization": "Bearer " + token,
			},
		})
		require.NoError(t, err)
		assert.Equal(t, 200, resp.StatusCode)

		var permsResp response.Response[stack.StackPermissionsData]
		require.NoError(t, resp.GetJSON(&permsResp))
		assert.True(t, permsResp.Success)
		assert.NotNil(t, permsResp.Data.Permissions)
	})

	t.Run("GET /api/v1/servers/:serverid/stacks/:stackname/networks returns networks", func(t *testing.T) {
		TagTest(t, "GET", "/api/v1/servers/:serverid/stacks/:stackname/networks", e2etesting.CategoryHappyPath, e2etesting.ValueMedium)
		resp, err := app.HTTPClient.Request(&e2etesting.RequestOptions{
			Method: "GET",
			Path:   "/api/v1/servers/" + Itoa(testServer.ID) + "/stacks/test-stack/networks",
			Headers: map[string]string{
				"Authorization": "Bearer " + token,
			},
		})
		require.NoError(t, err)
		assert.Equal(t, 200, resp.StatusCode)
	})

	t.Run("GET /api/v1/servers/:serverid/stacks/:stackname/volumes returns volumes", func(t *testing.T) {
		TagTest(t, "GET", "/api/v1/servers/:serverid/stacks/:stackname/volumes", e2etesting.CategoryHappyPath, e2etesting.ValueMedium)
		resp, err := app.HTTPClient.Request(&e2etesting.RequestOptions{
			Method: "GET",
			Path:   "/api/v1/servers/" + Itoa(testServer.ID) + "/stacks/test-stack/volumes",
			Headers: map[string]string{
				"Authorization": "Bearer " + token,
			},
		})
		require.NoError(t, err)
		assert.Equal(t, 200, resp.StatusCode)
	})

	t.Run("GET /api/v1/servers/:serverid/stacks/:stackname/environment returns environment", func(t *testing.T) {
		TagTest(t, "GET", "/api/v1/servers/:serverid/stacks/:stackname/environment", e2etesting.CategoryHappyPath, e2etesting.ValueMedium)
		resp, err := app.HTTPClient.Request(&e2etesting.RequestOptions{
			Method: "GET",
			Path:   "/api/v1/servers/" + Itoa(testServer.ID) + "/stacks/test-stack/environment",
			Headers: map[string]string{
				"Authorization": "Bearer " + token,
			},
		})
		require.NoError(t, err)
		assert.Equal(t, 200, resp.StatusCode)
	})

	t.Run("GET /api/v1/servers/:serverid/stacks/:stackname/images returns images", func(t *testing.T) {
		TagTest(t, "GET", "/api/v1/servers/:serverid/stacks/:stackname/images", e2etesting.CategoryHappyPath, e2etesting.ValueMedium)
		resp, err := app.HTTPClient.Request(&e2etesting.RequestOptions{
			Method: "GET",
			Path:   "/api/v1/servers/" + Itoa(testServer.ID) + "/stacks/test-stack/images",
			Headers: map[string]string{
				"Authorization": "Bearer " + token,
			},
		})
		require.NoError(t, err)
		assert.Equal(t, 200, resp.StatusCode)
	})

	t.Run("GET /api/v1/servers/:serverid/stacks/:stackname/stats returns stats", func(t *testing.T) {
		TagTest(t, "GET", "/api/v1/servers/:serverid/stacks/:stackname/stats", e2etesting.CategoryHappyPath, e2etesting.ValueMedium)
		resp, err := app.HTTPClient.Request(&e2etesting.RequestOptions{
			Method: "GET",
			Path:   "/api/v1/servers/" + Itoa(testServer.ID) + "/stacks/test-stack/stats",
			Headers: map[string]string{
				"Authorization": "Bearer " + token,
			},
		})
		require.NoError(t, err)
		assert.Equal(t, 200, resp.StatusCode)

		var statsResp response.Response[stack.StackStats]
		require.NoError(t, resp.GetJSON(&statsResp))
		assert.True(t, statsResp.Success)
		assert.Equal(t, "test-stack", statsResp.Data.StackName)

		require.NotNil(t, statsResp.Data.Host.MemoryTotalBytes)
		assert.Equal(t, uint64(8589934592), *statsResp.Data.Host.MemoryTotalBytes)
		require.NotNil(t, statsResp.Data.Host.CPUCores)
		assert.Equal(t, 4, *statsResp.Data.Host.CPUCores)
		assert.Nil(t, statsResp.Data.Host.Load5)
		require.Len(t, statsResp.Data.Containers, 3)

		limited := statsResp.Data.Containers[0]
		assert.Equal(t, "running", limited.State)
		require.NotNil(t, limited.StartedAt)
		require.NotNil(t, limited.CPULimitCores)
		assert.Equal(t, 0.5, *limited.CPULimitCores)
		require.NotNil(t, limited.MemoryLimitBytes)
		assert.Equal(t, uint64(268435456), *limited.MemoryLimitBytes)
		require.NotNil(t, limited.MemoryWorkingSetBytes)
		assert.Equal(t, uint64(52428800), *limited.MemoryWorkingSetBytes)
		require.NotNil(t, limited.OOMKills)
		assert.Equal(t, uint64(2), *limited.OOMKills)
		require.NotNil(t, limited.CPUUserSeconds)
		assert.Equal(t, 12.5, *limited.CPUUserSeconds)
		require.NotNil(t, limited.CPUUsageCores)
		assert.Equal(t, 0.25, *limited.CPUUsageCores)
		require.NotNil(t, limited.MemoryPercentOfLimit)
		assert.Equal(t, 19.53, *limited.MemoryPercentOfLimit)

		unlimited := statsResp.Data.Containers[1]
		assert.Nil(t, unlimited.MemoryLimitBytes)
		assert.Nil(t, unlimited.CPULimitCores)
		assert.Nil(t, unlimited.MemoryPercentOfLimit)
		assert.Nil(t, unlimited.CPUPercentOfLimit)
		require.NotNil(t, unlimited.NetworkRxBytes)
		assert.Equal(t, uint64(0), *unlimited.NetworkRxBytes)

		stopped := statsResp.Data.Containers[2]
		assert.Equal(t, "exited", stopped.State)
		assert.Nil(t, stopped.StartedAt)
		assert.Nil(t, stopped.MemoryWorkingSetBytes)
		assert.Nil(t, stopped.OOMKills)
	})
}

func TestStackEndpointsSessionAuth(t *testing.T) {
	t.Parallel()
	app := SetupTestApp(t)

	user := &e2etesting.TestUser{
		Username: "stackssessionuser",
		Email:    "stackssessionuser@example.com",
		Password: "password123",
	}
	app.CreateAdminTestUser(t, user)

	sessionClient := app.SessionHelper.SimulateLogin(t, app.AuthHelper, user.Username, user.Password)
	mockAgent, testServer := app.CreateTestServerWithAgent(t, "test-server-stacks-session")

	mockAgent.RegisterJSONHandler("/api/stacks", []map[string]interface{}{
		{"name": "session-test-stack", "is_healthy": true},
	})

	t.Run("GET /api/v1/servers/:id/stacks works with session auth", func(t *testing.T) {
		TagTest(t, "GET", "/api/v1/servers/:id/stacks", e2etesting.CategoryHappyPath, e2etesting.ValueMedium)
		resp, err := sessionClient.Get("/api/v1/servers/" + Itoa(testServer.ID) + "/stacks")
		require.NoError(t, err)
		assert.Equal(t, 200, resp.StatusCode)
	})
}

func TestStackEndpointsNoAuth(t *testing.T) {
	t.Parallel()
	app := SetupTestApp(t)

	mockAgent, testServer := app.CreateTestServerWithAgent(t, "test-server-noauth")
	mockAgent.RegisterJSONHandler("/api/stacks", []map[string]interface{}{})

	t.Run("GET /api/v1/servers/:id/stacks requires authentication", func(t *testing.T) {
		TagTest(t, "GET", "/api/v1/servers/:id/stacks", e2etesting.CategoryNoAuth, e2etesting.ValueLow)
		resp, err := app.HTTPClient.Get("/api/v1/servers/" + Itoa(testServer.ID) + "/stacks")
		require.NoError(t, err)
		assert.Equal(t, 401, resp.StatusCode)
	})
}
