package e2e

import (
	"fmt"
	"io"
	"net/http"
	"testing"

	"berth/internal/pkg/response"

	e2etesting "berth/e2e/internal/harness"

	"github.com/stretchr/testify/assert"
	"github.com/stretchr/testify/require"
)

func TestComposeUpdatePassesTheAgentsRejectionReasonOn(t *testing.T) {
	t.Parallel()
	app := SetupTestApp(t)
	token := jwtLogin(t, app, "composereject", "composereject@example.com", "password123", true)
	agent, srv := app.CreateTestServerWithAgent(t, "compose-reject-server")
	path := fmt.Sprintf("/api/v1/servers/%d/stacks/demo/compose", srv.ID)

	TagTest(t, "PATCH", "/api/v1/servers/:serverid/stacks/:stackname/compose", e2etesting.CategoryErrorHandler, e2etesting.ValueHigh)

	patch := func() *e2etesting.Response {
		resp, err := app.HTTPClient.Request(&e2etesting.RequestOptions{
			Method:  http.MethodPatch,
			Path:    path,
			Body:    map[string]any{"changes": map[string]any{"delete_services": []string{"web"}}},
			Headers: map[string]string{"Authorization": "Bearer " + token},
		})
		require.NoError(t, err)
		return resp
	}

	reason := "invalid compose change: validating compose.yml: services.app.command.0 must be a string"
	agent.SetError(http.StatusUnprocessableEntity, fmt.Sprintf(`{"error":%q}`, reason))
	resp := patch()
	require.Equal(t, http.StatusUnprocessableEntity, resp.StatusCode, resp.GetString())
	var rejected response.Response[struct{}]
	require.NoError(t, resp.GetJSON(&rejected))
	require.NotNil(t, rejected.Error)
	assert.Equal(t, reason, rejected.Error.Message)

	agent.SetError(http.StatusInternalServerError, `{"error":"failed to write compose file: open /opt/stacks/demo/compose.yml: read-only file system"}`)
	resp = patch()
	assert.Equal(t, http.StatusInternalServerError, resp.StatusCode)
	assert.NotContains(t, resp.GetString(), "/opt/stacks", "an internal agent failure must not reach the caller")
}

func TestComposeUpdateForwardsAnEmptyServiceNetworksMap(t *testing.T) {
	t.Parallel()
	app := SetupTestApp(t)
	token := jwtLogin(t, app, "composenetworks", "composenetworks@example.com", "password123", true)
	agent, srv := app.CreateTestServerWithAgent(t, "compose-networks-server")

	TagTest(t, "PATCH", "/api/v1/servers/:serverid/stacks/:stackname/compose", e2etesting.CategoryHappyPath, e2etesting.ValueHigh)

	forwarded := make(chan string, 1)
	agent.RegisterHandler("/api/stacks/demo/compose", func(w http.ResponseWriter, r *http.Request) {
		body, _ := io.ReadAll(r.Body)
		forwarded <- string(body)
		w.Header().Set("Content-Type", "application/json")
		_, _ = w.Write([]byte(`{"success":true}`))
	})

	resp, err := app.HTTPClient.Request(&e2etesting.RequestOptions{
		Method: http.MethodPatch,
		Path:   fmt.Sprintf("/api/v1/servers/%d/stacks/demo/compose", srv.ID),
		Body: map[string]any{"changes": map[string]any{
			"service_changes": map[string]any{"app": map[string]any{"networks": map[string]any{}}},
		}},
		Headers: map[string]string{"Authorization": "Bearer " + token},
	})
	require.NoError(t, err)
	require.Equal(t, http.StatusOK, resp.StatusCode, resp.GetString())
	assert.Contains(t, <-forwarded, `"app":{"networks":{}}`, "removing the last network must reach the agent")
}
