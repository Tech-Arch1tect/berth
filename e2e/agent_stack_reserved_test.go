package e2e

import (
	"net/http"
	"testing"

	"berth/internal/domain/apikey"
	"berth/internal/domain/rbac/permnames"
	"berth/internal/pkg/response"

	e2etesting "berth/e2e/internal/harness"

	"github.com/stretchr/testify/assert"
	"github.com/stretchr/testify/require"
)

func TestAgentStackIsReservedForAdmins(t *testing.T) {
	t.Parallel()
	app := SetupTestApp(t)
	admin := &e2etesting.TestUser{Username: "agent-stack-admin", Email: "agent-stack-admin@example.com", Password: "password123"}
	app.CreateAdminTestUser(t, admin)
	adminClient := app.SessionHelper.SimulateLogin(t, app.AuthHelper, admin.Username, admin.Password)
	adminJWT := app.AuthHelper.JWTLogin(t, admin.Username, admin.Password)

	mockAgent, srv := app.CreateTestServerWithAgent(t, "agent-stack-server")
	mockAgent.RegisterJSONHandler("/api/stacks", []map[string]any{
		{"name": "app", "status": "running"},
		{"name": "berth-agent", "status": "running"},
	})
	for _, name := range []string{"app", "berth-agent"} {
		mockAgent.RegisterJSONHandler("/api/stacks/"+name, map[string]any{"name": name, "status": "running"})
		mockAgent.RegisterJSONHandler("/api/stacks/"+name+"/files/read", map[string]any{"path": ".env", "content": "x", "size": 1})
	}

	user := setupDoubleScopeFixture(t, app, adminClient, "agent-stack-user", permnames.FilesRead, srv.ID)
	base := "/api/v1/servers/" + Itoa(srv.ID) + "/stacks"
	get := func(path, bearer string) *e2etesting.Response {
		resp, err := app.HTTPClient.Request(&e2etesting.RequestOptions{
			Method: http.MethodGet, Path: base + path,
			Headers: map[string]string{"Authorization": "Bearer " + bearer},
		})
		require.NoError(t, err)
		return resp
	}
	listed := func(resp *e2etesting.Response) []string {
		require.Equal(t, http.StatusOK, resp.StatusCode, resp.GetString())
		var body response.Response[struct {
			Stacks []struct {
				Name string `json:"name"`
			} `json:"stacks"`
		}]
		require.NoError(t, resp.GetJSON(&body))
		names := []string{}
		for _, stack := range body.Data.Stacks {
			names = append(names, stack.Name)
		}
		return names
	}
	TagTest(t, "GET", "/api/v1/servers/:serverid/stacks/:stackname", e2etesting.CategoryAuthorization, e2etesting.ValueHigh)
	TagTest(t, "GET", "/api/v1/servers/:serverid/stacks", e2etesting.CategoryAuthorization, e2etesting.ValueHigh)

	for name, bearer := range map[string]string{"role": user.userJWT, "api key": user.plainKey} {
		assert.Equal(t, []string{"app"}, listed(get("", bearer)), name)
		assert.Equal(t, http.StatusOK, get("/app", bearer).StatusCode, name)
		assert.Equal(t, http.StatusForbidden, get("/berth-agent", bearer).StatusCode, name)
		assert.Equal(t, http.StatusForbidden, get("/berth-agent/files/read?path=.env", bearer).StatusCode, name)
		permissions := get("/berth-agent/permissions", bearer)
		assert.NotContains(t, permissions.GetString(), permnames.FilesRead, name)
	}
	mockAgent.AssertNotCalled(t, http.MethodGet, "/api/stacks/berth-agent/files")

	assert.ElementsMatch(t, []string{"app", "berth-agent"}, listed(get("", adminJWT)))
	assert.Equal(t, http.StatusOK, get("/berth-agent", adminJWT).StatusCode)

	created, err := adminClient.Post("/api/v1/api-keys", map[string]any{"name": "agent-stack-admin-key"})
	require.NoError(t, err)
	var key response.Response[apikey.CreateAPIKeyData]
	require.NoError(t, created.GetJSON(&key))
	scoped, err := adminClient.Post("/api/v1/api-keys/"+Itoa(key.Data.APIKey.ID)+"/scopes", map[string]any{
		"server_id": srv.ID, "stack_pattern": "app", "permission": permnames.StacksRead,
	})
	require.NoError(t, err)
	require.Equal(t, http.StatusCreated, scoped.StatusCode, scoped.GetString())
	assert.Equal(t, http.StatusForbidden, get("/berth-agent", key.Data.PlainKey).StatusCode)
	assert.Equal(t, http.StatusOK, get("/app", key.Data.PlainKey).StatusCode)
}
