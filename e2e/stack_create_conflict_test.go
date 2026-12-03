package e2e

import (
	"net/http"
	"testing"

	e2etesting "berth/e2e/internal/harness"

	"github.com/stretchr/testify/assert"
	"github.com/stretchr/testify/require"
)

func TestStackCreateReportsWhyTheAgentRefusedTheName(t *testing.T) {
	t.Parallel()
	app := SetupTestApp(t)
	admin := &e2etesting.TestUser{Username: "stack-create-conflict", Email: "stack-create-conflict@example.com", Password: "password123"}
	app.CreateAdminTestUser(t, admin)
	client := app.SessionHelper.SimulateLogin(t, app.AuthHelper, admin.Username, admin.Password)
	mockAgent, srv := app.CreateTestServerWithAgent(t, "stack-create-conflict-server")
	reason := "stack name has leftover data: 'old' still has secrets or backups from a removed stack; an admin must remove them from the agent host before the name can be used again"
	mockAgent.RegisterHandler("/api/stacks", func(w http.ResponseWriter, r *http.Request) {
		w.Header().Set("Content-Type", "application/json")
		w.WriteHeader(http.StatusConflict)
		_, _ = w.Write([]byte(`{"error":"` + reason + `"}`))
	})
	TagTest(t, "POST", "/api/v1/servers/:serverid/stacks", e2etesting.CategoryErrorHandler, e2etesting.ValueMedium)

	resp, err := client.Post("/api/v1/servers/"+Itoa(srv.ID)+"/stacks", map[string]any{"name": "old"})
	require.NoError(t, err)
	assert.Equal(t, http.StatusConflict, resp.StatusCode, resp.GetString())
	assert.Contains(t, resp.GetString(), "still has secrets or backups from a removed stack")
}
