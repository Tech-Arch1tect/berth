package e2e

import (
	"fmt"
	"net/http"
	"testing"

	e2etesting "berth/e2e/internal/harness"

	"github.com/stretchr/testify/assert"
	"github.com/stretchr/testify/require"
)

func TestStackRoutesReportAMissingStackAsNotFound(t *testing.T) {
	t.Parallel()
	app := SetupTestApp(t)
	token := jwtLogin(t, app, "stacknotfound", "stacknotfound@example.com", "password123", true)
	agent, srv := app.CreateTestServerWithAgent(t, "stack-not-found-server")

	TagTest(t, "GET", "/api/v1/servers/:serverid/stacks/:stackname", e2etesting.CategoryErrorHandler, e2etesting.ValueHigh)

	routes := []struct{ method, suffix string }{
		{http.MethodGet, ""},
		{http.MethodGet, "/images"},
		{http.MethodGet, "/networks"},
		{http.MethodGet, "/volumes"},
		{http.MethodGet, "/environment"},
		{http.MethodGet, "/compose"},
		{http.MethodPatch, "/compose"},
	}
	for _, agentStatus := range []struct {
		code, want int
	}{
		{http.StatusNotFound, http.StatusNotFound},
		{http.StatusInternalServerError, http.StatusInternalServerError},
	} {
		agent.SetError(agentStatus.code, `{"error":"stack not found: missing"}`)
		for _, route := range routes {
			path := fmt.Sprintf("/api/v1/servers/%d/stacks/missing%s", srv.ID, route.suffix)
			resp, err := app.HTTPClient.Request(&e2etesting.RequestOptions{
				Method:  route.method,
				Path:    path,
				Body:    map[string]any{"changes": map[string]any{"delete_services": []string{"web"}}},
				Headers: map[string]string{"Authorization": "Bearer " + token},
			})
			require.NoError(t, err)
			assert.Equal(t, agentStatus.want, resp.StatusCode, "agent %d: %s %s: %s", agentStatus.code, route.method, path, resp.GetString())
		}
	}
}
