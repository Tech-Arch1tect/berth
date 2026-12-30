package e2e

import (
	"encoding/json"
	"net/http"
	"testing"

	e2etesting "berth/e2e/internal/harness"

	"github.com/stretchr/testify/assert"
	"github.com/stretchr/testify/require"
)

func TestCreatingAFileUnderAUsedNameIsRefused(t *testing.T) {
	t.Parallel()
	app := SetupTestApp(t)
	admin := &e2etesting.TestUser{Username: "createonly", Email: "createonly@example.com", Password: "password123"}
	app.CreateAdminTestUser(t, admin)
	token := app.AuthHelper.JWTLogin(t, admin.Username, admin.Password)
	agent, srv := app.CreateTestServerWithAgent(t, "create-only")

	refuseCreate := func(w http.ResponseWriter, r *http.Request) {
		var body map[string]any
		w.Header().Set("Content-Type", "application/json")
		if err := json.NewDecoder(r.Body).Decode(&body); err == nil && body["create_only"] == true {
			w.WriteHeader(http.StatusBadRequest)
			_, _ = w.Write([]byte(`{"error":"notes already exists"}`))
			return
		}
		_, _ = w.Write([]byte(`{"status":"success"}`))
	}

	for _, route := range []string{"write", "mkdir"} {
		agent.RegisterHandler("/api/stacks/web/files/"+route, refuseCreate)
		for _, createOnly := range []bool{true, false} {
			resp, err := app.HTTPClient.Request(&e2etesting.RequestOptions{
				Method:  http.MethodPost,
				Path:    "/api/v1/servers/" + Itoa(srv.ID) + "/stacks/web/files/" + route,
				Headers: map[string]string{"Authorization": "Bearer " + token, "Content-Type": "application/json"},
				Body:    map[string]any{"path": "notes", "create_only": createOnly},
			})
			require.NoError(t, err)
			if !createOnly {
				assert.Equal(t, http.StatusOK, resp.StatusCode, route)
				continue
			}
			assert.Equal(t, http.StatusBadRequest, resp.StatusCode, route)
			assert.Contains(t, resp.GetString(), `"message":"notes already exists"`, route)
		}
	}
}
