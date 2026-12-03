package authz

import (
	"net/http"
	"testing"

	"berth/e2e"
	"berth/internal/domain/rbac/permnames"
	"berth/internal/domain/stack"
	"berth/internal/pkg/response"

	e2etesting "berth/e2e/internal/harness"

	"github.com/stretchr/testify/assert"
	"github.com/stretchr/testify/require"
)

func TestAPIKeyWithBroaderPatternStaysWithinOwnerRole(t *testing.T) {
	t.Parallel()
	app := e2e.SetupTestApp(t)
	f := NewAuthzFixture(t, app)
	f.Agent.RegisterJSONHandler("/api/stacks", []map[string]any{
		{"name": "app-web", "is_healthy": true},
		{"name": "billing", "is_healthy": true},
	})
	sid := f.Server.ID
	owner, _, _ := f.UserWithRole("narrow-owner", f.Server, permnames.StacksRead, "app-*")
	key := f.APIKeyFor(owner, "broad-key", []ScopeSpec{
		{Permission: permnames.StacksRead, ServerID: &sid, StackPattern: "*"},
	})
	base := "/api/v1/servers/" + e2e.Itoa(sid) + "/stacks"

	resp, err := app.HTTPClient.Request(&e2etesting.RequestOptions{
		Method:  http.MethodGet,
		Path:    base,
		Headers: map[string]string{"Authorization": "Bearer " + key},
	})
	require.NoError(t, err)
	require.Equal(t, http.StatusOK, resp.StatusCode, resp.GetString())
	var list response.Response[stack.ListStacksData]
	require.NoError(t, resp.GetJSON(&list))
	names := make([]string, 0, len(list.Data.Stacks))
	for _, s := range list.Data.Stacks {
		names = append(names, s.Name)
	}
	assert.Equal(t, []string{"app-web"}, names)

	assertStatus(t, app, &e2etesting.RequestOptions{Method: http.MethodGet, Path: base + "/billing"}, bearer(key), http.StatusForbidden)
}
