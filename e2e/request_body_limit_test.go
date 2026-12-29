package e2e

import (
	"bytes"
	"mime/multipart"
	"net/http"
	"strings"
	"testing"

	e2etesting "berth/e2e/internal/harness"
	"berth/internal/pkg/config"

	"github.com/stretchr/testify/assert"
	"github.com/stretchr/testify/require"
)

func TestRequestBodiesAreLimitedByRoute(t *testing.T) {
	t.Parallel()
	app := SetupTestAppWithConfig(t, func(cfg *config.Config) {
		cfg.Server.MaxBodyMB = 1
		cfg.Server.MaxUploadMB = 2
	})
	admin := &e2etesting.TestUser{Username: "body-limit-admin", Email: "body-limit-admin@example.com", Password: "password123"}
	app.CreateAdminTestUser(t, admin)
	token := app.AuthHelper.JWTLogin(t, admin.Username, admin.Password)
	mockAgent, srv := app.CreateTestServerWithAgent(t, "body-limit-server")
	mockAgent.RegisterHandler("/api/stacks/app/files/upload", func(w http.ResponseWriter, r *http.Request) {
		w.Header().Set("Content-Type", "application/json")
		_, _ = w.Write([]byte(`{"success":true}`))
	})
	TagTest(t, "POST", "/api/v1/auth/login", e2etesting.CategorySecurity, e2etesting.ValueHigh)
	TagTest(t, "POST", "/api/v1/servers/:serverid/stacks/:stackname/files/upload", e2etesting.CategorySecurity, e2etesting.ValueHigh)

	send := func(path, contentType string, body []byte, headers map[string]string) int {
		resp, err := app.HTTPClient.Request(&e2etesting.RequestOptions{Method: http.MethodPost, Path: path, RawBody: body, ContentType: contentType, Headers: headers})
		require.NoError(t, err)
		return resp.StatusCode
	}
	upload := func(size int) ([]byte, string) {
		var buffer bytes.Buffer
		form := multipart.NewWriter(&buffer)
		require.NoError(t, form.WriteField("filePath", "big.bin"))
		part, err := form.CreateFormFile("file", "big.bin")
		require.NoError(t, err)
		_, err = part.Write(bytes.Repeat([]byte("x"), size))
		require.NoError(t, err)
		require.NoError(t, form.Close())
		return buffer.Bytes(), form.FormDataContentType()
	}
	uploadPath := "/api/v1/servers/" + Itoa(srv.ID) + "/stacks/app/files/upload"
	authorised := map[string]string{"Authorization": "Bearer " + token}

	oversizedLogin := []byte(`{"username":"` + strings.Repeat("a", 3<<19) + `","password":"x"}`)
	assert.Equal(t, http.StatusRequestEntityTooLarge, send("/api/v1/auth/login", "application/json", oversizedLogin, nil))
	assert.Equal(t, http.StatusUnauthorized, send("/api/v1/auth/login", "application/json", []byte(`{"username":"nobody","password":"wrong"}`), nil))

	tooLarge, contentType := upload(3 << 20)
	assert.Equal(t, http.StatusRequestEntityTooLarge, send(uploadPath, contentType, tooLarge, authorised))
	withinUploadLimit, contentType := upload(3 << 19)
	assert.Equal(t, http.StatusOK, send(uploadPath, contentType, withinUploadLimit, authorised), "a 1.5 MiB upload is over the default limit but within the upload limit")
	assert.Equal(t, http.StatusRequestEntityTooLarge, send(migrationImportRoute, contentType, tooLarge, authorised))
	assert.Equal(t, http.StatusBadRequest, send(migrationImportRoute, contentType, withinUploadLimit, authorised), "a 1.5 MiB import must reach the handler")
}
