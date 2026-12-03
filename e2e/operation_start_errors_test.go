package e2e

import (
	"net/http"
	"testing"

	"berth/internal/pkg/response"

	e2etesting "berth/e2e/internal/harness"

	"github.com/stretchr/testify/assert"
	"github.com/stretchr/testify/require"
)

func TestStartOperationErrorResponses(t *testing.T) {
	t.Parallel()
	app := SetupTestApp(t)
	admin := &e2etesting.TestUser{Username: "opserrors", Email: "opserrors@example.com", Password: "password123"}
	app.CreateAdminTestUser(t, admin)
	token := app.AuthHelper.JWTLogin(t, admin.Username, admin.Password)

	start := func(serverID uint, stack string) (int, response.Response[struct{}]) {
		resp, err := app.HTTPClient.Request(&e2etesting.RequestOptions{
			Method:  http.MethodPost,
			Path:    "/api/v1/servers/" + Itoa(serverID) + "/stacks/" + stack + "/operations",
			Headers: map[string]string{"Authorization": "Bearer " + token},
			Body:    map[string]any{"command": "up"},
		})
		require.NoError(t, err)
		var body response.Response[struct{}]
		require.NoError(t, resp.GetJSON(&body), resp.GetString())
		return resp.StatusCode, body
	}

	agent, srv := app.CreateTestServerWithAgent(t, "ops-errors")
	agent.RegisterJSON("/api/stacks/refused/operations", http.StatusBadRequest, map[string]string{
		"error": "Invalid operation request: scale for web exceeds the limit of 20",
	})
	agent.RegisterJSON("/api/stacks/busy/operations", http.StatusConflict, map[string]string{
		"error": "backup repository is busy",
	})
	agent.RegisterJSON("/api/stacks/broken/operations", http.StatusInternalServerError, map[string]string{
		"error": "open /opt/stacks/broken/docker-compose.yml: permission denied",
	})

	t.Run("agent refusal is returned with its message", func(t *testing.T) {
		status, body := start(srv.ID, "refused")
		assert.Equal(t, http.StatusBadRequest, status)
		assert.Equal(t, "Invalid operation request: scale for web exceeds the limit of 20", body.Error.Message)
	})

	t.Run("agent conflict is returned as a conflict", func(t *testing.T) {
		status, body := start(srv.ID, "busy")
		assert.Equal(t, http.StatusConflict, status)
		assert.Equal(t, "backup repository is busy", body.Error.Message)
	})

	t.Run("agent failure detail stays on the server", func(t *testing.T) {
		status, body := start(srv.ID, "broken")
		assert.Equal(t, http.StatusInternalServerError, status)
		assert.Equal(t, "Failed to start operation", body.Error.Message)
	})

	t.Run("unreachable agent detail stays on the server", func(t *testing.T) {
		gone, goneSrv := app.CreateTestServerWithAgent(t, "ops-errors-gone")
		gone.Close()
		status, body := start(goneSrv.ID, "anything")
		assert.Equal(t, http.StatusInternalServerError, status)
		assert.Equal(t, "Failed to start operation", body.Error.Message)
	})
}
