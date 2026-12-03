package e2e

import (
	"mime"
	"net/http"
	"net/url"
	"testing"

	e2etesting "berth/e2e/internal/harness"

	"github.com/stretchr/testify/assert"
	"github.com/stretchr/testify/require"
)

func TestFileDownloadNameCannotAddDispositionParameters(t *testing.T) {
	t.Parallel()
	app := SetupTestApp(t)
	admin := &e2etesting.TestUser{Username: "dlname", Email: "dlname@example.com", Password: "password123"}
	app.CreateAdminTestUser(t, admin)
	token := app.AuthHelper.JWTLogin(t, admin.Username, admin.Password)

	agent, srv := app.CreateTestServerWithAgent(t, "dl-name")
	agent.RegisterRaw("/api/stacks/web/files/download", http.StatusOK, "application/octet-stream", "content")

	for _, name := range []string{`a"; filename*=UTF-8''evil.html`, "résumé.txt", "plain.txt"} {
		query := url.Values{"filePath": {"src.txt"}, "filename": {name}}
		resp, err := app.HTTPClient.Request(&e2etesting.RequestOptions{
			Method:  http.MethodGet,
			Path:    "/api/v1/servers/" + Itoa(srv.ID) + "/stacks/web/files/download?" + query.Encode(),
			Headers: map[string]string{"Authorization": "Bearer " + token},
		})
		require.NoError(t, err)
		require.Equal(t, http.StatusOK, resp.StatusCode, resp.GetString())

		header := resp.Header.Get("Content-Disposition")
		disposition, params, err := mime.ParseMediaType(header)
		require.NoError(t, err, header)
		assert.Equal(t, "attachment", disposition, header)
		assert.Equal(t, map[string]string{"filename": name}, params, header)
	}
}
