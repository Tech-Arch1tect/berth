package e2e

import (
	"bytes"
	"io"
	"mime/multipart"
	"net/http"
	"testing"

	e2etesting "berth/e2e/internal/harness"

	"github.com/stretchr/testify/assert"
	"github.com/stretchr/testify/require"
)

func TestUploadForwardsPermissionsAndOwner(t *testing.T) {
	t.Parallel()
	app := SetupTestApp(t)
	admin := &e2etesting.TestUser{Username: "uploadfields", Email: "uploadfields@example.com", Password: "password123"}
	app.CreateAdminTestUser(t, admin)
	token := app.AuthHelper.JWTLogin(t, admin.Username, admin.Password)
	agent, srv := app.CreateTestServerWithAgent(t, "upload-fields")

	var received map[string][]string
	var content string
	agent.RegisterHandler("/api/stacks/web/files/upload", func(w http.ResponseWriter, r *http.Request) {
		if file, _, err := r.FormFile("file"); err == nil {
			data, _ := io.ReadAll(file)
			content = string(data)
			received = r.MultipartForm.Value
		}
		w.Header().Set("Content-Type", "application/json")
		_, _ = w.Write([]byte(`{"status":"success"}`))
	})

	upload := func(fields map[string]string) (int, string) {
		received, content = nil, ""
		var body bytes.Buffer
		form := multipart.NewWriter(&body)
		for name, value := range fields {
			require.NoError(t, form.WriteField(name, value))
		}
		part, err := form.CreateFormFile("file", "local.txt")
		require.NoError(t, err)
		_, err = part.Write([]byte("hello"))
		require.NoError(t, err)
		require.NoError(t, form.Close())
		resp, err := app.HTTPClient.Request(&e2etesting.RequestOptions{
			Method:      http.MethodPost,
			Path:        "/api/v1/servers/" + Itoa(srv.ID) + "/stacks/web/files/upload",
			RawBody:     body.Bytes(),
			ContentType: form.FormDataContentType(),
			Headers:     map[string]string{"Authorization": "Bearer " + token},
		})
		require.NoError(t, err)
		return resp.StatusCode, resp.GetString()
	}

	status, body := upload(map[string]string{
		"filePath": "docs/a.txt", "mode": "640", "owner_id": "0", "group_id": "33", "create_only": "true", "unknown": "x",
	})
	require.Equal(t, http.StatusOK, status, body)
	assert.Equal(t, "hello", content)
	assert.Equal(t, map[string][]string{
		"path": {"docs/a.txt"}, "mode": {"640"}, "owner_id": {"0"}, "group_id": {"33"}, "create_only": {"true"},
	}, received)

	status, body = upload(map[string]string{"filePath": "docs/a.txt"})
	require.Equal(t, http.StatusOK, status, body)
	assert.Equal(t, map[string][]string{"path": {"docs/a.txt"}}, received)

	for field, value := range map[string]string{
		"mode": "4755", "owner_id": "root", "group_id": "-1", "create_only": "maybe",
	} {
		status, body = upload(map[string]string{"filePath": "docs/a.txt", field: value})
		assert.Equal(t, http.StatusBadRequest, status, field)
		assert.Contains(t, body, value, field)
		assert.Nil(t, received, field)
	}
}
