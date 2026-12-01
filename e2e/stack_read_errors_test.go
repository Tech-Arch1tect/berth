package e2e

import (
	"fmt"
	"net/http"
	"testing"

	"berth/internal/pkg/response"

	e2etesting "berth/e2e/internal/harness"

	"github.com/stretchr/testify/assert"
	"github.com/stretchr/testify/require"
)

func TestStackReadsExplainWhyTheComposeFilesCannotBeUsed(t *testing.T) {
	t.Parallel()
	app := SetupTestApp(t)
	token := jwtLogin(t, app, "stackreaderrors", "stackreaderrors@example.com", "password123", true)
	agent, srv := app.CreateTestServerWithAgent(t, "stack-read-errors-server")
	base := fmt.Sprintf("/api/v1/servers/%d/stacks/demo", srv.ID)

	routes := map[string]string{
		"/api/v1/servers/:serverid/stacks/:stackname":             "",
		"/api/v1/servers/:serverid/stacks/:stackname/networks":    "/networks",
		"/api/v1/servers/:serverid/stacks/:stackname/volumes":     "/volumes",
		"/api/v1/servers/:serverid/stacks/:stackname/environment": "/environment",
		"/api/v1/servers/:serverid/stacks/:stackname/images":      "/images",
		"/api/v1/servers/:serverid/stacks/:stackname/compose":     "/compose",
		"/api/v1/servers/:serverid/stacks/:stackname/logs":        "/logs",
	}
	reason := "stack 'demo': more than one compose file found, keep only one: compose.yaml, docker-compose.yml"

	for route, suffix := range routes {
		TagTest(t, "GET", route, e2etesting.CategoryErrorHandler, e2etesting.ValueHigh)
		get := func() *e2etesting.Response {
			resp, err := app.HTTPClient.Request(&e2etesting.RequestOptions{
				Method:  http.MethodGet,
				Path:    base + suffix,
				Headers: map[string]string{"Authorization": "Bearer " + token},
			})
			require.NoError(t, err)
			return resp
		}

		agent.SetError(http.StatusUnprocessableEntity, fmt.Sprintf(`{"error":%q}`, reason))
		resp := get()
		require.Equal(t, http.StatusUnprocessableEntity, resp.StatusCode, "%s: %s", route, resp.GetString())
		var rejected response.Response[struct{}]
		require.NoError(t, resp.GetJSON(&rejected))
		require.NotNil(t, rejected.Error, route)
		assert.Equal(t, reason, rejected.Error.Message, route)

		agent.SetError(http.StatusNotFound, `{"error":"stack not found: demo"}`)
		resp = get()
		assert.Equal(t, http.StatusNotFound, resp.StatusCode, "%s: %s", route, resp.GetString())

		agent.SetError(http.StatusInternalServerError, `{"error":"open /opt/stacks/demo/compose.yaml: permission denied"}`)
		resp = get()
		assert.Equal(t, http.StatusInternalServerError, resp.StatusCode, route)
		assert.NotContains(t, resp.GetString(), "/opt/stacks", "%s: an internal agent failure must not reach the caller", route)
	}
}

func TestContainerLogsOutsideTheStackAnswerNotFound(t *testing.T) {
	t.Parallel()
	app := SetupTestApp(t)
	token := jwtLogin(t, app, "containerlogsoutside", "containerlogsoutside@example.com", "password123", true)
	agent, srv := app.CreateTestServerWithAgent(t, "container-logs-outside-server")

	TagTest(t, "GET", "/api/v1/servers/:serverid/stacks/:stackname/containers/:containerName/logs", e2etesting.CategoryErrorHandler, e2etesting.ValueHigh)

	agent.SetError(http.StatusForbidden, `{"error":"container other-web-1 does not belong to stack demo"}`)
	resp, err := app.HTTPClient.Request(&e2etesting.RequestOptions{
		Method:  http.MethodGet,
		Path:    fmt.Sprintf("/api/v1/servers/%d/stacks/demo/containers/other-web-1/logs", srv.ID),
		Headers: map[string]string{"Authorization": "Bearer " + token},
	})
	require.NoError(t, err)
	require.Equal(t, http.StatusNotFound, resp.StatusCode, resp.GetString())
	var notFound response.Response[struct{}]
	require.NoError(t, resp.GetJSON(&notFound))
	require.NotNil(t, notFound.Error)
	assert.Equal(t, "Container not found in this stack", notFound.Error.Message)
}
