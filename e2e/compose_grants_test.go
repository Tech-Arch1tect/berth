package e2e

import (
	"encoding/json"
	"fmt"
	"io"
	"net/http"
	"sort"
	"testing"

	"berth/internal/domain/apikey"
	"berth/internal/domain/rbac/permnames"
	"berth/internal/domain/security"
	"berth/internal/pkg/response"

	e2etesting "berth/e2e/internal/harness"

	"github.com/stretchr/testify/assert"
	"github.com/stretchr/testify/require"
)

const composeGrantsStackRoute = "/api/v1/admin/servers/:serverid/stacks/:stackname/compose-grants"
const composeGrantsOverviewRoute = "/api/v1/admin/servers/:serverid/compose-grants"

type composeGrantsFixture struct {
	app         *TestApp
	agent       *MockAgent
	serverID    uint
	adminClient *e2etesting.HTTPClient
	adminJWT    string
}

func setupComposeGrants(t *testing.T, prefix string) composeGrantsFixture {
	t.Helper()
	app := SetupTestApp(t)
	admin := &e2etesting.TestUser{Username: prefix + "-admin", Email: prefix + "-admin@example.com", Password: "password123"}
	app.CreateAdminTestUser(t, admin)
	agent, srv := app.CreateTestServerWithAgent(t, prefix+"-server")
	agent.RegisterJSONHandler("/api/compose-grants", map[string]any{
		"ceiling": []string{"networks"},
		"stacks": []map[string]any{
			{"name": "app-a", "grants": map[string]any{"networks": []string{"proxy"}}, "ceiling": []string{"networks"}, "violations": []any{}},
			{"name": "app-b", "grants": map[string]any{}, "ceiling": []string{"networks"}, "violations": []any{map[string]any{"service": "web", "key": "cap_add", "value": "NET_ADMIN"}}},
			{"name": "other", "grants": map[string]any{}, "ceiling": []string{"networks"}, "violations": []any{}},
		},
	})
	return composeGrantsFixture{
		app:         app,
		agent:       agent,
		serverID:    srv.ID,
		adminClient: app.SessionHelper.SimulateLogin(t, app.AuthHelper, admin.Username, admin.Password),
		adminJWT:    app.AuthHelper.JWTLogin(t, admin.Username, admin.Password),
	}
}

func (f composeGrantsFixture) request(t *testing.T, method, path, bearer string, body any) *e2etesting.Response {
	t.Helper()
	resp, err := f.app.HTTPClient.Request(&e2etesting.RequestOptions{
		Method: method, Path: fmt.Sprintf("/api/v1/admin/servers/%d%s", f.serverID, path),
		Body: body, Headers: map[string]string{"Authorization": "Bearer " + bearer},
	})
	require.NoError(t, err)
	return resp
}

func (f composeGrantsFixture) adminKey(t *testing.T, name string, scopes map[string]string) string {
	t.Helper()
	created, err := f.adminClient.Post("/api/v1/api-keys", map[string]any{"name": name})
	require.NoError(t, err)
	var key response.Response[apikey.CreateAPIKeyData]
	require.NoError(t, created.GetJSON(&key))
	for permission, pattern := range scopes {
		scope := map[string]any{"stack_pattern": pattern, "permission": permission}
		if permission == permnames.StacksRead {
			scope["server_id"] = f.serverID
		}
		resp, err := f.adminClient.Post("/api/v1/api-keys/"+Itoa(key.Data.APIKey.ID)+"/scopes", scope)
		require.NoError(t, err)
		require.Equal(t, http.StatusCreated, resp.StatusCode, resp.GetString())
	}
	return key.Data.PlainKey
}

func overviewStackNames(t *testing.T, resp *e2etesting.Response) []string {
	t.Helper()
	require.Equal(t, http.StatusOK, resp.StatusCode, resp.GetString())
	var overview response.Response[struct {
		Ceiling []string `json:"ceiling"`
		Stacks  []struct {
			Name string `json:"name"`
		} `json:"stacks"`
	}]
	require.NoError(t, resp.GetJSON(&overview))
	assert.Equal(t, []string{"networks"}, overview.Data.Ceiling)
	names := []string{}
	for _, stack := range overview.Data.Stacks {
		names = append(names, stack.Name)
	}
	sort.Strings(names)
	return names
}

func TestComposeGrantsOverviewShowsOnlyStacksTheCallerAndKeyCanRead(t *testing.T) {
	t.Parallel()
	f := setupComposeGrants(t, "cg-overview")
	TagTest(t, "GET", composeGrantsOverviewRoute, e2etesting.CategoryAuthorization, e2etesting.ValueHigh)

	assert.Equal(t, []string{"app-a", "app-b", "other"}, overviewStackNames(t, f.request(t, http.MethodGet, "/compose-grants", f.adminJWT, nil)))

	narrowKey := f.adminKey(t, "cg-narrow", map[string]string{permnames.AdminServersRead: "*", permnames.StacksRead: "app-*"})
	assert.Equal(t, []string{"app-a", "app-b"}, overviewStackNames(t, f.request(t, http.MethodGet, "/compose-grants", narrowKey, nil)))

	noStacksKey := f.adminKey(t, "cg-nostacks", map[string]string{permnames.AdminServersRead: "*"})
	assert.Empty(t, overviewStackNames(t, f.request(t, http.MethodGet, "/compose-grants", noStacksKey, nil)))

	stacksOnlyKey := f.adminKey(t, "cg-stacksonly", map[string]string{permnames.StacksRead: "*"})
	assert.Equal(t, http.StatusForbidden, f.request(t, http.MethodGet, "/compose-grants", stacksOnlyKey, nil).StatusCode)

	regular := &e2etesting.TestUser{Username: "cg-overview-user", Email: "cg-overview-user@example.com", Password: "password123"}
	f.app.AuthHelper.CreateTestUser(t, regular)
	regularJWT := f.app.AuthHelper.JWTLogin(t, regular.Username, regular.Password)
	assert.Equal(t, http.StatusForbidden, f.request(t, http.MethodGet, "/compose-grants", regularJWT, nil).StatusCode)
}

func TestComposeGrantsStackRoutesNeedAdminAndStackScope(t *testing.T) {
	t.Parallel()
	f := setupComposeGrants(t, "cg-stack")
	TagTest(t, "GET", composeGrantsStackRoute, e2etesting.CategoryAuthorization, e2etesting.ValueHigh)
	TagTest(t, "PUT", composeGrantsStackRoute, e2etesting.CategoryAuthorization, e2etesting.ValueHigh)
	status := map[string]any{"grants": map[string]any{}, "ceiling": []string{"networks"}, "violations": []any{}}
	f.agent.RegisterJSONHandler("/api/stacks/app-a/compose-grants", status)
	f.agent.RegisterJSONHandler("/api/stacks/other/compose-grants", status)

	assert.Equal(t, http.StatusOK, f.request(t, http.MethodGet, "/stacks/app-a/compose-grants", f.adminJWT, nil).StatusCode)

	readKey := f.adminKey(t, "cg-read", map[string]string{permnames.AdminServersRead: "*", permnames.StacksRead: "app-*"})
	assert.Equal(t, http.StatusOK, f.request(t, http.MethodGet, "/stacks/app-a/compose-grants", readKey, nil).StatusCode)
	assert.Equal(t, http.StatusForbidden, f.request(t, http.MethodGet, "/stacks/other/compose-grants", readKey, nil).StatusCode)
	assert.Equal(t, http.StatusForbidden, f.request(t, http.MethodPut, "/stacks/app-a/compose-grants", readKey, map[string]any{}).StatusCode)

	adminOnlyKey := f.adminKey(t, "cg-adminonly", map[string]string{permnames.AdminServersWrite: "*", permnames.AdminServersRead: "*"})
	assert.Equal(t, http.StatusForbidden, f.request(t, http.MethodGet, "/stacks/app-a/compose-grants", adminOnlyKey, nil).StatusCode)
	assert.Equal(t, http.StatusForbidden, f.request(t, http.MethodPut, "/stacks/app-a/compose-grants", adminOnlyKey, map[string]any{}).StatusCode)

	regular := &e2etesting.TestUser{Username: "cg-stack-user", Email: "cg-stack-user@example.com", Password: "password123"}
	f.app.AuthHelper.CreateTestUser(t, regular)
	regularJWT := f.app.AuthHelper.JWTLogin(t, regular.Username, regular.Password)
	assert.Equal(t, http.StatusForbidden, f.request(t, http.MethodGet, "/stacks/app-a/compose-grants", regularJWT, nil).StatusCode)
	assert.Equal(t, http.StatusForbidden, f.request(t, http.MethodPut, "/stacks/app-a/compose-grants", regularJWT, map[string]any{}).StatusCode)
	f.agent.AssertNotCalled(t, http.MethodPut, "/compose-grants")
}

func TestComposeGrantsChangesReachTheAgentAndAreAudited(t *testing.T) {
	t.Parallel()
	f := setupComposeGrants(t, "cg-put")
	TagTest(t, "PUT", composeGrantsStackRoute, e2etesting.CategoryHappyPath, e2etesting.ValueHigh)

	stored := `{"networks":["old"]}`
	received := make(chan string, 4)
	f.agent.RegisterHandler("/api/stacks/web/compose-grants", func(w http.ResponseWriter, r *http.Request) {
		if r.Method == http.MethodPut {
			body, _ := io.ReadAll(r.Body)
			received <- string(body)
			stored = string(body)
		}
		w.Header().Set("Content-Type", "application/json")
		_, _ = fmt.Fprintf(w, `{"grants":%s,"ceiling":["networks"],"violations":[]}`, stored)
	})

	set := f.request(t, http.MethodPut, "/stacks/web/compose-grants", f.adminJWT, map[string]any{"networks": []string{"proxy"}})
	require.Equal(t, http.StatusOK, set.StatusCode, set.GetString())
	var forwarded map[string]any
	require.NoError(t, json.Unmarshal([]byte(<-received), &forwarded))
	assert.Equal(t, []any{"proxy"}, forwarded["networks"])
	assert.Contains(t, set.GetString(), `"proxy"`)

	var logs []security.SecurityAuditLog
	require.NoError(t, f.app.DB.Where("event_type = ?", security.EventStackComposeGrantsUpdated).Find(&logs).Error)
	require.Len(t, logs, 1)
	assert.True(t, logs[0].Success)
	assert.Equal(t, "web", logs[0].StackName)
	var metadata struct {
		Before    struct{ Networks []string } `json:"before"`
		Requested struct{ Networks []string } `json:"requested"`
	}
	require.NoError(t, json.Unmarshal([]byte(logs[0].Metadata), &metadata))
	assert.Equal(t, []string{"old"}, metadata.Before.Networks)
	assert.Equal(t, []string{"proxy"}, metadata.Requested.Networks)

	unknown := f.request(t, http.MethodPut, "/stacks/web/compose-grants", f.adminJWT, map[string]any{"network": []string{"proxy"}})
	assert.Equal(t, http.StatusBadRequest, unknown.StatusCode)
	assert.Len(t, received, 0)

	f.agent.SetError(http.StatusBadRequest, `{"error":"grant type host_paths is not allowed on this server"}`)
	refused := f.request(t, http.MethodPut, "/stacks/web/compose-grants", f.adminJWT, map[string]any{"host_paths": []map[string]any{{"path": "/srv"}}})
	assert.Equal(t, http.StatusBadRequest, refused.StatusCode)
	assert.Contains(t, refused.GetString(), "host_paths is not allowed")
	logs = nil
	require.NoError(t, f.app.DB.Where("event_type = ? AND success = ?", security.EventStackComposeGrantsUpdated, false).Find(&logs).Error)
	require.Len(t, logs, 1)
	assert.Contains(t, logs[0].FailureReason, "host_paths is not allowed")

	f.agent.SetError(http.StatusUnprocessableEntity, `{"error":"the grants file of this stack cannot be read"}`)
	unreadable := f.request(t, http.MethodGet, "/stacks/web/compose-grants", f.adminJWT, nil)
	assert.Equal(t, http.StatusUnprocessableEntity, unreadable.StatusCode)
	assert.Contains(t, unreadable.GetString(), "cannot be read")

	f.agent.SetError(http.StatusNotFound, `{"error":"stack not found"}`)
	assert.Equal(t, http.StatusNotFound, f.request(t, http.MethodGet, "/stacks/web/compose-grants", f.adminJWT, nil).StatusCode)

	f.agent.SetError(http.StatusInternalServerError, `{"error":"/var/lib/berth-agent/grants: permission denied"}`)
	internal := f.request(t, http.MethodGet, "/stacks/web/compose-grants", f.adminJWT, nil)
	assert.Equal(t, http.StatusInternalServerError, internal.StatusCode)
	assert.NotContains(t, internal.GetString(), "/var/lib/berth-agent")
}
