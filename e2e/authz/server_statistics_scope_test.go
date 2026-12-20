package authz

import (
	"net/http"
	"testing"

	"berth/e2e"
	"berth/internal/domain/rbac/permnames"
	"berth/internal/domain/server"
	"berth/internal/pkg/response"

	e2etesting "berth/e2e/internal/harness"

	"github.com/stretchr/testify/assert"
	"github.com/stretchr/testify/require"
)

func TestServerStatisticsCountOnlyStacksTheCallerMaySee(t *testing.T) {
	t.Parallel()
	app := e2e.SetupTestApp(t)
	f := NewAuthzFixture(t, app)
	f.Agent.RegisterJSONHandler("/api/stacks", []map[string]any{
		{"name": "app-web", "status": "healthy", "is_healthy": true},
		{"name": "app-db", "status": "unhealthy", "is_healthy": false},
		{"name": "app-worker", "status": "starting", "is_healthy": false},
		{"name": "billing", "status": "healthy", "is_healthy": true},
		{"name": "berth-agent", "status": "healthy", "is_healthy": true},
	})
	sid := f.Server.ID
	reader, jwt, _ := f.UserWithRole("stats-reader", f.Server, permnames.StacksRead, "*")
	key := f.APIKeyFor(reader, "stats-key", []ScopeSpec{
		{Permission: permnames.ServersRead, ServerID: &sid},
		{Permission: permnames.StacksRead, ServerID: &sid, StackPattern: "app-*"},
	})

	statistics := func(credential string) server.StackStatistics {
		resp, err := app.HTTPClient.Request(&e2etesting.RequestOptions{
			Method:  http.MethodGet,
			Path:    "/api/v1/servers/" + e2e.Itoa(sid) + "/statistics",
			Headers: map[string]string{"Authorization": "Bearer " + credential},
		})
		require.NoError(t, err)
		require.Equal(t, http.StatusOK, resp.StatusCode, resp.GetString())
		var body response.Response[server.ServerStatisticsData]
		require.NoError(t, resp.GetJSON(&body))
		return body.Data.Statistics
	}

	assert.Equal(t, server.StackStatistics{TotalStacks: 4, HealthyStacks: 2, StartingStacks: 1, UnhealthyStacks: 1}, statistics(jwt), "role covers every stack except the reserved agent stack")
	assert.Equal(t, server.StackStatistics{TotalStacks: 3, HealthyStacks: 1, StartingStacks: 1, UnhealthyStacks: 1}, statistics(key), "the key is limited to app-*")
}
